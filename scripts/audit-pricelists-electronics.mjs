import { pathToFileURL } from "node:url";
import { writeFile } from "node:fs/promises";
import { auditTargets, matchAuditTitle } from "./pricelists-model-match.mjs";

const source = "pricelists.org";
const endpoint = "https://www.pricelists.org/api/agent/v1/search";
const limits = { offers: 3, bytes: 128 * 1024, timeout: 8000 };
function text(value, max) {
  return typeof value === "string"
    ? value
        .replace(/\p{Cc}|[\u202a-\u202e\u2066-\u2069]/gu, " ")
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, max)
    : "";
}

function safeOfferPage(value) {
  if (typeof value !== "string" || value.length > 1024) return null;
  try {
    const link = new URL(value);
    const allowedPath =
      /^\/(?:[a-z]{2}\/)?(?:products?|offers?|price)\/[A-Za-z0-9][A-Za-z0-9._~/-]{0,250}\/?$/;
    if (
      link.protocol !== "https:" ||
      !["pricelists.org", "www.pricelists.org"].includes(link.hostname) ||
      link.username ||
      link.password ||
      link.port ||
      link.search ||
      link.hash ||
      !allowedPath.test(link.pathname)
    )
      return null;
    return link.href;
  } catch {
    return null;
  }
}

function sourceTimestamp(value) {
  if (
    typeof value !== "string" ||
    !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/i.test(value)
  )
    return null;
  const ms = Date.parse(value);
  return Number.isFinite(ms) && ms <= Date.now() ? new Date(ms).toISOString() : null;
}

function formatOffer(offer, query) {
  const title = text(offer?.product?.title, 240);
  const variant = matchAuditTitle(query, offer?.product?.title);
  if (!variant || !title) return null;
  const direct = safeOfferPage(offer.links?.offerUrl) ?? safeOfferPage(offer.product?.url);
  const id =
    typeof offer.product?.id === "string" && /^prod_[A-Za-z0-9-]{1,64}$/.test(offer.product.id)
      ? offer.product.id
      : null;
  if (!direct && !id) return null;
  const url = direct ?? `https://www.pricelists.org/api/agent/v1/products/${id}`;
  const titleCondition = text(offer.condition ?? offer.product?.condition, 48).toLowerCase();
  const condition = ["new", "used", "refurbished", "open_box", "like_new"].includes(titleCondition)
    ? titleCondition
    : null;
  const rawPrice = offer.pricing?.itemPrice;
  const parsed =
    typeof rawPrice === "string" && /^\d{1,11}(?:\.\d{1,4})?$/.test(rawPrice)
      ? Number(rawPrice)
      : rawPrice;
  const curr = offer.pricing?.currency;
  const price =
    typeof parsed === "number" &&
    Number.isFinite(parsed) &&
    parsed > 0 &&
    typeof curr === "string" &&
    /^[A-Z]{3}$/.test(curr)
      ? parsed
      : null;
  const currency = price === null ? null : curr;
  const merchant = text(offer.merchant?.name, 100) || null;
  const reported = text(offer.availability?.status, 40).toLowerCase();
  const availability = [
    "in_stock",
    "out_of_stock",
    "limited",
    "limited_stock",
    "available",
    "unavailable",
    "preorder",
    "pre_order",
    "backorder",
    "back_order",
    "unknown",
  ].includes(reported)
    ? reported
    : null;
  const availabilityCheckedAt = sourceTimestamp(offer.availability?.checkedAt);
  const content = [
    "Title-matched model variant: " + variant,
    condition === null ? "Condition unreported" : "Condition: " + condition,
    price === null ? "Price unreported" : `Source-reported price: ${price} ${currency}`,
    merchant === null ? "Merchant unreported" : "Merchant: " + merchant,
    availability === null
      ? "Availability unreported"
      : "Source-reported availability: " + availability,
    availabilityCheckedAt === null
      ? "Availability check time unreported"
      : "Availability checked at " + availabilityCheckedAt,
    "Inventory and price freshness not independently verified",
  ].join("; ");
  return {
    url,
    title,
    content,
    merchant,
    variant,
    condition,
    price,
    currency,
    availability,
    availabilityCheckedAt,
    linkType: direct ? "provider_offer_page" : "provider_product_api_reference",
  };
}

async function jsonBounded(res) {
  if (
    !/^application\/json(?:\s*;|$)/i.test(res.headers.get("content-type") ?? "") ||
    Number(res.headers.get("content-length") ?? 0) > limits.bytes ||
    !res.body
  )
    throw new Error("schema");
  const reader = res.body.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let size = 0;
  let body = "";
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > limits.bytes) throw new Error("schema");
      body += decoder.decode(value, { stream: true });
    }
    return JSON.parse(body + decoder.decode());
  } catch {
    throw new Error("schema");
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}

export async function observe(
  query,
  { matchQuery = query, country, locale = country === "PL" ? "pl" : "en" } = {},
) {
  const requestedAt = new Date().toISOString();
  const signal = AbortSignal.timeout(limits.timeout);
  const base = {
    query,
    requestedAt,
    retrievedAt: null,
    httpStatus: null,
    rawCount: null,
    count: 0,
    results: [],
  };
  try {
    const res = await fetch(endpoint, {
      method: "POST",
      redirect: "error",
      signal,
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({
        query,
        limit: limits.offers,
        locale,
        ...(country ? { shipTo: { country } } : {}),
        currency: "USD",
        rankings: ["cheapest"],
      }),
    });
    base.httpStatus = res.status;
    base.retrievedAt = new Date().toISOString();
    if (!res.ok) {
      await res.body?.cancel().catch(() => {});
      return { ...base, status: "upstream_http_error" };
    }
    const data = await jsonBounded(res);
    const offers = data?.rankings?.cheapest?.offers;
    if (!Array.isArray(offers) || offers.length > limits.offers)
      return { ...base, status: "unexpected_schema" };
    const results = offers.map((offer) => formatOffer(offer, query)).filter(Boolean);
    return {
      ...base,
      rawCount: offers.length,
      count: results.length,
      results,
      status: results.length ? "matched" : offers.length ? "no_exact_matches" : "empty",
    };
  } catch (error) {
    return {
      ...base,
      status: signal.aborted
        ? "timeout"
        : error?.message === "schema"
          ? "unexpected_schema"
          : "transport_error",
    };
  }
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const observations = [];
  let stopped = false;
  for (const target of auditTargets) {
    if (stopped) {
      observations.push({
        query: target,
        requestedAt: null,
        retrievedAt: null,
        httpStatus: null,
        rawCount: null,
        count: 0,
        results: [],
        status: "not_run_access_limit",
      });
      continue;
    }
    const row = await observe(target);
    observations.push(row);
    if ([401, 403, 407, 429].includes(row.httpStatus)) stopped = true;
  }
  const report = {
    source,
    endpoint,
    mode: "live_documented_anonymous_search",
    generatedAt: new Date().toISOString(),
    inventoryVerified: false,
    freshnessVerified: false,
    observations,
  };
  const rendered = JSON.stringify(report, null, 2) + "\n";
  if (process.argv[2]) await writeFile(process.argv[2], rendered, "utf8");
  else process.stdout.write(rendered);
  if (observations.some((row) => !["matched", "empty", "no_exact_matches"].includes(row.status)))
    process.exitCode = 1;
}

import { z } from "zod";
import {
  externalDescriptions,
  externalSchemas,
  runExternal,
} from "../../packages/mcp/src/external-listings.ts";
import {
  UCUZUBUL_CHATGPT_WIDGET_META,
  UCUZUBUL_CHATGPT_WIDGET_URI,
  widgetResource,
} from "../../packages/mcp/src/chatgpt-widget.ts";
import { sanitizeUntrustedText } from "../../packages/core/src/external-analysis.ts";
import { discoverMarketplaces } from "../../packages/core/src/commerce/index.ts";
const endpoint = "https://www.pricelists.org/api/agent/v1/search";
const modelPattern = /^[\p{L}\p{N}][\p{L}\p{N}\p{M} .()_+–-]{1,119}$/u;
const terms = {
  TR: "ikinci el",
  DE: "gebraucht",
  FR: "occasion",
  PL: "używany",
  ES: "segunda mano",
};
const locales = { TR: "tr", DE: "de", FR: "fr", PL: "pl", ES: "es" };
const countries = ["TR", "PL", "US", "DE", "FR", "ES", "GB"];
const object = (x) => x !== null && typeof x === "object" && !Array.isArray(x);
const str = (pattern) => ({ type: "string", pattern });
const choice = (values) => ({ type: "string", enum: values });
const schema = (properties) => ({
  type: "object",
  properties,
  required: Object.keys(properties),
  additionalProperties: false,
});
const def = (name, description, inputSchema, openWorldHint = false) => ({
  name,
  description,
  inputSchema,
  annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint },
});
const tools = [
  ...Object.entries(externalSchemas).map(([name, spec]) => ({
    ...def(name, externalDescriptions[name], z.toJSONSchema(spec, { io: "input" })),
    ...(name === "compare_external_listings" || name === "rank_listings"
      ? { _meta: UCUZUBUL_CHATGPT_WIDGET_META }
      : {}),
  })),
  def(
    "search_products",
    "Check the provider for a short product/model name and a supported destination. Do not include personal data. Returns unverified search diagnostics only; use web research and the external listing tools for comparisons.",
    schema({
      model: { type: "string", minLength: 2, maxLength: 120, pattern: modelPattern.source },
      country: choice(countries),
    }),
    true,
  ),
  def(
    "get_supported_marketplaces",
    "List configured marketplaces without claiming automated access or verified live offers.",
    schema({ country: str("^[A-Za-z]{2}$") }),
  ),
  def(
    "get_search_diagnostics",
    "Show live provider scope, limitations and supported inputs.",
    schema({}),
  ),
];
const info = {
  sources: ["Pricelists authorized anonymous product API"],
  searchScope: "general_product_query_unverified_candidates_only",
  countries,
  verifiedOffersAvailable: false,
  localOrPrivateAccess: false,
  externalListings:
    "ChatGPT searches the web first and sends observed listing fields to read-only tools; the worker does not fetch those links.",
};
const headers = { "cache-control": "no-store", "x-content-type-options": "nosniff" };
const json = (x, status = 200) => Response.json(x, { headers, status });

async function readJson(response, max) {
  const reader = response.body?.getReader();
  if (!reader) throw Error("missing_body");
  let size = 0,
    body = "";
  const decoder = new TextDecoder("utf-8", { fatal: true });
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > max) {
      await reader.cancel();
      throw Error("oversize");
    }
    body += decoder.decode(value, { stream: true });
  }
  return JSON.parse(body + decoder.decode());
}
async function search({ model, country }) {
  const base = {
    provider: "pricelists.org",
    origin: "ucuzubul_provider",
    model,
    country,
    checkedAt: new Date().toISOString(),
    verifiedOffers: null,
  };
  try {
    const response = await fetch(endpoint, {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(6500),
      headers: { "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({
        query: model + " " + (terms[country] ?? "second hand"),
        limit: 3,
        locale: locales[country] ?? "en",
        shipTo: { country },
        currency: "USD",
        rankings: ["cheapest"],
      }),
    });
    if (!response.ok) {
      await response.body?.cancel();
      return { ...base, status: "source_unavailable", httpStatus: response.status };
    }
    const data = await readJson(response, 128 * 1024);
    const result = data?.rankings?.cheapest?.offers;
    if (!Array.isArray(result) || result.length > 3)
      return { ...base, status: "source_response_unrecognized" };
    return {
      ...base,
      status: result.length ? "unverified_candidates" : "source_returned_no_candidates",
      candidateCount: result.length,
    };
  } catch {
    return { ...base, status: "source_unavailable" };
  }
}
async function rpc(request) {
  let msg;
  try {
    msg = await readJson(request, 96 * 1024);
  } catch (e) {
    if (e.message === "oversize") return json({ error: "payload_too_large" }, 413);
    return json({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } });
  }
  const validId =
    object(msg) && (typeof msg.id === "number" || typeof msg.id === "string" || msg.id === null);
  const id = validId ? msg.id : null;
  const error = (code, message) => json({ jsonrpc: "2.0", id, error: { code, message } });
  const result = (value) => json({ jsonrpc: "2.0", id, result: value });
  if (
    !object(msg) ||
    msg.jsonrpc !== "2.0" ||
    typeof msg.method !== "string" ||
    (Object.hasOwn(msg, "id") && !validId)
  )
    return error(-32600, "Invalid request");
  if (!Object.hasOwn(msg, "id")) return new Response(null, { status: 202, headers });
  if (msg.method === "server/discover")
    return result({
      supportedVersions: ["2026-07-28"],
      capabilities: { tools: {}, resources: {} },
      serverInfo: { name: "ucuzubul-sites", version: "0.2.0" },
    });
  if (msg.method === "tools/list") return result({ tools });
  if (msg.method === "resources/list") {
    const { uri, mimeType } = widgetResource();
    return result({ resources: [{ uri, mimeType, name: "UcuzuBul listing comparison" }] });
  }
  if (msg.method === "resources/read")
    return msg.params?.uri === UCUZUBUL_CHATGPT_WIDGET_URI
      ? result({ contents: [widgetResource()] })
      : error(-32602, "Unknown resource");
  if (msg.method !== "tools/call") return error(-32601, "Method not found");
  const name = msg.params?.name;
  const args = msg.params?.arguments === undefined ? {} : msg.params.arguments;
  if (!object(args)) return error(-32602, "Invalid arguments");
  const tool = (value) =>
    result({ content: [{ type: "text", text: JSON.stringify(value) }], structuredContent: value });
  if (Object.hasOwn(externalSchemas, name)) {
    const parsed = externalSchemas[name].safeParse(args);
    if (!parsed.success) return error(-32602, "Invalid external listing arguments");
    return tool(runExternal(name, parsed.data));
  }
  if (name === "get_search_diagnostics" && Object.keys(args).length === 0) return tool(info);
  if (
    name === "get_supported_marketplaces" &&
    Object.keys(args).length === 1 &&
    typeof args.country === "string" &&
    /^[A-Za-z]{2}$/.test(args.country)
  )
    return tool({ marketplaces: discoverMarketplaces(args.country) });
  if (
    name === "search_products" &&
    Object.keys(args).length === 2 &&
    typeof args.model === "string" &&
    modelPattern.test(args.model) &&
    /\p{L}/u.test(args.model) &&
    !/\d{7,}/.test(args.model) &&
    !sanitizeUntrustedText(args.model, 120).trust.injectionDetected &&
    countries.includes(args.country)
  )
    return tool(await search(args));
  return error(-32602, "Unknown tool or invalid arguments");
}
export default {
  fetch(request) {
    const path = new URL(request.url).pathname;
    if (path === "/mcp")
      return request.method === "POST"
        ? rpc(request)
        : new Response(null, { status: 405, headers: { ...headers, allow: "POST" } });
    if (path === "/" && request.method === "GET") return json({ name: "UcuzuBul", scope: info });
    return json({ error: "not_found" }, 404);
  },
};

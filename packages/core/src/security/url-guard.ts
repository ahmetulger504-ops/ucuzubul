import { UcuzuBulError } from "../types.js";

const TRACKING_PARAM_PREFIXES = ["utm_", "fbclid", "gclid", "mc_", "yclid", "_ga"];
const TRACKING_EXACT_PARAMS = new Set(["ref", "referrer", "source", "spm", "share"]);

/**
 * Checks literal hostnames and IP addresses for local or reserved destinations.
 * Does not resolve DNS; callers still need network-level egress controls.
 */
export function isPrivateOrReservedHost(hostname: string): boolean {
  const host = hostname
    .toLowerCase()
    .replace(/^\[|\]$/g, "")
    .replace(/\.+$/, "");
  if (!host || (!host.includes(".") && !host.includes(":"))) return true;
  if (
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    host === "metadata.google.internal"
  ) {
    return true;
  }

  // IPv6 loopback / unique local / link-local / IPv4-mapped
  if (host.includes(":")) return true; // Reject all IPv6 literals conservatively.

  // IPv4 literal check
  const ipv4Match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  if (ipv4Match) {
    const octets = ipv4Match.slice(1).map((n) => Number(n));
    if (octets.some((n) => n < 0 || n > 255)) return true;
    const [a, b] = octets;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true; // link-local & cloud metadata 169.254.169.254
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
    if (a === 192 && b === 0 && (octets[2] === 0 || octets[2] === 2)) return true;
    if (a === 198 && (b === 18 || b === 19)) return true; // benchmarking
    if (a === 198 && b === 51 && octets[2] === 100) return true; // documentation
    if (a === 203 && b === 0 && octets[2] === 113) return true; // documentation
    if (a >= 224) return true; // multicast/reserved
  }

  return false;
}

/**
 * Canonicalizes and validates an external HTTP/HTTPS URL, stripping tracking parameters.
 * Returns null if unsafe, malformed, or outside allowedDomains (when supplied).
 */
export function sanitizeExternalUrl(
  raw: string | null | undefined,
  allowedDomains?: readonly string[],
): string | null {
  if (!raw || typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 2048) return null;

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }

  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    return null;
  }
  if (
    parsed.username ||
    parsed.password ||
    parsed.port ||
    (allowedDomains?.length && parsed.protocol !== "https:")
  ) {
    return null;
  }
  if (isPrivateOrReservedHost(parsed.hostname)) {
    return null;
  }

  const hostLower = parsed.hostname.toLowerCase();
  if (allowedDomains) {
    const matchesDomain = allowedDomains.some(
      (d) => hostLower === d || hostLower.endsWith(`.${d}`),
    );
    if (!matchesDomain) return null;
  }

  // Strip hash and tracking params for canonical deduplication
  parsed.hash = "";
  const keys = Array.from(parsed.searchParams.keys());
  for (const key of keys) {
    const kl = key.toLowerCase();
    if (
      TRACKING_EXACT_PARAMS.has(kl) ||
      TRACKING_PARAM_PREFIXES.some((prefix) => kl.startsWith(prefix))
    ) {
      parsed.searchParams.delete(key);
    }
  }
  parsed.searchParams.sort();

  let formatted = parsed.toString();
  if (parsed.pathname !== "/" && formatted.endsWith("/") && !parsed.search) {
    formatted = formatted.slice(0, -1);
  }
  return formatted;
}

/**
 * Validates an external URL and throws a BLOCKED_URL UcuzuBulError if unsafe or disallowed.
 */
export function assertSafeExternalUrl(raw: string, allowedDomains?: readonly string[]): URL {
  const safe = sanitizeExternalUrl(raw, allowedDomains);
  if (!safe) {
    throw new UcuzuBulError(
      "BLOCKED_URL",
      "URL is invalid, uses a disallowed scheme/private host, or is outside allowed marketplace domains.",
    );
  }
  return new URL(safe);
}

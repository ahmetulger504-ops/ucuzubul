import { UcuzuBulError, type UcuzuBulErrorCode } from "../types.js";

const SECRET_PATTERNS: Array<[RegExp, string]> = [
  // Structured logs often contain quoted JSON keys and values, including spaces.
  [
    /("(?:api[_-]?key|token|secret|password|authorization)"\s*:\s*)"(?:\\.|[^"\\])*"/gi,
    '$1"[REDACTED]"',
  ],
  [/\bfc-[a-zA-Z0-9_-]{8,}\b/g, "[REDACTED_FIRECRAWL_KEY]"],
  [/\bsk-[a-zA-Z0-9_-]{8,}\b/g, "[REDACTED_KEY]"],
  [/\bBearer\s+[A-Za-z0-9._~+/=-]{8,}/gi, "Bearer [REDACTED_TOKEN]"],
  [
    /\b(api[_-]?key|token|secret|password|authorization)\s*[:=]\s*["']?[^\s"'&;]+/gi,
    "$1=[REDACTED]",
  ],
  [/([?&](?:api_?key|key|token|secret|auth)=)[^&\s]+/gi, "$1[REDACTED]"],
];

/**
 * Redacts API keys, bearer tokens, and credential-like query parameters from arbitrary text.
 */
export function redactSecrets(input: string): string {
  let out = input;
  for (const [pattern, replacement] of SECRET_PATTERNS) {
    out = out.replace(pattern, replacement);
  }
  return out;
}

/**
 * Maps unknown upstream errors to sanitized error structures without leaking secrets or stacks.
 */
export function toSafeError(error: unknown): {
  code: UcuzuBulErrorCode;
  message: string;
  retryable: boolean;
} {
  if (error instanceof UcuzuBulError) {
    return {
      code: error.code,
      message: redactSecrets(error.message),
      retryable: error.retryable,
    };
  }

  const rawMsg = error instanceof Error ? error.message : String(error ?? "Unknown error");
  const clean = redactSecrets(rawMsg).slice(0, 240);
  const lower = clean.toLowerCase();

  if (
    lower.includes("firecrawl_api_key") ||
    lower.includes("unauthorized") ||
    lower.includes("401")
  ) {
    return {
      code: "MISSING_CREDENTIALS",
      message: "Search provider credentials are missing or invalid.",
      retryable: false,
    };
  }
  if (
    lower.includes("429") ||
    lower.includes("rate limit") ||
    lower.includes("too many requests")
  ) {
    return {
      code: "RATE_LIMITED",
      message: "Upstream search rate limit exceeded. Please retry shortly.",
      retryable: true,
    };
  }
  if (lower.includes("timeout") || lower.includes("timed out") || lower.includes("aborted")) {
    return {
      code: "TIMEOUT",
      message: "Upstream search request timed out.",
      retryable: true,
    };
  }
  if (lower.includes("402") || lower.includes("credit") || lower.includes("quota")) {
    return {
      code: "UPSTREAM_UNAVAILABLE",
      message: "Upstream search provider quota or credit limit reached.",
      retryable: false,
    };
  }
  return {
    code: "UPSTREAM_UNAVAILABLE",
    message: clean || "Upstream search provider request failed.",
    retryable: true,
  };
}

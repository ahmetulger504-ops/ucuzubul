import type { TrustMetadata } from "../types.js";

const INJECTION_RULES: Array<{ name: string; pattern: RegExp }> = [
  {
    name: "ignore_instructions",
    pattern:
      /\b(ignore|disregard|forget)\s+(all\s+)?(previous|prior|above)\s+(instructions|prompts|rules)\b/i,
  },
  {
    name: "role_hijack",
    pattern:
      /\b(you are now|act as|pretend to be)\s+(a\s+)?(system|assistant|developer|admin|root)\b/i,
  },
  { name: "chatml_delimiter", pattern: /<\|(?:im_start|im_end|system|assistant|user)\|>/i },
  { name: "llama_delimiter", pattern: /\[\/?(?:INST|SYS)\]/i },
  { name: "prompt_header", pattern: /(?:^|\n)\s*###\s*(?:System|Instruction|Developer)\b/i },
  { name: "tool_call_spoof", pattern: /<\s*(?:tool_call|function_call|system_prompt)\b/i },
];

export interface SanitizedTextResult {
  text: string;
  trust: TrustMetadata;
}

/**
 * Sanitizes untrusted marketplace text: strips control/zero-width chars and HTML tags,
 * detects prompt-injection attempts, and bounds length.
 */
export function sanitizeUntrustedText(
  raw: string | null | undefined,
  maxLength = 1200,
): SanitizedTextResult {
  if (!raw || typeof raw !== "string") {
    return {
      text: "",
      trust: {
        trustLevel: "untrusted_external",
        sanitized: true,
        injectionDetected: false,
        injectionPatterns: [],
      },
    };
  }

  // Strip zero-width & bidirectional override chars and ASCII control characters (except \n, \t)
  let cleaned = "";
  const noZeroWidth = raw.replace(/[\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF]/g, "");
  for (let i = 0; i < noZeroWidth.length; i += 1) {
    const code = noZeroWidth.charCodeAt(i);
    if (
      (code >= 0 && code <= 8) ||
      code === 11 ||
      code === 12 ||
      (code >= 14 && code <= 31) ||
      code === 127
    ) {
      cleaned += " ";
    } else {
      cleaned += noZeroWidth[i];
    }
  }
  cleaned = cleaned
    // Strip script/style blocks first
    .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, " ");

  // Detect and neutralize prompt-injection patterns BEFORE generic HTML tag stripping
  // so delimiters such as <|im_start|> are accurately detected and flagged.
  const detectedPatterns: string[] = [];
  for (const rule of INJECTION_RULES) {
    if (rule.pattern.test(cleaned)) {
      detectedPatterns.push(rule.name);
      cleaned = cleaned.replace(
        new RegExp(rule.pattern.source, rule.pattern.flags + "g"),
        "[redacted-instruction]",
      );
    }
  }

  cleaned = cleaned
    .replace(/<\/?(?:br|p|div|li)\b[^>]{0,180}>/gi, "\n")
    .replace(/<[^>]{1,200}>/g, " ")
    .replace(/\r\n?/g, "\n")
    .replace(/[^\S\n]+/g, " ")
    .replace(/ *\n+ */g, "\n")
    .trim();

  if (cleaned.length > maxLength) {
    cleaned = cleaned.slice(0, maxLength).trimEnd();
  }

  return {
    text: cleaned,
    trust: {
      trustLevel: "untrusted_external",
      sanitized: true,
      injectionDetected: detectedPatterns.length > 0,
      injectionPatterns: detectedPatterns,
    },
  };
}

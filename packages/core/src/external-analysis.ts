export { detectDefects } from "./intelligence/defect-detector.js";
export {
  evaluateProductMatch,
  matchesExactDeviceTitle,
  normalizeModelSpelling,
} from "./intelligence/product-matcher.js";
export { sanitizeUntrustedText } from "./security/sanitizer.js";
export { sanitizeExternalUrl } from "./security/url-guard.js";

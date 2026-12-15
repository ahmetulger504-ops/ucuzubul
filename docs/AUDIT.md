# UcuzuBul Repository Audit

This audit documents findings from inspecting the original UcuzuBul codebase (`src/lib/marketplace/search.server.ts`, `src/lib/marketplace-search.functions.ts`, `src/lib/defect-detector.ts`, `src/lib/defect-keywords.ts`, `src/routes/search.tsx`, `src/components/search-autocomplete.tsx`, and `src/lib/use-exclusion-keywords.ts`) prior to transformation.

## 1. Architecture & Coupling

- **Tight frontend/framework coupling**: Search execution (`search.server.ts`) is wired directly to TanStack Start `createServerFn` (`marketplace-search.functions.ts`) and concrete `@mendable/firecrawl-js` calls, with no adapter interface, standalone engine package, REST API, or MCP layer.
- **Per-call client instantiation**: `getClient()` created a new `Firecrawl` instance inside every `searchOneSource()` call (4 times per search) without shared rate limiting, timeout, or retry configuration.

## 2. Firecrawl Cost & Resilience

- **Unconditional 24-call fan-out**: Every user search triggered `4 sources × 6 query variants = 24` parallel Firecrawl search requests with `perVariant = Math.max(10, Math.ceil(limit * 0.6))` and `limitPerSource = 100` in `src/routes/search.tsx`.
- **No server-side caching or in-flight coalescing**: Identical or concurrent queries re-executed all 24 upstream requests.
- **No resilience controls**: Upstream calls lacked per-request timeouts (`AbortController`), exponential backoff retries on `429`/`5xx`, concurrency limits, and token-bucket rate limiting.

## 3. Data Extraction, Matching & Defect Detection Bugs

- **False-low price selection**: `extractPriceTL()` sorted all numeric candidates ascending and picked `candidates[0]` (`>= 50`). Listings containing shipping fees (`75 TL kargo`), accessory mentions (`250 TL kılıf`), installments (`950 TL taksit`), or deposits (`500 TL kapora`) alongside the real item price (`24.500 TL`) systematically extracted the wrong small number.
- **Negation-blind defect matching**: `detectDefects()` used substring `.includes()` on `DEFECT_KEYWORDS`. Positive seller statements such as `"çiziksiz"`, `"arızasız"`, `"eksiksiz"`, `"hiçbir arızası yok"`, or `"tamir görmemiş"` matched `"çizik"`, `"arıza"`, `"eksik"`, or `"tamir görmüş"`, causing clean listings to be falsely flagged and hidden in Safe mode.
- **Turkish locale & regex word-boundary bugs**: `extractCity()` used ASCII `\b` word boundaries, which fail on non-ASCII Turkish initials like `İstanbul`, `İzmir`, and `Şanlıurfa` in JavaScript regexes. General matching used `.toLowerCase()` instead of `tr-TR` locale folding (causing combining dot `\u0307` mismatches on `İ`).
- **Missing freshness/availability validation & unstable IDs**: Search-engine results included category/hub pages and sold/inactive listings without URL-pattern validation or availability signal checks. Listing IDs depended on array index (`${source}-${i}-${url}`), and URLs were not canonicalized across tracking parameters.

## 4. Security & Trust Boundary Gaps

- **Untrusted URL & XSS exposure**: External `listing.url` and `listing.imageUrl` values were passed directly to `<a href>` and `<img src>` in `src/routes/search.tsx` without scheme validation (`https:`/`http:`) or host checks.
- **Raw error propagation**: Upstream Firecrawl error strings were forwarded directly to `SourceResult.error` and rendered in HTML `title` attributes, creating credential/internal-detail leakage risk.
- **No untrusted-data boundary or anti-SSRF guard**: External titles, descriptions, and markdown lacked sanitization or prompt-injection detection, and future URL inspection needed private-IP/SSRF filtering.

## 5. Minor UI State Bugs Found

- `src/components/search-autocomplete.tsx`: `ArrowDown` clamped against `suggestions.length - 1` even when `showingHistory` was active (`items` = `history`).
- `src/lib/use-exclusion-keywords.ts`: `remove` closed over `keywords` rather than using a functional state update.

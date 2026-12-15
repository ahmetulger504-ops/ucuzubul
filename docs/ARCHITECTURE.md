# Architecture Overview

UcuzuBul separates marketplace intelligence, protocol transports, and UI presentation into composable workspace packages while preserving the TanStack Start + React web application.

```
                   +----------------------------+
                   |  TanStack Start React App  |  (src/)
                   +-------------+--------------+
                                 |
      +--------------------------+--------------------------+
      |                          |                          |
      v                          v                          v
+------------+           +---------------+          +---------------+
| MCP Server |           |   REST API    |          | Price Tracker |
| (stdio/HTTP|           | (OpenAPI 3.1) |          | (JSON/Memory) |
+-----+------+           +-------+-------+          +-------+-------+
      |                          |                          |
      +--------------------------+--------------------------+
                                 |
                                 v
                  +-----------------------------+
                  |      @ucuzubul/core         |
                  |  - MarketplaceSearchEngine  |
                  |  - Modular Adapters         |
                  |  - Cache / RateLimit /Retry |
                  |  - Turkish NLP & Scoring    |
                  |  - Security & SSRF Guards   |
                  +--------------+--------------+
                                 |
                                 v
                  +-----------------------------+
                  |  Pluggable SearchProvider   |
                  | (Firecrawl / Fixture / etc.)|
                  +-----------------------------+
```

## Key Design Decisions

1. **Cost-Optimized Search Pipeline**
   - Replaced the legacy 24-call unconditional fan-out (`4 sources × 6 variants`) with a 1-call-per-source consolidated boolean query (`Stage 1`), escalating to a targeted fallback (`Stage 2`) only when priced valid results fall below threshold.
   - Added bounded LRU+TTL caching (`LruTtlCache`) with concurrent in-flight promise coalescing, token-bucket rate limiting, bounded concurrency semaphore, circuit breakers, and exponential backoff with jitter.

2. **Turkish Secondhand Domain Intelligence**
   - **Turkish Locale & Folding**: Uses `toLocaleLowerCase("tr-TR")`, combining-dot cleanup, and Unicode letter boundaries (`(?<![\p{L}\p{N}])`), fixing non-ASCII province matching (`İstanbul`, `İzmir`, `Şanlıurfa`, `Muğla`).
   - **Negation-Aware Defect Detection**: Distinguishes privative suffixes (`çiziksiz`, `arızasız`, `eksiksiz`) and clause-scoped negations (`tamir görmemiş`, `ekran değişmedi`, `hiçbir arızası yok`) from real defects (`critical`, `major`, `minor`).
   - **Context-Scored Price Extraction**: Scores title, labeled (`fiyat:`), and explicit TRY currency candidates while penalizing shipping, installments (`taksit`), deposits (`kapora`), and accessory mentions.
   - **Freshness & URL Filtering**: Filters category/hub pages via marketplace listing URL patterns, parses Turkish relative dates, and identifies sold/reserved signals.

3. **Modular Adapters & Provider Abstraction**
   - `SearchProvider` decouples upstream retrieval (`FirecrawlSearchProvider`, `FixtureSearchProvider`, or custom authorized providers) from marketplace parsing (`SahibindenAdapter`, `DolapAdapter`, `LetgoAdapter`, `GardropsAdapter`).

4. **Untrusted Data Boundary**
   - All external marketplace strings pass through `sanitizeUntrustedText` and URL checks (`sanitizeExternalUrl` / `assertSafeExternalUrl`) before reaching React, REST, or MCP outputs.

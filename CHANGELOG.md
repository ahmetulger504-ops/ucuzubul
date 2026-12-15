# Changelog

All notable changes to UcuzuBul are documented in this file.

## [0.3.0-rc.2] - 2026-12-16 (pre-release)

- Added a keyless local workspace with favorites, comparison and manual price history.
- Added browser feed imports, optional private REST persistence and approved refresh.
- Added local Gemma evidence comparison and structured translation safeguards.
- Added keyless provider routing, public fuel-data verification and optional approved retail adapters.
- Added a static demo, Turkish/English onboarding and zero-warning CI.
- Live electronics and second-hand marketplace searches are not verified.
- See the [bilingual RC2 release notes](docs/RELEASE-RC2.md).

## [0.3.0-rc.1] — 2026-12-15

### Added

- **Bilingual Defect & Condition Detection**: Added English defect, warning, and mint-condition rules alongside Turkish rules, with symmetric English negation support (`-free`, `no ...`, `without ...`, `never ...`).
- **Storage, Chip & Variant Mismatch Detection**: `evaluateProductMatch()` now detects storage capacity conflicts (`64gb`/`128gb`/`256gb`/`512gb`/`1tb`), Apple Silicon chip conflicts (`M1`/`M2`/`M3`/`M4`), and expanded console/device synonyms (`Nintendo Switch`, `Xbox Series X/S`).
- **Placeholder Price Filtering & Repost Deduplication**: `extractPriceTLDetailed()` downgrades symbolic/placeholder price disclaimers (`fiyat temsili`, `sembolik`) below the market-estimation confidence threshold; `MarketplaceSearchEngine` suppresses identical same-source repost duplicates and reports `duplicatesRemoved` in telemetry.
- **Reproducible Offline Quick-Start**: Added `examples/catalog/sample-catalog.json`, `examples/quickstart.mjs`, and `examples/quickstart.py` for zero-cost local evaluation without paid API calls.
- **End-to-End Transport & Reliability Tests**: Added real MCP `StdioClientTransport` and `StreamableHTTPClientTransport` tests, HTTP auth/origin/session/malformed-JSON tests, and REST API timeout/redaction/rate-limit/coalescing tests in `tests/v03-release-reliability.test.ts`.

### Changed & Fixed

- **MCP HTTP Error Semantics**: Malformed JSON and >1 MB payloads now return HTTP `400` and `413` instead of `500`, and closing the HTTP server cleans up active MCP sessions.
- **Bounded Rate-Limiter Map**: Added `maxBuckets` eviction in `TokenBucketRateLimiter` to bound memory usage.
- **Lint & Formatting Compliance**: Resolved Prettier/ESLint findings across all workspace packages, tests, and benchmarks.

## [0.2.0] — Local Release Candidate

- Added `CatalogSearchProvider` (`UCUZUBUL_CATALOG_FILE`), hard per-search provider invocation budgets (`maxApiCalls`), search `status` (`ok`/`partial`/`unavailable`), HTTP origin/host DNS-rebinding guards, `docs/CATALOG.md`, `docs/RELEASE-CHECKLIST.md`, and `tests/reliability.offline.test.mjs`.

## [0.1.0] — Core Optimization, MCP Server, REST API & SDKs

- Decoupled `@ucuzubul/core` from TanStack Start, added 9-tool `@ucuzubul/mcp`, `@ucuzubul/api` (OpenAPI 3.1), `@ucuzubul/sdk` (TypeScript), `ucuzubul` (Python SDK), Docker/Compose, CI/CD, and integration examples.

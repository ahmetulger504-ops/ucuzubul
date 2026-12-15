# RC2 candidate audit and verification

This is an unpublished follow-up to `v0.3.0-rc.1`. The source package still uses the RC1 version numbers; a new release tag and package version changes should be made only after the CI gates pass. The previously prepared runtime patch is included in the combined patch.

## Changes

| Area             | Finding and remediation                                                                                                                                                                                                                                                                                                                                      |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Price parsing    | Recognize trailing TRY symbols; reject malformed numeric suffixes and explicitly foreign-currency labels, shipping, deposits and installment prices. Repeated matches in one field no longer raise confidence indefinitely. Placeholder prices in markdown also lose confidence. Integer TRY rounding and the existing 50–500,000,000 TL range are retained. |
| Product matching | Match spaced/compact storage, preserve single-digit model tokens and detect missing model/edition markers. Expose variant mismatch on normalized results. Heuristics can still misclassify free-form titles.                                                                                                                                                 |
| Market estimates | Use a shared conservative eligibility function for market value, recommendations and tracking. Exclude uncertain prices, stale/reserved/unavailable listings, detected defects unless explicitly requested, and variant mismatches. Risk estimates remain heuristics, not proof of safety.                                                                   |
| Cache and search | Protect shared cached listings from caller mutation; avoid stale in-flight updates after clearing cache; recover from a failed primary search when fallback succeeds; reject invalid core limits and sources.                                                                                                                                                |
| Listing analysis | Keep line boundaries, detect repeated known injection patterns, incorporate markdown defect signals, accept markdown-only retrieval, create distinct stable IDs. Sanitization is not a comprehensive prompt-injection defense.                                                                                                                               |
| URLs and catalog | Reject single-label hosts and empty live-check allowlists. Keep authorized catalog mode offline even when live verification is requested. The URL guard does not solve DNS rebinding: production egress controls remain required.                                                                                                                            |
| Price tracker    | Preserve sources during updates, permit an explicit null target, reject ambiguous removal/history/check, bound the watchlist, preserve historical provider provenance, and avoid critical-risk or incomparable price alerts. Single-process file storage remains unsuitable for multi-process production.                                                    |
| REST/MCP         | Validate inverted price bounds, cap streaming REST request body before full accumulation, return a client error for malformed watch IDs, and guard malformed MCP request URLs.                                                                                                                                                                               |
| SDKs             | Refuse redirects, reject non-object/malformed JSON responses, and avoid automatically replaying tracker mutations. For mutation failures, read back the tracker state before manually retrying.                                                                                                                                                              |
| Web UI           | Distinguish unavailable/partial/catalog results, surface uncertain prices, variant differences, older and reserved listings, and validate query length. The safe mode still means detected-defect filtering, not guaranteed fraud prevention.                                                                                                                |

## Verification performed for this candidate

- Node.js 22 offline regression suite: **40/40** (37 core, 3 TypeScript SDK tests). These compile via TypeScript transpileModule, not a full project build. The previous follow-up archive contained 14 offline tests.
- Python SDK: **5/5** unit tests using a local HTTP mock (previously 2).
- TypeScript SDK `tsc --noEmit -p packages/sdk-ts/tsconfig.json`: passed.
- Core-owned types: scoped `tsc --noEmit` with installed Node declarations and a temporary Firecrawl declaration shim: passed. This does NOT verify the real Firecrawl SDK contract. The shim is not shipped.
- Existing benchmark corpus run via transpiled local core: 8/8 price cases; defect precision and recall 1.0 on 8 small synthetic cases; simulated 4 cold/0 warm provider calls vs 24 legacy. These are synthetic examples, not live accuracy or measured billing.
- Git patch whitespace and application against the original RC1 source archive: checked separately during packaging.

## Not verified / release gates

The environment has no Docker and cannot resolve registry.npmjs.org; dependencies could not be installed. Full Vitest, API/MCP integration, lint/Prettier, workspace builds, web production build, and Docker runtime smoke tests must run on a connected machine or GitHub Actions. The new TypeScript REST/MCP/UI changes were reviewed and syntax-transpiled only; they are not end-to-end validated. Do not expose the service publicly until the checks below pass.

1. Run the GitHub Actions workflow on a feature branch. Resolve build/lint/typecheck failures before merging. The current CI includes synthetic catalog Docker runtime smoke checks from the earlier follow-up.
2. Manually test UI navigation, source outage messages, query limits, catalog banner, and price/variant badges in a browser.
3. Use operator-authorized marketplace data or Firecrawl credentials, check accuracy against actual listing pages, verify costs, timeouts, redirects and availability. Do not bypass marketplace access rules or claim live availability from catalog fixtures.
4. Configure TLS, strong auth tokens, strict origins, egress/DNS restrictions, global request budgets, and transactional storage for multi-process/public deployments. Actual Firecrawl cancellation behavior, production rate limiting and catalog ingestion at scale remain open questions.
5. Publish a new **pre-release** after checks pass, and stable only after live acceptance criteria are met. No existing Git history or public release is changed by this archive.

See `RELEASE-CHECKLIST.md` and `DOCKER-RUNTIME.md` for prior context and reproduction instructions.

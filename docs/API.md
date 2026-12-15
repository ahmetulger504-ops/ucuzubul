# UcuzuBul API & MCP Reference

## MCP Server (`@ucuzubul/mcp`)

Start via stdio (default for Claude Desktop, Codex, Gemini CLI) or Streamable HTTP:

```bash
npm run build:packages
npm run mcp:stdio
# or Streamable HTTP at http://127.0.0.1:3100/mcp
npm run mcp:http
```

### Registered MCP Tools (9)

| Tool                    | Purpose                                                          | Key Inputs                                                                                                                                |
| ----------------------- | ---------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| `search_products`       | Search across Sahibinden, Dolap, Letgo, Gardrops                 | `query`, `sources?`, `mode?` (`safe` \| `all`), `minPriceTL?`, `maxPriceTL?`, `city?`, `limitPerSource?`, `verifyFreshness?`, `useCache?` |
| `compare_prices`        | Cross-marketplace lowest/median summary & best clean deal        | `query`, `sources?`, `limitPerSource?`, `useCache?`                                                                                       |
| `analyze_listing`       | Deep analysis of allowlisted URL or text                         | `url?`, `source?`, `title?`, `description?`, `priceTL?`, `query?`, `verifyAvailability?`, `compareToMarket?`                              |
| `detect_defects`        | Negation-aware Turkish defect & condition classifier             | `text`                                                                                                                                    |
| `estimate_market_value` | IQR-outlier-filtered TRY valuation (median, p25/p75, confidence) | `query`, `sources?`, `listings?`, `includeDefective?`, `limitPerSource?`                                                                  |
| `calculate_deal_score`  | 0–100 deal score & tier against market median                    | `listing`, `query?`, `benchmarkListings?`, `sources?`                                                                                     |
| `assess_listing_risk`   | Fraud, anomaly, defect, off-platform payment & injection risk    | `listing`, `query?`, `benchmarkListings?`                                                                                                 |
| `find_alternatives`     | Ranked clean, low-risk alternative listings                      | `query`, `sources?`, `excludeSources?`, `targetUrl?`, `maxPriceTL?`, `preferredCity?`, `limit?`, `listings?`                              |
| `track_price`           | Price watchlists & snapshot history with target alerts           | `action` (`watch` \| `check` \| `list` \| `history` \| `remove`), `idOrQuery?`, `query?`, `targetPriceTL?`, `city?`                       |

### MCP Resources & Prompts

- **Resources**: `ucuzubul://marketplaces`, `ucuzubul://security-policy`
- **Prompts**: `find_best_clean_deal`, `audit_secondhand_listing`

---

## REST API (`@ucuzubul/api`)

Start the REST API server:

```bash
FIRECRAWL_API_KEY=... npm run api:start
```

If `UCUZUBUL_API_TOKEN` is set, include `Authorization: Bearer <token>` on `/v1/*` requests.

### Endpoints

- `GET /health` — Health status, active search provider, and cache telemetry.
- `GET /openapi.json` — OpenAPI 3.1.0 specification.
- `POST /v1/search` — Search listings (`SearchProductsRequest`).
- `POST /v1/compare` — Cross-marketplace price comparison (`ComparePricesRequest`).
- `POST /v1/listings/analyze` — Deep listing inspection (`AnalyzeListingRequest`).
- `POST /v1/defects/detect` — Turkish defect detection (`{ "text": "..." }`).
- `POST /v1/market-value` — Market value estimation (`EstimateMarketValueRequest`).
- `POST /v1/deal-score` — Deal score calculation (`CalculateDealScoreRequest`).
- `POST /v1/risk/assess` — Listing risk assessment (`AssessListingRiskRequest`).
- `POST /v1/alternatives` — Clean alternatives finder (`FindAlternativesRequest`).
- `GET /v1/tracker` — List active price watches.
- `POST /v1/tracker` — Watch / check / history / remove (`TrackPriceRequest`).
- `DELETE /v1/tracker/:id` — Remove watch by ID.

### Error Envelope

```json
{
  "error": true,
  "code": "INVALID_INPUT | MISSING_CREDENTIALS | RATE_LIMITED | TIMEOUT | BLOCKED_URL | UPSTREAM_UNAVAILABLE | NOT_FOUND | UNAUTHORIZED",
  "message": "Human-readable safe message without secrets",
  "retryable": false
}
```

# UcuzuBul — AI-Native Turkish Shopping Intelligence Engine

UcuzuBul is an open-source, AI-native shopping intelligence platform for Turkish second-hand marketplaces (**Sahibinden**, **Dolap**, **Letgo**, and **Gardrops**). It preserves the original TanStack Start + React web application while exposing a modular intelligence engine, a **9-tool MCP server**, a **REST API (OpenAPI 3.1)**, and official **TypeScript** and **Python SDKs**.

## Key Capabilities

- **Cost-Optimized Search Engine (`@ucuzubul/core`)**: Replaces legacy 24-call search fan-outs with consolidated queries + adaptive fallback, bounded LRU+TTL caching, in-flight promise coalescing, token-bucket rate limiting, retries with jitter, timeouts, and circuit breaking.
- **Turkish Secondhand NLP**:
  - Locale-accurate Turkish normalization and 81-province extraction.
  - Context-scored TRY price extraction (filtering out shipping, installments, and accessory mentions).
  - Negation-aware defect detection (`çiziksiz`, `arızasız`, `tamir görmemiş` are not misflagged as defects) with severity levels and condition grades.
  - Listing URL classification, sold/reserved detection, and age extraction.
- **Shopping Intelligence & Trust**:
  - IQR-outlier-filtered market value estimation (`estimateMarketValue`), 0–100 deal scoring (`calculateDealScore`), fraud/anomaly risk assessment (`assessListingRisk`), clean alternative finder (`findAlternatives`), and persistent price tracking (`PriceTracker`).
  - Untrusted external content sanitization, prompt-injection neutralization, anti-SSRF URL validation, and credential redaction.
- **Provider-Agnostic MCP Server (`@ucuzubul/mcp`)**: Supports both **stdio** and **Streamable HTTP** transports with 9 tools (`search_products`, `compare_prices`, `analyze_listing`, `detect_defects`, `estimate_market_value`, `calculate_deal_score`, `assess_listing_risk`, `find_alternatives`, `track_price`), resources, and prompts.
- **Developer Ecosystem**: REST API + OpenAPI 3.1 (`@ucuzubul/api`), TypeScript SDK (`@ucuzubul/sdk`), Python SDK (`packages/sdk-py`), Docker & Compose, deterministic benchmarks, CI/CD, and integration examples for Claude, Codex, ChatGPT, and Gemini.

## Quickstart

### 1. Prerequisites & Installation

- Node.js 22.16+ (for optional `.env` loading)
- Python 3.10+ (optional, for the Python SDK)
- A Firecrawl API key for live web marketplace searches (`FIRECRAWL_API_KEY`), or a permitted local catalog (`UCUZUBUL_CATALOG_FILE`)

```bash
npm install --legacy-peer-deps
npm run build:packages
cp .env.example .env # Windows PowerShell: Copy-Item .env.example .env
```

### 2. Run the Preserved Web Application

```bash
npm run dev
# Production build:
npm run build
```

### 3. Run the MCP Server

```bash
# Stdio transport (Claude Desktop, Codex, Cursor, Gemini CLI)
npm run mcp:stdio

# Streamable HTTP transport (http://127.0.0.1:3100/mcp)
npm run mcp:http
```

### 4. Run the REST API Server

```bash
npm run api:start
# OpenAPI 3.1 spec: http://127.0.0.1:3001/openapi.json
```

### 5. Use the TypeScript or Python SDK

**TypeScript (`@ucuzubul/sdk`)**:
```ts
import { UcuzuBulClient } from "@ucuzubul/sdk";

const client = new UcuzuBulClient({
  baseUrl: "http://127.0.0.1:3001",
  apiToken: process.env.UCUZUBUL_API_TOKEN,
});

const comparison = await client.comparePrices({ query: "PlayStation 5 Slim" });
```

**Python (`packages/sdk-py`)**:
```bash
pip install -e packages/sdk-py
```
```python
from ucuzubul import UcuzuBulClient

client = UcuzuBulClient(base_url="http://127.0.0.1:3001")
result = client.search_products("iPhone 13", mode="safe", max_price_tl=25000)
```

### 6. Docker

```bash
docker compose up --build
```

## Tests & Deterministic Benchmarks

```bash
npm test                                              # Vitest core, MCP, REST API, TS SDK suites
python -m unittest discover -s packages/sdk-py/tests  # Python SDK tests
npm run typecheck                                     # Workspace + web app TypeScript check
npm run benchmark                                     # Offline accuracy & throughput benchmark harness
```

## Documentation

- [Repository Audit](docs/AUDIT.md)
- [Architecture Overview](docs/ARCHITECTURE.md)
- [API & MCP Reference](docs/API.md)
- [Integration Examples](examples/) (Claude, Codex, ChatGPT, Gemini)
- [Security Policy](SECURITY.md)
- [Contributing Guide](CONTRIBUTING.md)

## License

[MIT](LICENSE)

## Deployment status

This is a local-development prototype. HTTP endpoints must not be exposed to the public internet until production authentication, tenant isolation, network-level SSRF controls, persistent multi-process storage, and end-to-end integration tests are completed. See [SECURITY.md](SECURITY.md). Price and availability estimates are not guarantees.

## Reliability update — local release candidate

- A hard per-search **provider invocation** budget (`maxApiCalls`, 0–32) is enforced across sources, including explicit retries. The default is two attempts per marketplace. It excludes optional HTTP availability probes, SDK-internal retries and scrape operations; it is **not** a billing-credit guarantee. Cache hits and coalesced requests are separately accounted for.
- Search and comparison return `status` (`ok`, `partial`, `unavailable`). Check this status and per-source errors before recommending a product. An unavailable provider is not evidence of zero marketplace inventory.
- Listings carry provenance where available. Seller text, asking prices, freshness signals and risk scores remain unverified. A reachable web page does not prove the item is in stock. `safe` mode means no detected defect, not a guarantee of safety. Confidence scores are uncalibrated heuristics.
- A local authorized-catalog provider can be used without Firecrawl or an AI API key. Supply an actual data file you have permission to use; no sample is substituted for missing inventory. Set `UCUZUBUL_CATALOG_FILE` to its absolute path. See [catalog format](docs/CATALOG.md).
- HTTP services reject unexpected browser origins; non-loopback binding requires a configured Bearer token. Each CLI uses a distinct default tracker file. Compose requires both tokens; it intentionally separates API and MCP tracking state. Use one process per tracker file; old tracker files are not automatically migrated.
- `npm run test:offline` runs a small synthetic-fixture regression suite; it is not a live marketplace or MCP interoperability test.

See [RELEASE-CHECKLIST.md](docs/RELEASE-CHECKLIST.md) for the exact local acceptance checks and remaining blockers. Do not expose this prototype to public traffic before these checks and a production security review.

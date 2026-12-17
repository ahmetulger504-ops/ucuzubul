# UcuzuBul — AI-Native Turkish Shopping Intelligence Engine (`v0.3.0-rc.2`)

UcuzuBul is an open-source, AI-native shopping intelligence platform for manual shopping research and permission-gated marketplace sources. Live access to individual marketplaces is never assumed. It preserves the original TanStack Start + React web application while exposing a modular intelligence engine, a **14-tool read-only MCP server**, a separate 9-tool legacy server, a **REST API (OpenAPI 3.1)**, and official **TypeScript** and **Python SDKs**.

[Public keyless demo](https://ahmetulger504-ops.github.io/ucuzubul/) ·
[English guide](docs/RELEASE-QUICKSTART-EN.md) · [Türkçe rehber](docs/FIRST-USE.md) ·
[RC2 release notes](docs/RELEASE-RC2.md)

**Pre-release.** Live electronics and second-hand marketplace offers are not verified.
The hosted demo is the same keyless workspace and contains no offers, backend, or Ollama.

## Hızlı başlangıç

**Node.js 22.16+** ile hazır kaynak paketinde aşağıdaki komutlar doğrudan
çalışır. Sunucuyu bağlamadan önce dosyaları kalıcı bir klasöre çıkar.

```sh
node dist/mcp/ucuzubul.mjs --check
node dist/mcp/ucuzubul.mjs --config codex
```

- [Türkçe MCP kurulum kılavuzu](integrations/mcp/KURULUM.md) Claude Desktop, Cursor, Gemini CLI, VS Code, Codex, Docker ve yerel HTTP adımlarını içerir.
- `node baslat.mjs` web uygulamasını [127.0.0.1:3000](http://127.0.0.1:3000) adresinde başlatır. Alternatif bir port için `node baslat.mjs --port 3005` kullan. Yerel web uygulaması ve MCP bağımsızdır.
- **Alışveriş alanı → Karşılaştırmaya ekle → Karşılaştır → MCP kataloğunu indir** yoluyla seçtiğin ilanları aktarabilirsin. MCP tarayıcıya kendiliğinden erişmez.
- `node dist/mcp/ucuzubul.mjs --http` yerel Streamable HTTP uç noktasını `http://127.0.0.1:3100/mcp` adresinde sunar. Stdio istemcileri süreci kendileri başlatır.
- **ChatGPT** için [bulut bağlantısı ve 10 araçlı sunucu sürümü](docs/CHATGPT-MCP.md) ayrıdır. Paketi indirmek, bir ChatGPT hesabını veya bağlı eklentiyi değiştirmez.
- Canlı pazaryeri sağlayıcısı varsayılan olarak bağlı değildir. İlan metni, kendi kataloğun veya asistanının izinli web araştırmasıyla çalışabilirsin. Üç tarihli kayıt sadece arşiv açıkça seçildiğinde gösterilir.

### Kaynaktan yeniden derleme

Önceden derlenmiş `dist` klasörü yoksa veya kod değiştiyse proje kökünde şu komutları çalıştır.

```sh
npm ci --ignore-scripts
npm run build:portable
npm run test:mcp
npm run test:mcp:worker
```

Yalnızca taşınabilir sunucu için `npm run build:mcp` yeterlidir. `dist/mcp` klasörü
Node.js ile bağımsız çalışır. Claude uzantısını yeniden üretmek için resmi MCPB
aracının 2.1.2 sürümüyle `mcpb validate dist/mcp/manifest.json` ve
`mcpb pack dist/mcp UcuzuBul.mcpb` kullan. Bu komutlar uzantıyı imzalamaz.

## Keyless shopping workspace

Use **Shopping workspace** (`/workspace`) to add real offers you found yourself,
save favorites, compare listings and chart your own price observations. The
workspace starts empty and does not claim live availability. It remains usable
without market permissions or an LLM. Entries are stored in the current browser
profile; cross-device synchronization is not included.

```sh
npm ci --legacy-peer-deps --ignore-scripts
npm run build:packages
npm run dev -- --host 127.0.0.1
```

For a no-server, keyless demo that can be prepared for a public static host,
use `npm run build:demo` and then `npm run preview:demo`. Serve only
`dist/demo`; it includes no fixtures, credentials or live calls. This branch
does not publish or deploy a demo automatically.

- [Türkçe ilk kullanım rehberi](docs/FIRST-USE.md)
- [Live source rules and current coverage](docs/RETAIL-SOURCES.md)
- [eBay production access draft](docs/EBAY-PRODUCTION-DRAFT.md)
- [Chrome extension feasibility](docs/CHROME-CAPTURE-FEASIBILITY.md)
- [RC2 release gates](docs/RC2-CANDIDATE.md)

<img src="docs/workspace-desktop.png" alt="UcuzuBul static demo on desktop before adding the first listing" width="760" />

<img src="docs/workspace-mobile.png" alt="UcuzuBul mobile workspace before adding the first listing" width="360" />

## Key Capabilities

- **Cost-Optimized Search Engine (`@ucuzubul/core`)**: Replaces legacy 24-call search fan-outs with consolidated queries + adaptive fallback, bounded LRU+TTL caching, in-flight promise coalescing, token-bucket rate limiting, retries with jitter, timeouts, circuit breaking, and same-source repost deduplication.
- **Bilingual (Turkish + English) Secondhand Intelligence**:
  - Locale-accurate Turkish normalization and 81-province extraction.
  - Context-scored TRY price extraction (filtering shipping, installments, accessories, and symbolic/placeholder price disclaimers).
  - Negation-aware Turkish and English defect detection (`çiziksiz`, `arızasız`, `tamir görmemiş`, `scratch-free`, `no cracks`, `never repaired`) with severity levels (`critical`, `major`, `minor`) and condition grades.
  - Storage capacity (`128gb` vs `256gb`), chip (`M1` vs `M2`), and model-variant mismatch detection plus listing URL classification and age/sold detection.
- **Market Analytics & Trust**:
  - IQR-outlier-filtered market value estimation (`estimateMarketValue` with sample size and confidence), 0–100 deal scoring (`calculateDealScore`), fraud/anomaly risk assessment (`assessListingRisk`), clean alternative finder (`findAlternatives`), and persistent price tracking (`PriceTracker`).
  - Untrusted external content sanitization, prompt-injection neutralization, anti-SSRF URL validation, and credential redaction.
- **Read-only assistant server** with 14 tools, a research prompt, a widget and two transports. [Setup and scope](integrations/mcp/KURULUM.md).
- **Legacy MCP server (`@ucuzubul/mcp`)**: Supports **stdio** and **Streamable HTTP** transports with 9 tools (`search_products`, `compare_prices`, `analyze_listing`, `detect_defects`, `estimate_market_value`, `calculate_deal_score`, `assess_listing_risk`, `find_alternatives`, `track_price`), resources, and prompts.
- **Developer Ecosystem**: REST API + OpenAPI 3.1 (`@ucuzubul/api`), TypeScript SDK (`@ucuzubul/sdk`), Python SDK (`packages/sdk-py`), Docker & Compose, deterministic benchmarks, CI/CD, and integration examples for Claude, Codex, ChatGPT, and Gemini.

## Quickstart

### 1. Prerequisites & Installation

- Node.js 22.16+ (for `--env-file-if-exists`)
- Python 3.10+ (optional, for the Python SDK)
- For the optional provider-backed legacy search only, use an authorized local catalog via `UCUZUBUL_CATALOG_FILE` or a permitted provider. The 14-tool assistant and manual workspace run without keys.

```bash
npm install --legacy-peer-deps
npm run build:packages
cp .env.example .env # Windows PowerShell: Copy-Item .env.example .env
```

### 2. Reproducible Offline Quickstart (No Paid API Calls)

Test the core engine, REST API, and Python SDK locally using the synthetic sample catalog:

```bash
# Node core quickstart
node examples/quickstart.mjs

# Or start the REST API backed by the sample catalog:
UCUZUBUL_CATALOG_FILE=examples/catalog/sample-catalog.json npm run api:start
# In another shell:
python examples/quickstart.py
```

### 3. Run the Preserved Web Application

```bash
npm run dev
# Production build:
npm run build
```

### 4. Legacy MCP installation and transport modes

This section describes the 9-tool profile with tracker writes. For the read-only
assistant, run `npm run build:mcp` and `node dist/mcp/ucuzubul.mjs --config all` instead.

```bash
# Stdio transport (Claude Desktop, Claude Code, Codex, Cursor, Gemini CLI)
npm run mcp:stdio

# Streamable HTTP transport (http://127.0.0.1:3100/mcp)
npm run mcp:http
```

- **Claude Code**: `claude mcp add ucuzubul -- node /ABS/PATH/TO/ucuzubul/packages/mcp/dist/cli.js`
- **Claude Desktop**: See [examples/claude/README.md](examples/claude/README.md)
- **OpenAI Codex CLI**: See [examples/codex/README.md](examples/codex/README.md)
- **Gemini CLI / SDK**: See [examples/gemini/README.md](examples/gemini/README.md)
- **ChatGPT Actions / Remote MCP**: See [examples/chatgpt/openapi-actions-guide.md](examples/chatgpt/openapi-actions-guide.md)

> Note: When binding the MCP or REST HTTP server to a non-loopback host (`0.0.0.0`), `UCUZUBUL_MCP_TOKEN` / `UCUZUBUL_API_TOKEN` is required.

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
# Set UCUZUBUL_API_TOKEN and UCUZUBUL_MCP_TOKEN in .env first
docker compose up --build
```

## Tests & Deterministic Benchmarks

```bash
npm run build:packages                                # Compile all TypeScript workspace packages
npm run typecheck                                     # Workspace + web app TypeScript check
npm test                                              # Vitest core, MCP (stdio + HTTP), REST API, TS SDK suites
npm run test:offline                                  # Dependency-free offline regression suite
python -m unittest discover -s packages/sdk-py/tests  # Python SDK tests
npm run benchmark                                     # Offline accuracy & throughput benchmark harness
```

## Documentation & Governance

- [Changelog](CHANGELOG.md)
- [Repository Audit](docs/AUDIT.md)
- [Architecture Overview](docs/ARCHITECTURE.md)
- [API & MCP Reference](docs/API.md)
- [Authorized Catalog Format](docs/CATALOG.md)
- [Release Checklist](docs/RELEASE-CHECKLIST.md)
- [Integration Examples](examples/) (Claude, Codex, ChatGPT, Gemini, Quickstarts)
- [Security Policy](SECURITY.md)
- [Contributing Guide](CONTRIBUTING.md)

## License & Dependencies

Licensed under the [MIT License](LICENSE). Runtime dependencies use permissive open-source licenses (MIT, Apache-2.0, ISC, BSD); `@mendable/firecrawl-js` is an optional live search backend and can be replaced cleanly with `CatalogSearchProvider` (`UCUZUBUL_CATALOG_FILE`) or any custom `SearchProvider`.

## Deployment & Reliability Notes

- This is a local-development release candidate (`v0.3.0-rc.2`). HTTP endpoints must not be exposed directly to the public internet without TLS termination, production auth/tenant isolation, network egress filtering, and multi-process transactional storage.
- A hard per-search **provider invocation** budget (`maxApiCalls`, 0–32) is enforced across sources, including explicit retries (excluding optional `HEAD` availability probes).
- Search and comparison return `status` (`ok`, `partial`, `unavailable`). Always inspect `status` and `sourceErrors`; an unavailable provider is not evidence of zero marketplace inventory.
- Listings carry provenance (`evidence`) and `trust` metadata. Seller text, asking prices, freshness signals, and risk scores are heuristics over untrusted external content and are not guarantees.

### Offline Docker demo and runtime checks

For an explicit, local-only demonstration with synthetic data (not real listings),
see [Docker runtime verification](docs/DOCKER-RUNTIME.md). The demo requires no
Firecrawl credits. Never expose the demo as a live marketplace service.

## Candidate follow-up

See [RC2 candidate audit](docs/RC2-AUDIT.md) for changes, verification evidence and outstanding release gates.

## Windows geliştirme / Windows development

Bu kontrol kopyası bir kararlı sürüm değildir. Node.js 22+ ve Python 3.12 önerilir.
This checkpoint is not a stable release. Use Node.js 22+ and Python 3.12.

```powershell
npm ci --legacy-peer-deps --ignore-scripts --no-audit --no-fund
npm run build:packages
npm run typecheck
npm test
npm run test:offline
python -m unittest discover -s packages/sdk-py/tests -v
npm run lint
npm run build
npm run benchmark
```

Start the web app locally with `npm run dev`. Use an authorized local catalog for
offline verification. Turkish setup, live-source restrictions, GitHub Secrets and
credit controls are explained in [Pazaryeri erişimi / Marketplace access](docs/MARKETPLACE-ACCESS.md).
Local catalog and reference currency estimates are labeled independently of live inventory.

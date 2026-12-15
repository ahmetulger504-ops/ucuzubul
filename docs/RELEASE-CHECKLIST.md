# Release Candidate (`v0.3.0-rc.1`) — Verification Checklist

## Historical RC1 verification (not verification of the new candidate)

- Original GitHub repository cloned cleanly (`origin = https://github.com/ahmetulger504-ops/ucuzubul.git`), `main` branch preserved untouched at original HEAD (`74c19d6`), all v0.2 and v0.3 work isolated on `feat/ai-shopping-intelligence`.
- Workspace package builds (`tsc -p packages/*/tsconfig.json` for `core`, `mcp`, `api`, `sdk-ts`) and full TypeScript check (`tsc --noEmit` across workspaces and `src/`).
- Vitest suite covering Phase 1 core optimizations, Phase 2 intelligence & InMemory MCP client-server across all 9 tools, and Phase 3 REST API, OpenAPI 3.1, TypeScript SDK, real `StdioClientTransport` MCP server, real `StreamableHTTPClientTransport` MCP server + HTTP security controls (`401`/`403`/`404`/`400`/`413`/`429`), timeout/redaction/coalescing, bilingual EN/TR defect detection, and storage/chip variant mismatching.
- Dependency-free offline reliability regression suite (`npm run test:offline` — 13 cases).
- Python SDK `unittest` suite against local `ThreadingHTTPServer` mock (`packages/sdk-py/tests/test_client.py`).
- Offline accuracy, throughput, and cost-simulation benchmark harness (`benchmarks/run-benchmarks.ts`).
- ESLint + Prettier checks across `packages/*/src`, `tests`, and `benchmarks`, plus TanStack Start + Vite + Nitro production web build (`vite build`).

## Environment notes (when reproducing on a clean machine)

Run from the **original Git clone** on the feature branch:

```powershell
git status
git remote -v
git log --oneline -5
npm install --legacy-peer-deps
npm run build:packages
npm run typecheck
npm test
npm run test:offline
npx eslint packages/core/src packages/mcp/src packages/api/src packages/sdk-ts/src tests benchmarks
npm run build
npm run benchmark
python -m unittest discover -s packages/sdk-py/tests -v
```

Note: In this Windows sandbox, Docker daemon (`docker build`) is not installed and network access is disabled, so Docker image compilation and live Firecrawl marketplace scraping were not executed locally (GitHub Actions `.github/workflows/ci.yml` includes the Docker build check job for CI runners).

## Live acceptance criteria (before production deployment)

1. Obtain an authorized data source (`FIRECRAWL_API_KEY` or an operator-authorized `UCUZUBUL_CATALOG_FILE`); never commit credentials or sensitive seller catalogs.
2. Test at least two real product families on each authorized marketplace and manually compare URLs, variant, condition, currency, and asking price against the source.
3. Verify Firecrawl billing/credit usage against `telemetry.totalApiCalls` and confirm marketplace terms, privacy, and access restrictions are respected.
4. Before public exposure, deploy behind TLS termination with strong `UCUZUBUL_API_TOKEN` / `UCUZUBUL_MCP_TOKEN` secrets, strict `UCUZUBUL_CORS_ORIGIN` / `UCUZUBUL_MCP_ORIGIN`, DNS/egress controls, and a transactional multi-process tracker store.

## RC follow-up — Docker runtime gate

The follow-up patch adds the Compose demo override and container smoke tests to
CI. See [Docker runtime verification](DOCKER-RUNTIME.md) for reproduction.
Do not mark this gate complete until the updated GitHub Actions job passes.
The synthetic catalog does not satisfy the live marketplace acceptance criteria.

## Candidate follow-up audit

See [candidate audit](RC2-AUDIT.md) for the latest offline evidence and remaining gates.

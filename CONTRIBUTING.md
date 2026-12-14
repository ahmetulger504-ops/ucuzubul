# Contributing to UcuzuBul

Thank you for contributing to UcuzuBul!

## Development Setup

```bash
npm install --legacy-peer-deps
npm run build:packages
npm test
```

For the Python SDK tests:

```bash
python -m unittest discover -s packages/sdk-py/tests -v
```

## Workspace Structure

- `src/`: Preserved TanStack Start + React web application.
- `packages/core`: Marketplace intelligence engine, Turkish NLP helpers, adapters, resilience, security guards.
- `packages/mcp`: Provider-agnostic MCP server (stdio & Streamable HTTP) exposing 9 tools.
- `packages/api`: Web-standard REST API and OpenAPI 3.1 generator.
- `packages/sdk-ts`: Official TypeScript REST client SDK.
- `packages/sdk-py`: Official Python REST client SDK.
- `tests/`: Vitest integration and unit test suites.
- `benchmarks/`: Deterministic offline accuracy and throughput benchmarks.

## Pull Request Guidelines

1. Keep the existing React web application working (`npm run build`).
2. Add or update unit/integration tests for any behavioral change (`npm test`).
3. Ensure TypeScript checks (`npm run typecheck`) and ESLint pass on modified packages.
4. Respect platform restrictions and authorized data sources — never bypass anti-bot protections or access controls.
5. Treat all external marketplace listing content as untrusted data and preserve sanitization/SSRF guards.
6. Never commit secrets, `.env` files, or API keys.

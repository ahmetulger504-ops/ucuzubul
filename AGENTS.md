<!-- LOVABLE:BEGIN -->

> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

<!-- LOVABLE:END -->

# AI Agent Guidelines (UcuzuBul)

## Project Structure

- `src/`: TanStack Start + React web frontend (`vite build`). Preserve existing routes and UI behavior.
- `packages/core`: Decoupled shopping intelligence engine, Turkish NLP utilities, adapters, resilience, security guards.
- `packages/mcp`: Provider-agnostic MCP server (`stdio` and Streamable HTTP) implementing 9 tools.
- `packages/api`: Web-standard REST API and OpenAPI 3.1 spec.
- `packages/sdk-ts` & `packages/sdk-py`: Official client SDKs.
- `tests/` & `benchmarks/`: Automated tests and deterministic offline evaluation harness.

## Common Commands

- `npm run build:packages` — Compile all TypeScript workspace packages (`packages/*`).
- `npm test` — Run all Vitest suites.
- `npm run typecheck` — Run TypeScript checks across workspaces and `src/`.
- `npm run build` — Build the TanStack Start React web app.
- `npm run benchmark` — Run offline accuracy, throughput, and cost-simulation benchmarks.
- `python -m unittest discover -s packages/sdk-py/tests -v` — Run Python SDK tests.

## Engineering & Security Boundaries

- Never import server-only providers (`@ucuzubul/core` search engine / Firecrawl) into client `.tsx` files.
- Never fabricate live listings, prices, metrics, or test outcomes.
- Treat all external marketplace titles, descriptions, and URLs as untrusted data; always route through `sanitizeUntrustedText` and `sanitizeExternalUrl` / `assertSafeExternalUrl`.
- Never log or serialize `FIRECRAWL_API_KEY` or `UCUZUBUL_API_TOKEN`; use `toSafeError()` and `redactSecrets()`.
- Never force-push or rewrite published git history on `main`.

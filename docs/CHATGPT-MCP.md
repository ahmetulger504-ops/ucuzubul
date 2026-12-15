# UcuzuBul — ChatGPT MCP development integration

This is a development branch, not a release. The RC2 tag, main branch and
published GitHub Pages demo are unaffected. No production access is implied.

## Local read-only MCP

```sh
npm ci --legacy-peer-deps --ignore-scripts --no-audit --no-fund
npm run build:packages
node packages/mcp/dist/cli.js --chatgpt
node packages/mcp/dist/cli.js --chatgpt --http
```

HTTP defaults to loopback, port 3100, route `/mcp`. Without `--chatgpt`, the
legacy UcuzuBul MCP interface is unchanged. Do not publicly expose the local
catalog, stored snapshots, operator environment variables or local model. The
ChatGPT profile has exactly eight read-only tools: `search_products`,
`compare_products`, `verify_listing`, `analyze_listing`, `translate_listing`,
`get_price_history`, `get_supported_marketplaces`, `get_search_diagnostics`.
There are no purchasing, message-sending, or tracker mutation tools.

- A configured `UCUZUBUL_CATALOG_FILE` enables an explicitly supplied local
  catalog. Saved observations are not live inventory. Search with no
  authorized catalog reports unavailable rather than fabricating listings.
- The local connector may receive an injected read-only tracker for real stored
  asking-price history. No tracker means unavailable; it does not backfill
  history or create watches.
- `UCUZUBUL_CHATGPT_LOCAL_GEMMA=1` enables local-only analysis and translation
  when Ollama serves `gemma4:12b`. There is no cloud AI fallback. Analysis is
  advisory and findings stay grounded in the supplied text. A Site Worker
  cannot access your computer's Ollama at localhost.
- Listing verification checks evidence already provided and safe link structure;
  it does not claim sale status, confirmed live stock or refresh price without
  a separately authorized live provider. Stored comparisons do not certify
  the underlying seller claims.
- A read-only MCP Apps widget renders search results, source/evidence,
  prices and warnings within its sandbox. It uses no browser network requests.
  Plain-text tool content remains available on hosts without UI support.

## Separate private Sites app

The Worker in `integrations/chatgpt-sites` is a **three-tool hosting pilot**,
not the entire local connector. It exposes stateless `POST /mcp` with
`server/discover`, `tools/list` and `tools/call` for the Sites protocol,
without exposing local history, private catalog or Ollama. Its authorized
Pricelists query sends only a canonical product term and destination country,
with one bounded request and no redirection. It never treats API candidates as
verified listings. Follow the native Sites build/manifest workflow and confirm
owner-only audience before private deployment. Actual ChatGPT tool invocation
must be tested after Site publication and plugin installation; local protocol
and browser widget checks are not substitutes.

Private testing options and current requirements:

- [OpenAI Apps SDK / MCP connection](https://developers.openai.com/plugins/deploy/connect-chatgpt)
- [ChatGPT Sites plugin hosting](https://help.openai.com/en/articles/20001547-hosting-a-plugin-with-chatgpt-sites)
- [MCP Apps widget protocol](https://developers.openai.com/plugins/build/chatgpt-ui)
- [Secure MCP Tunnel](https://developers.openai.com/api/docs/guides/secure-mcp-tunnels)
  (tunnel permissions and credentials required; no paid service was activated).

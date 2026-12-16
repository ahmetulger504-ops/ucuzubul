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
ChatGPT profile retains these eight original read-only tools: `search_products`,
`compare_products`, `verify_listing`, `analyze_listing`, `translate_listing`,
`get_price_history`, `get_supported_marketplaces`, `get_search_diagnostics`.
It also registers the six new analysis tools below, with fourteen tools in total.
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

## Hybrid web research and analysis / Hibrit web araştırması ve analiz

When provider search is unavailable, **ChatGPT** searches the web and opens the actual listing page, then sends a small JSON record to the UcuzuBul external analysis tools. The server has no ChatGPT web-search capability and neither follows nor verifies submitted URLs. Never pass seller contact details, private URLs, cookies or other credentials. Use only site-permitted access. Do not fill missing prices or conditions from guesses.

Sağlayıcı kullanılamadığında aramayı **ChatGPT** yapar; ilan sayfasında gördüğü bilgiyi MCP'ye aktarır. MCP sunucusu ilan bağlantılarını açmaz, stok ve fiziksel kondisyon doğrulamaz. Dış gözlemler `chatgpt_web_research`, sağlayıcı sonuçları `ucuzubul_provider` olarak etiketlenir. İlanın yayımlanma tarihi (`listedOn`, varsa) ile gözlem tarihi (`observedOn`) ayrı tutulur.

| Tool                                         | Use                                                                                                                                                                                                                 |
| -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `analyze_external_listings`                  | Submit a product and a batch of up to 12 observed listings.                                                                                                                                                         |
| `validate_product_match`                     | Check brand/model/edition and requested storage against one observation.                                                                                                                                            |
| `extract_listing_defects`                    | Extract disclosed defects and warnings; absence of a signal does not mean defect-free.                                                                                                                              |
| `compare_external_listings`, `rank_listings` | Separate country, currency, sales condition and optionally condition grade. Rank recent opened pages first, then seller-text signals, condition grade and asking price.                                             |
| `calculate_market_value`                     | Median asking price only with at least five distinct recent comparable page observations in the same currency, country, condition grade and identifiable cohort. No currency conversion or transaction-price claim. |
| `translate_listing`                          | Local server optional Gemma; private hosted worker translates known complete phrases and hands the rest to ChatGPT for display-only translation. Keep the original text separate.                                   |

The product fields are `brand`, `model` (without storage), optional `capacityGb` and optional `variant`. One observation contains `title`, `description`, `price` (positive major-unit `amount` and ISO `currency`, or null), `condition` (used, refurbished, new, or unknown), optional `grade` and `country`, direct `url`, `observedOn` (ISO date), optional `listedOn`, and `evidence` (`opened_listing_page` only if the full listing was opened; otherwise `search_snippet`). Do not publish prompted examples as actual listings or label snippets as live verification.

For an independent end-to-end check, enable UcuzuBul in a **new** ChatGPT chat with web research available. Ask it to search the web for a used Vivo X200 Pro 512 GB, iPhone 13 Pro 128 GB, or PS5, open an actual listing, and send only observed facts to `analyze_external_listings` instead of calling `search_products`. Inspect the tool call and distinguish a web-sourced observation from any native provider result. Use `calculate_market_value` with a small sample to confirm the tool returns insufficient data instead of an invented estimate.

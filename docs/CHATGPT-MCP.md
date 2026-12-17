# UcuzuBul — ChatGPT MCP development integration

This is a development branch, not a release. The RC2 tag, main branch and
published GitHub Pages demo are unaffected. No production access is implied.

## Selecting a connection

Use [the Turkish setup guide](../integrations/mcp/KURULUM.md) for the portable package.
Run `npm run build:mcp` to reproduce it. The standalone `dist/mcp/ucuzubul.mjs` accepts
`--check`, `--config all`, `--http`, `--catalog` and `--history`. Its default stdio profile
has 14 read-only tools. Its HTTP port is 3100. The separate web app uses port 3000.

The hosted Worker has 10 tools. An existing private installation retains its
current version until its owner deploys an update. No hosting account, external
endpoint, access token or tunnel is provisioned by this package. Test changes
locally with `npm run test:mcp:worker` before an authorized deployment.

Both profiles include the prompt `ikinci_el_arastir`, supported by AI clients
with MCP prompt discovery. For explicit requests for historical records,
`search_products` accepts `mode: "archive"`. On Node use `query`, on the Worker
use `model`. The 3 summaries come from the [16 December field notes](USED-DISCOVERY-2026-12-16.md).
The observation date does not imply a current market price, publication date or stock.
Default Node search uses the selected catalog. Default Worker search can send a
short model and country query to Pricelists and reports unverified candidate counts.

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
  When the host advertises link opening, users can explicitly open a previously
  opened HTTPS listing from supported marketplaces. No automatic navigation.
  Plain-text tool content remains available on hosts without UI or link support.

## Separate private Sites app

The Worker in `integrations/chatgpt-sites` is a read-only hosting pilot,
not the entire local connector. It exposes its tool list, hybrid analysis tools
and a comparison UI resource over stateless `POST /mcp`, without exposing local
history, private catalog or Ollama. The bounded Pricelists diagnostic sends a
short product query and destination country, with no redirection. It never
treats API candidates as verified listings. Follow the native Sites build
and confirm an owner-only audience before private deployment. Local protocol
and browser widget checks are not substitutes for a real ChatGPT test.

Private testing options and current requirements:

- [OpenAI Apps SDK / MCP connection](https://developers.openai.com/plugins/deploy/connect-chatgpt)
- [ChatGPT Sites plugin hosting](https://help.openai.com/en/articles/20001547-hosting-a-plugin-with-chatgpt-sites)
- [MCP Apps widget protocol](https://developers.openai.com/plugins/build/chatgpt-ui)
- [Secure MCP Tunnel](https://developers.openai.com/api/docs/guides/secure-mcp-tunnels)
  (tunnel permissions and credentials required; no paid service was activated).

## Hybrid web research and analysis / Hibrit web araştırması ve analiz

When provider search is unavailable, **ChatGPT** searches the web and opens the actual listing page, then sends a small JSON record to the UcuzuBul external analysis tools. The server has no ChatGPT web-search capability and neither follows nor verifies submitted URLs. Never pass seller contact details, private URLs, cookies or other credentials. Use only site-permitted access. Do not fill missing prices or conditions from guesses.

Sağlayıcı kullanılamadığında asistan izinli bir web araması yapabiliyorsa ilan sayfasında gördüğü bilgiyi MCP'ye aktarır. MCP sunucusu ilan bağlantılarını açmaz, stok ve fiziksel kondisyon doğrulamaz. Dış gözlemler taşınabilir sunucuda `client_observations`, ChatGPT Worker üzerinde `chatgpt_web_research` etiketiyle gösterilir. Sağlayıcı sonuçlarının etiketi `ucuzubul_provider` olur. İlanın yayımlanma tarihi (`listedOn`, varsa) ile gözlem tarihi (`observedOn`) ayrı tutulur.

| Tool                                         | Use                                                                                                                                                                                                                 |
| -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `analyze_external_listings`                  | Submit a product and a batch of up to 12 observed listings.                                                                                                                                                         |
| `validate_product_match`                     | Check brand/model/edition and requested storage against one observation.                                                                                                                                            |
| `extract_listing_defects`                    | Extract disclosed defects and warnings; absence of a signal does not mean defect-free.                                                                                                                              |
| `compare_external_listings`, `rank_listings` | Separate country, currency, sales condition and optionally condition grade. Rank recent opened pages first, then seller-text signals, condition grade and asking price.                                             |
| `calculate_market_value`                     | Median asking price only with at least five distinct recent comparable page observations in the same currency, country, condition grade and identifiable cohort. No currency conversion or transaction-price claim. |
| `translate_listing`                          | Local server optional Gemma; private hosted worker translates known complete phrases and hands the rest to ChatGPT for display-only translation. Keep the original text separate.                                   |

The product fields are `brand`, `model` (without storage), optional `capacityGb` and optional `variant`. One observation contains `title`, `description`, `price` (positive major-unit `amount` and ISO `currency`, or null), `condition` (used, refurbished, new, or unknown), optional `grade` and `country`, direct `url`, `observedOn` (ISO date), optional `listedOn`, and `evidence` (`opened_listing_page` only if the full listing was opened; otherwise `search_snippet`). Do not publish prompted examples as actual listings or label snippets as live verification.

### Comparison quality / Karşılaştırma kalitesi

- `condition` stays as supplied; `conditionEvidence` is a separate text check.
  Used, refurbished and new are not interchangeable. Conflicting explicit claims
  are withheld from comparison. “Like new” describes cosmetic grade, not a
  factory-new product. Missing condition is never inferred into eligibility.
  Rules cover common Turkish, English, German, French, Spanish, Polish and
  Italian seller terms; this is not full translation or physical inspection.
- Optionally pass an explicitly observed page badge as `reportedAvailability`
  (available, sold, reserved, removed or unknown). Sold, reserved or removed
  notices block comparison. An “available” claim does not prove stock.
- `excludedByReason` explains each excluded observation's first applicable
  reason. `duplicateObservations` counts repeated observations, not additional
  listings. An opened page takes priority over a same-day search snippet;
  equal-strength contradictory observations are withheld. These are checks on
  submitted evidence, not proof about the seller.
- `calculate_market_value` returns the comparison and valuation screening
  counts in `selection`, including for insufficient samples. Capacities such
  as 128 GB and 256 GB are never averaged together. Common RAM/storage
  shorthand such as `16/512` is read as a pair only for recognized Android
  listings and relevant contexts. For supported discrete GPU names, GPU
  memory is used instead of the host system’s RAM and storage. Price is an
  observed asking price, never a transaction or inventory guarantee.
- PlayStation 5 variants can use observed CFI chassis codes and disc format
  evidence. Conflicting model/drive claims do not match an exact variant. A Pro
  console can accept a separately supplied drive; that drive is not assumed to be
  attached. See Sony’s [console support](https://www.playstation.com/en-gb/support/hardware/ps5/)
  and [disc drive compatibility](https://direct.playstation.com/en-us/buy-accessories/disc-drive-for-ps5-digital-edition-consoles).
- Private or signed listing URLs are not accepted. Do not send access tokens or
  seller contact details. URL normalization does not visit the source.

İlanın satış durumu ve kozmetik derecesi ayrıdır. “Sıfır gibi” ürünün sıfır
olduğunu kanıtlamaz. Çelişen ilanlar karşılaştırmaya girmez; nedenleri araç
çıktısında gösterilir. Piyasa tahmini yalnızca yeterli sayıdaki yakın tarihli,
karşılaştırılabilir ilan fiyatını özetler.

For an independent end-to-end check, enable UcuzuBul in a **new** ChatGPT chat with web research available. Ask it to search the web for a used Vivo X200 Pro 512 GB, iPhone 13 Pro 128 GB, or PS5, open an actual listing, and send only observed facts to `analyze_external_listings` instead of calling `search_products`. Inspect the tool call and distinguish a web-sourced observation from any native provider result. Use `calculate_market_value` with a small sample to confirm the tool returns insufficient data instead of an invented estimate.

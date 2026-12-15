# Marketplace access and evidence

An adapter describes result domains and expected listing shape. It does not establish
an official partnership, access authorization, or verified live availability.
Do not bypass logins, CAPTCHAs, rate limits or access restrictions. An indexing
provider does not grant the underlying site's permissions. Verify source terms and
any operator rights before enabling any live lookup or freshness probe.

| Source                                                                    | Verified integration boundary                                                                                                                                                                                                                                                                      |
| ------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| eBay US / UK                                                              | [Browse API](https://developer.ebay.com/develop/api/buy) is the preferred route for buyer-side search. Production use is [subject to approval](https://www.developer.ebay.com/api-docs/buy/buy-requirements.html); use the correct marketplace header. No production key or approval was verified. |
| Amazon                                                                    | [Creators API](https://affiliate-program.amazon.com/creatorsapi/docs/) requires the appropriate Associates relationship and [permitted usage](https://affiliate-program.amazon.com/help/operating/policies). It is not enabled as a general product search connector.                              |
| Sahibinden                                                                | The [official transfer API](https://yardim.sahibinden.com/hc/tr/articles/19780244786460-API-Kullan%C4%B1m%C4%B1-ile-Veri-Transferi) covers a business's own eligible real-estate and vehicle listings; it is not authorization for sitewide buyer search.                                          |
| letgo                                                                     | [Community rules](https://help.letgo.com/hc/tr/articles/5329884555282-letgo-Topluluk-Kurallar%C4%B1) restrict automated collection. Do not enable automated collection without applicable authorization.                                                                                           |
| Dolap / Gardrops                                                          | No authorized sitewide buyer-search API was verified. Keep live authorization pending.                                                                                                                                                                                                             |
| Trendyol / Hepsiburada                                                    | [Trendyol](https://developers.trendyol.com/v2.0/) and [Hepsiburada](https://developers.hepsiburada.com/tr/) seller APIs are not a grant for sitewide buyer search. Not enabled.                                                                                                                    |
| Kleinanzeigen, Leboncoin, Wallapop, Subito, Marktplaats, Gumtree, Mercari | Configured domain rules are tested with local fixtures. Authorization and live availability were not verified.                                                                                                                                                                                     |
| N11, AliExpress, Vinted, Akakçe, Cimri                                    | Not enabled; no applicable approved feed was verified in this pass.                                                                                                                                                                                                                                |

The manual live workflow accepts 1–4 named sources and requires an explicit credit
confirmation. It asks for at most ten indexed results per source, no page scraping
or retries. See [Firecrawl billing](https://docs.firecrawl.dev/billing) and the
provider dashboard for current usage. No successful live checks were claimed.

## Store credentials without putting them in source code

1. Create a key on the [Firecrawl dashboard](https://www.firecrawl.dev/app).
   Use the free plan and configure an API key spending limit where available.
2. Open [the repository's Actions secrets](https://github.com/ahmetulger504-ops/ucuzubul/settings/secrets/actions).
   Choose **New repository secret** and enter the name `FIRECRAWL_API_KEY`.
   Paste the value directly there, not in chat, code, logs, screenshots or commit messages.
3. Once the workflow exists on an eligible branch, dispatch it with only authorized
   source names and approve the maximum credit use. Review the sanitized artifact.
   An empty search is inconclusive, not a live pass.

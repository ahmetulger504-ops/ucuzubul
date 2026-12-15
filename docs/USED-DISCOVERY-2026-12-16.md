# Used electronics discovery audit — 16 December 2026 (Türkiye time)

**Outcome: 0/3 automatically verified.** Three relevant public detail pages
were independently opened by a person-facing browser. They were not fed into
the automated search, and they are not a substitute for its acceptance test.

## Independent searches

| Engine / scope                                                                                 | Actual result                                                                                                                                                                                                                                                  |
| ---------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [SearXNG / Pricelists](https://github.com/ahmetulger504-ops/ucuzubul/actions/runs/49659172757) | 9 live requests; TR first, then GB and DE. All HTTP 200; no query timeout. Vivo returned 3 nonmatches per country. iPhone and PS5 had zero raw offers per country. 139–289 ms to upstream response headers.                                                    |
| [Nostr NIP-50 search relay](https://nos.today/about)                                           | Independent read-only public WebSocket query for NIP-99 listings (kind 30402), preceding 30 days. All three products returned EOSE, meaning search finished, with zero events. Not evidence that the wider Nostr network or the public web contains no offers. |
| [Marginalia Search](https://about.marginalia-search.com/article/api/)                          | Independent developer experiment, first Turkish query only. HTTP 429 at 01:06:09 Türkiye time, 1,394 ms elapsed; remaining requests skipped. This does not mean no matches. Not added to the production app.                                                   |
| [GSA Auctions](https://gsa.github.io/auctions_api/basics)                                      | Documented initial browse request redirected; no verified dataset. Government auctions would not establish a fixed asking price. Not enabled.                                                                                                                  |

The SearXNG configuration registers only `permittedpricelists`, a scoped
`json_engine` bridge to one documented anonymous price-comparison API.
It did not query Google, Bing, DuckDuckGo, or any marketplace directly. The
past engine-name and readiness failures were runtime failures; the current
nine queries show an upstream coverage/quality limitation, not a timeout or
proof that the listings do not exist. Locale, used wording and country were
varied; A2638 is the [iPhone model for the relevant market](https://support.apple.com/tr-tr/111871).
The PS5 CFI-1000 query narrows to the [original series](https://www.playstation.com/tr-tr/support/hardware/ps5/).
Do not infer that all regional models, PS5 Slim, or Digitals were covered by this
exact query. The prior broader PS5 terms also produced no Pricelists offers.

## Marketplace access, price, and condition

| Source                                                                                     | Free and automated access                                                                                                         | Actual record / link / price and condition in this audit                                                                                         |
| ------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| [Sahibinden](https://www.sahibinden.com/sozlesmeler/ek-1-kullanim-kosullari-37)            | No approved sitewide buyer automation. Documented transfer API is for eligible businesses' own property and vehicle listings.     | Two indexed full pages had price and condition, but normal browser prompted login. Not counted as current direct verification or automated data. |
| [Dolap](https://dolap.com/sss)                                                             | Free human browsing where public; authorized open buyer-search API not verified.                                                  | No target detail page with current price and explicit used condition verified in this pass.                                                      |
| [Gardrops](https://www.gardrops.com/aydinlatma-metni.html)                                 | No authorized open buyer-search API verified. An exposed domain does not grant access.                                            | No target detail page with current price and condition verified.                                                                                 |
| [eBay Browse](https://developer.ebay.com/api-docs/buy/static/buy-requirements.html)        | Official buyer search uses OAuth and production approval. No authorized production credentials available in this audit.           | Indexed eBay Germany detail page showed a used 128 GB iPhone 13 Pro at EUR 249. Current live page not independently verified. No API call sent.  |
| [Facebook Marketplace](https://about.fb.com/news/2021/04/how-we-combat-scraping/)          | No authorized open Marketplace search; Meta requires permission for automatic access.                                             | No target record or page price / condition verified.                                                                                             |
| [Kleinanzeigen](https://themen.kleinanzeigen.de/nutzungsbedingungen/)                      | Direct human browsing accessible for the Vivo page; no approved sitewide automation.                                              | Exact 512 GB, seller declares used, EUR 500 negotiable; Berlin pickup only.                                                                      |
| [OLX Poland](https://developer.olx.pl/docs)                                                | OAuth partner listing management does not grant anonymous sitewide buyer search. Other OLX markets were not inferred from Poland. | Indexed PS5 candidate's detail page did not open via the verification tool; no fresh price/condition counted.                                    |
| [Vinted](https://www.vinted.com/terms-and-conditions)                                      | Unapproved bots/scraping restricted; no authorized open buyer-search API verified.                                                | No target detail page with price and explicit condition verified.                                                                                |
| [Letgo](https://help.letgo.com/hc/tr/articles/5329884555282-letgo-Topluluk-Kurallar%C4%B1) | No approved buyer automation verified. Direct human viewing of available pages possible.                                          | Two exact items opened with price and explicit used condition. Vivo candidate redirected to a category and was excluded.                         |

## Manually verified direct pages

- [Vivo X200 Pro 512 GB at Kleinanzeigen](https://www.kleinanzeigen.de/s-anzeige/vivo-x200pro-512gb/3594369977-173-3469):
  EUR 500 negotiable, secondhand / very good, Berlin-Pankow collection only;
  posted 9 December 2026. Observed 16 December 2026 Türkiye time.
- [iPhone 13 Pro 128 GB at Letgo](https://www.letgo.com/item/iphone-13-pro-degisen-yok-tertemiz-dusme-ezik-yok-tertemiz-turkiye-iid-1737103270):
  TRY 33,000, used, posted 6 December. Battery health listed at 70–79%.
  Observed 16 December 2026 Türkiye time.
- [PlayStation 5 at Letgo](https://www.letgo.com/item/sahibinden-satlk-iki-kollu-az-kullanlms-gta-6-ve-ea-fc-27-li-ps5-iid-1737197783):
  TRY 38,000, used, listed as PS5 1 TB, posted 15 December. Exact CFI number
  not reported; included account has not been verified and adds no assessed
  value. Observed 16 December 2026 Türkiye time.

These are page signals, not seller confirmations or checkout. No contact,
payment, posting, paid access, Firecrawl credits, or access workaround was used.

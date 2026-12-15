# Live used-product audit (development branch)

SearXNG receives each search and calls a narrow live gateway. The gateway sends
one read-only request per query to the [documented anonymous Pricelists API](https://www.pricelists.org/en/agent-docs),
with a delivery country. No sample feed, cached response, search-engine fallback,
or direct marketplace scrape is used. Delivery country is not proof of a
seller's location or of shipping availability.

The audit checks Vivo X200 Pro 512 GB, iPhone 13 Pro 128 GB and PlayStation 5
for explicitly used offers, with Türkiye and Poland requested separately.
A response code or an empty result does not pass. Even a price-bearing source
offer stays a lead until its actual listing page is verified manually. The
API's availability check time, application observation time, and publication
time are different fields. An unavailable or ambiguous condition never qualifies
as used. Renewed and open-box are separate conditions.

The [live CI run](https://github.com/ahmetulger504-ops/ucuzubul/actions/runs/49657536464)
made six live queries. Both countries returned three unrelated Vivo candidates
and no iPhone or PS5 candidate. No verified listing was found, so the audit failed.

- [Sahibinden](https://yardim.sahibinden.com/hc/tr/articles/19780244786460-API-Kullan%C4%B1m%C4%B1-ile-Veri-Transferi):
  the documented transfer API does not authorize buyer-side electronics search.
- Dolap and Gardrops: no authorized public buyer-search API verified separately.
  [Letgo](https://help.letgo.com/hc/tr/articles/5329884555282-letgo-Topluluk-Kurallar%C4%B1):
  automated collection was not enabled.
- [eBay Browse](https://developer.ebay.com/api-docs/buy/static/buy-requirements.html):
  production approval and application credentials required.
- [Tradera](https://api.tradera.com/documentation/rest/search) (Sweden) and
  [Trade Me](https://developer.trademe.co.nz/api-reference/search-methods/general-search)
  (New Zealand): official secondhand routes, but neither can be searched here
  anonymously via its documented API. Authorization and terms govern reuse.

The development-only normalization keeps known listing publication separate from
observation and merges only identical canonical listing links. Equal titles and
prices from different sellers remain separate. The development audit does not
change RC2, the main branch, or the published demo.

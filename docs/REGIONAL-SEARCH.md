# Regional search (experimental)

Eight country profiles cover 13 configured marketplace adapters. The original four Turkish sources remain the default for API consumers without a country or explicit sources. Web home proposes a supported country using the device's time zone and browser locale; users can always override it. Unsupported or unrecognized geographic hints require a manual country selection on the home page. Legacy API calls without a country retain their Turkish default. No GPS, IP geolocation, or external location service is used. No location coordinates are sent to the provider. The country and search query are sent to the configured search provider.

- TR: Sahibinden, Dolap, Letgo, Gardrops
- DE: Kleinanzeigen
- FR: Leboncoin
- ES: Wallapop
- IT: Subito
- NL: Marktplaats
- GB: eBay UK, Gumtree
- US: eBay US, Mercari US

`POST /v1/search` and MCP `search_products` accept an optional `country` (one of the codes above). Explicit sources must belong to one region. The web interface selects the relevant source set, and users can switch country manually. Source-specific domain allowlists and URL shape checks remain active. Firecrawl searches are country-targeted and cost-limited by the existing engine. There is no unrestricted automatic discovery or scraping of arbitrary sites. Respect provider and marketplace terms; live availability and permission to retrieve data must be independently verified.

Foreign prices are conservatively extracted from explicit currency markers, and are kept in `originalPrice: {amount, currency}`; `priceTL` is null for foreign listings. Web sorting and range filtering use the selected country's currency. The web UI can optionally show an approximate value using dated, public Frankfurter reference rates; sorting and filters still use the original price. Missing or stale reference rates leave the original price untouched. Shipping, customs, automatic translation and foreign city filtering are not implemented. Limited German, French, Spanish, Italian and Dutch defect phrases can flag some explicitly disclosed faults and do not verify condition. TRY-based market valuation, price tracking, and deal scoring are not suitable for foreign listings. Turkish and English defect detection is not proof of a defect-free item, especially for other languages. Search only covers indexed results returned by the provider and not every listing on each marketplace.

## Verification

38 new offline tests cover country selection, adapter registration, explicit currency parsing, domain rejection, listing URL patterns, and fixture-based regional routing. The full offline Node suite returned 489/489, Python SDK tests 5/5. This does not verify live integrations, current URL structures, the Firecrawl SDK contract, the full web build or Docker runtime. Those are release gates. The experimental checkpoint is not a stable release.

See [marketplace access and credential setup](MARKETPLACE-ACCESS.md) before live operation.

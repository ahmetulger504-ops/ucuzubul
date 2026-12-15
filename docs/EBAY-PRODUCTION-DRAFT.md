# UcuzuBul — eBay Browse üretim erişimi taslağı

**Durum:** Düzenlenebilir iç taslak. Başvuru yapılmadı; erişim, ortaklık ve uyum onayı alınmadı. Gizli anahtar eklemeyin. Köşeli parantezli alanlar proje sahibi tarafından doğrulanmalıdır.

## 1. Application summary (editable English text)

- Application: UcuzuBul
- Legal operator / applicant: [legal name, country, contact email]
- Application URL and privacy notice: [public HTTPS URLs; verify before dispatch]
- Requested use: Read-only discovery of products offered on eBay. The user initiates a search, selects a supported eBay marketplace and can follow the returned eBay link to view the current offer on eBay.
- Initial scope: [one eligible Browse marketplace; confirm its listing/affiliate requirements]. Planned API method: Browse item summary search. No checkout, bidding, order creation, seller workflow, account connection, background browser collection or portal scraping.
- Buyer experience: Display current listing price and currency as reported by eBay, item condition as provided, and a link to eBay. When shipping or tax is absent, show it as unknown and exclude it from an asserted all-in total. Distinguish fixed-price offers from auctions/current bids. Never imply stock, final checkout price, eBay endorsement or guaranteed delivery.
- Usage estimate / controls: [traffic and peak requests per day; provide a measured estimate]. Rate limit by operator and IP, bound pagination, and back off on throttling. Start without a persistent listing database, third-party forwarding of eBay results, or an eBay User Data cache.
- Monetization: [state actual status]. Do not claim an EPN relationship or add affiliate tracking without applicable approval and disclosures.

## 2. Production access gates

1. Check applicant eligibility and current eBay agreement obligations. Confirm the marketplace(s), use case, OAuth scope and whether EPN/business model approval, Growth Check, or extra agreements apply to this specific implementation before production use.
2. Create the developer application and credentials only after the project owner approves registration. Keep sandbox and production credentials separate. The public Browse search route uses OAuth application credentials; it does not require a buyer's personal access token.
3. Verify the portal's Marketplace Account Deletion configuration for production credentials. Request/use the non-persistence exemption only if the actual application qualifies; otherwise configure and test authenticated notification delivery and verified data deletion. An exemption is not assumed.
4. Obtain and record written eBay production access approval. No keys or tokens in source, screenshots, frontend, support logs or example URLs.

## 3. Privacy, retention and security design to verify

| Surface             | Proposed minimum; verify evidence before applying                                                                                                                                                                                                                                                                  |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Outbound query      | User-selected marketplace and search terms only. No buyer account token, contact data, device location, full visitor URL or unrelated browser data. Explain search-term transmission in the privacy notice.                                                                                                        |
| Returned result     | Allowlist title, condition, price/currency, permitted eBay URL, and minimal shipping fields; don't collect seller identity, seller profiles, contact fields or full API payloads. Filter data before logs, persistence, exports or analytics.                                                                      |
| Retention           | Start with no durable eBay data and no seller identifiers. Any cache/gathering policy must be checked under current eBay agreement before enabling it; set explicit TTL and deletion, including replicas, backups and logs. Don't infer approval from third-party terms.                                           |
| Delete / close      | Publish an owner contact and documented incident/deletion process. If notifications required, verify platform registration challenge and signed notifications via official guidance, make deletes idempotent and verify eBay data removal without retaining secrets or unnecessary identifying details in records. |
| Credential handling | Server-side secret store, restricted operator access, separate non-production keys, revocation/rotation runbook, no logging OAuth query/body or token, HTTPS, bounded response sizes, timeouts, allowlisted upstream and eBay links.                                                                               |
| Incident response   | Document detection, containment, credential revocation, data exposure assessment, evidence preservation, notification according to current agreement/law, and recovery verification. Owners: [name/role/contact]. Exercise before production approval.                                                             |

## 4. Evidence checklist (not assertions about completed work)

- [ ] HTTPS app, privacy URL, public contact, screenshots and proof of actual operator.
- [ ] Approved use case, marketplace names, application identity and environment.
- [ ] Upstream calls only to approved eBay scope, no scraping; sandbox credentials stored outside Git.
- [ ] Sandbox tests: one exact product search, new vs used mapping, auction vs fixed price mapping, empty results vs upstream error, data/display restrictions, malformed responses, timeout, 401, 429 and backoff.
- [ ] Pagination, requests-per-user ceiling, transport error handling and load test measured against approved limits.
- [ ] Evidence of minimal response fields and no persistent eBay data or tested deletion lifecycle. Show Portal account-deletion exemption record or notification signature, retries, idempotency and end-to-end deletion in a controlled environment.
- [ ] Public-facing disclosure, privacy notice, link handling, test screenshots, key rotation exercise and incident contact. Keep log samples redacted.
- [ ] Approval in developer portal/official correspondence. Production smoke only after authorization; no buying, bidding, or affiliate-cookie injection.

## 5. Other source options

- **Best Buy Products API:** Official near-real-time U.S. catalog prices with an operator key. Not a keyless or unrestricted open feed. Product data is subject to the Best Buy license, including limited temporary display caching (up to 72 hours), branding/sales context and restrictions on third-party access. It does not solve Turkish marketplace access or prove a genuinely open used-price feed.
- **French ministry fuel feed:** Openly licensed and recently verified government-published fuel prices; not electronics or a resale marketplace.
- **Trendyol / Hepsiburada:** Official integrations serve registered merchants; partner/store-level data access is not authorization to mirror sitewide buyer prices.
- **Extension approach:** An optional extension may use Chrome's temporary activeTab permission only after a user gesture, with disclosed data handling and minimal permissions. Chrome permission is not marketplace authorization. Prefer opening official eBay links and sending user-supplied identifiers to approved adapters. No persistent page scraping, unattended capture, permission broadening, or rewriting affiliate URLs. Any affiliate use needs review under Chrome Web Store rules and marketplace terms.

## Primary references

- eBay: [Buy API requirements](https://developer.ebay.com/api-docs/buy/buy-requirements.html), [start a buying application](https://developer.ebay.com/develop/get-started/get-started-on-a-buying-application), [Browse API](https://developer.ebay.com/api-docs/buy/browse/overview.html), [application-token usage](https://developer.ebay.com/support/faq), [account deletion or exemption](https://www.developer.ebay.com/develop/guides/buy/marketplace-user-account-deletion), [rate limits](https://developer.ebay.com/develop/api/buy/api_call_limits).
- Best Buy: [products API](https://developer.bestbuy.com/apis), [license and operational policy](https://developer.bestbuy.com/legal).
- Türkiye: [Trendyol Partner Program API](https://developers.trendyol.com/v2.0/), [Hepsiburada developer portal](https://developers.hepsiburada.com/en).
- Chrome: [activeTab](https://developer.chrome.com/docs/extensions/develop/concepts/activeTab), [Chrome Web Store troubleshooting and affiliate restrictions](https://developer.chrome.com/docs/webstore/troubleshooting/).

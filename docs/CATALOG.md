# Operator-authorized catalog provider

Use this adapter for data you own or are authorized to process. It does not crawl marketplaces, download remote files, or fall back to fake listings. It is intended for local testing and deployments with an approved data feed. The provider reads the file on request (10 MiB / 20,000 records maximum); the engine can cache search results for five minutes. Data freshness is limited by the operator's feed. Use a separate feed-refresh process if required.

The file is a JSON array of objects. The required fields are `url` (HTTPS detail URL on one of the four configured marketplace domains) and `title` (nonempty string). Optional fields: `description`, `markdown`, `publishedTime` (ISO timestamp), `image` (URL). Put an explicit TRY asking price in title or description; the engine extracts it. No real inventory is supplied with this repository. The test suite creates synthetic examples only in temporary directories.

PowerShell:

```powershell
$env:UCUZUBUL_CATALOG_FILE = 'C:\path\to\authorized-catalog.json'
npm run build:packages
npm run mcp:stdio
```

Unset the variable to use Firecrawl. Keep catalogs containing seller details out of Git. A source is not an official partner merely because its domain is supported. Respect marketplace terms, privacy and access restrictions. Do not enable optional live HEAD probes for sources where automated access is not authorized.

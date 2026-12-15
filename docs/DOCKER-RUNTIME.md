# Docker runtime verification (RC follow-up)

The original RC1 CI checked that the image could be built, not that the services
worked inside the image. The updated CI starts both Compose services and checks
REST authentication, synthetic catalog search and prices, the OpenAPI document,
tracker persistence across an API restart, and MCP authentication/tool execution
with the real MCP client. A successful image build alone is not a runtime pass.

## Local synthetic demo (Windows PowerShell)

Requirements: Docker Desktop running in Linux container mode, Node.js 22+, and
PowerShell in the repository root. Use the demo override explicitly. The sample
catalog has synthetic listings; never share its results as real offers.

```powershell
$env:UCUZUBUL_API_TOKEN = [guid]::NewGuid().ToString('N')
$env:UCUZUBUL_MCP_TOKEN = [guid]::NewGuid().ToString('N')
docker compose -f docker-compose.yml -f docker-compose.demo.yml up --build --wait --wait-timeout 120
node scripts/api-smoke.mjs
docker compose -f docker-compose.yml -f docker-compose.demo.yml restart ucuzubul-api
node scripts/api-smoke.mjs --verify-persistence
Get-Content -Raw scripts/mcp-smoke.mjs | docker compose -f docker-compose.yml -f docker-compose.demo.yml exec -T ucuzubul-mcp node --input-type=module -
docker compose -f docker-compose.yml -f docker-compose.demo.yml down
```

These commands create and remove a dedicated smoke-test watch. Use a separate
Compose project name (`-p ucuzubul-demo`) consistently on every Compose command
if you already have an installation with a real tracker volume. `down` preserves
named volumes; do not add `-v` unless you intend to erase the corresponding
tracker data. CI uses `down -v` only for its disposable test stack. The scripts
assume the default host ports (3001 and 3100), or the corresponding environment
variables when overridden. Use the default ports for the simplest run.

## Remaining live acceptance gate

The demo deliberately disables Firecrawl. Before declaring stable production
readiness, obtain a permitted data source and record at least two real product
families per authorized marketplace. Compare source URLs, variants, availability,
condition, currency and asking price with the actual source; record mismatches,
errors, timestamps, and upstream credit usage. Do not commit API keys or seller
personal information. The existing [release checklist](RELEASE-CHECKLIST.md)
still applies to live data, TLS, network egress, auth and multi-process storage.

No live marketplace result or Docker runtime pass is asserted by this patch.
The checks must run on a Docker-enabled machine or GitHub Actions first.

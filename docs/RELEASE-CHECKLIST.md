# Local release candidate — verification checklist

## Verified in the editing environment

- Core modules transpiled and executed with Node 22 and TypeScript (transpilation is not a full typecheck).
- 13 offline regression cases covering provider budgets, failed calls, cache coalescing, partial status, pricing, URL restrictions, concurrency, corruption and the local catalog.
- Python SDK unit tests (see delivered Turkish report for actual result).

## Must be verified with installed project dependencies

Run from the **original Git clone**, after taking a backup and applying the update:

```powershell
git status
git remote -v
git log --oneline -5
npm install --legacy-peer-deps
npm run build:packages
npm run typecheck
npm test
npm run test:offline
npm run lint
npm run build
npm run benchmark
python -m unittest discover -s packages/sdk-py/tests -v
```

Check any lint findings; do not waive rules to force a passing CI. If needed, format the changed source files with the installed Prettier. The full dependency install, Vitest MCP/REST integration suite, lint, Docker, and web build could not be run in the editing environment. A static inspection is not certification.

## Live acceptance criteria

1. Obtain an authorized data source and configure the environment locally; never commit credentials or sensitive catalogs.
2. Test at least two real product families on each authorized marketplace. Manually compare URLs, variant, condition, currency and asking price with the source. Record failure and coverage as well as successes. Verify stale/sold/blocked responses are not misrepresented. Do not claim support for a platform that cannot be accessed reliably.
3. Connect an MCP client over stdio and exercise `tools/list`, `search_products`, `compare_prices`, `analyze_listing` and `track_price`. Test both success and upstream errors. Test HTTP separately with invalid origin, wrong token, expired sessions, malformed JSON, and concurrency. Check actual provider costs against telemetry.
4. Check the preserved web UI and both SDKs against the same data. Review all new commits with `git diff`, verify the original ancestry, and run CI before any merge. No Git history was present in the supplied ZIP; the update cannot verify it.
5. Before any public deployment implement TLS/OAuth as needed for target clients, authorization/tenant separation, DNS and egress controls, abuse and cost limits, and a transactional multi-process datastore. Perform dependency and license review. Firecrawl availability, provider terms, marketplace results and accuracy are not certified by the offline tests.

The project is a local-development release candidate, not a production-ready shopping service. No API keys, paid calls, uploads, Git pushes or real user metrics are included or claimed.

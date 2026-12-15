# Expanded regression and integration audit

Scope: RC2 candidate from `ucuzubul-rc2-candidate.zip`. All added data is synthetic, not real listings. No external services were called by the regression suites. This is a local quality checkpoint, not release certification.

## Executed results

| Group                                          |   Added cases | Passed |
| ---------------------------------------------- | ------------: | -----: |
| Defect detection (TR/EN)                       |           110 |    110 |
| TRY price extraction                           |           107 |    107 |
| Exact product comparability                    |           105 |    105 |
| Security and input handling                    |            59 |     59 |
| TypeScript client HTTP contract (mocked fetch) |            30 |     30 |
| Existing Node regression and SDK tests         | 40 (existing) |     40 |
| Existing Python SDK unittest suite             |  5 (existing) |      5 |

Total new executed cases: 411. Total executed cases including existing regression and Python SDK suites: 456. Failed: 0 at the final local run. The initial 300-case corpus found 16 failures; the subsequent expanded edge/security run found 8 more failures. These were fixed without changing the fixture expectations. Multiple failures can share a root cause. SDK mocked-fetch tests verify the client, not a running REST service.

## Changes verified by regressions

- Turkish and English functional defect vocabulary expanded (charging, intermittent shutdown, broken buttons, stick drift, etc.).
- Coordinated negative defect statements and protective-product wording handled; contrastive clauses no longer mask affirmative defects in the tested examples.
- Foreign currency labels and inconsistent integer grouping separators excluded from TRY extraction.
- Explicitly bundled accessories no longer automatically exclude a primary product; Xbox Series X/S mismatch is flagged.
- Empty explicit URL allowlists fail closed; structured JSON credential values are redacted.
- Existing offline test command now runs the expanded suites on every CI run.

## Integration gate: not executed here

`tests/api-mcp.expanded.test.ts` adds 25 actual REST handler cases and 25 actual MCP tool calls over the SDK in-memory transport. Its TypeScript transpilation produced no syntax diagnostics. Core fixture results were checked separately. The service integration cases themselves are **not run or certified**: this environment has no installed Vitest/Zod/MCP SDK dependencies and npm registry DNS lookup fails (`EAI_AGAIN`). Docker is also not installed. No third-party marketplace credentials or live marketplace inventory were supplied.

On a machine with dependencies available:

```sh
npm install --legacy-peer-deps --no-audit --no-fund
npm run test:offline
npm test -- tests/api-mcp.expanded.test.ts
npm test
npm run build:packages
npm run typecheck
npm run build
python -m unittest discover -s packages/sdk-py/tests -v
```

Run the existing GitHub Actions Docker smoke tests separately. Do not promote to stable until the full CI, Docker runtime, and authorized live marketplace validation are complete. The 456 passing local tests are not a live-accuracy estimate, comprehensive security audit or guarantee of all possible Turkish/English text interpretation.

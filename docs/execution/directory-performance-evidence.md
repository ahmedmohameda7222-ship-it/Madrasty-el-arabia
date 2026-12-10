# Isolated contact directory performance evidence

Environment: PGlite PostgreSQL engine in disposable Vercel Sandbox, 21 synthetic families, 2 school years, 42+ classes, 21+ primary teachers, active and revoked child links. Queries executed with app_runtime and real validated actor context. Five execution-time samples per case; not production P95.

| Actor | Read | Original median ms | Candidate median ms | Change |
|---|---|---:|---:|---:|
| admin | detail | 131.9 | 40.0 | -69.7% |
| admin | search | 126.9 | 60.3 | -52.5% |
| guardian-ar | detail | 182.1 | 45.3 | -75.2% |
| guardian-ar | search | 173.8 | 120.8 | -30.5% |
| teacher | detail | 208.0 | 37.9 | -81.8% |
| teacher | search | 163.0 | 77.7 | -52.3% |

EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) root plans:

- admin detail original: Function Scan, actual rows 1, shared hits 6549, shared reads 0, execution 131.949ms.
- admin detail candidate: Function Scan, actual rows 1, shared hits 1559, shared reads 0, execution 29.117ms.
- admin search original: Limit, actual rows 11, shared hits 6549, shared reads 0, execution 127.205ms.
- admin search candidate: Limit, actual rows 11, shared hits 2243, shared reads 0, execution 60.274ms.
- guardian-ar detail original: Function Scan, actual rows 1, shared hits 17121, shared reads 0, execution 187.198ms.
- guardian-ar detail candidate: Function Scan, actual rows 1, shared hits 6006, shared reads 0, execution 45.259ms.
- guardian-ar search original: Limit, actual rows 3, shared hits 17121, shared reads 0, execution 172.525ms.
- guardian-ar search candidate: Limit, actual rows 3, shared hits 13764, shared reads 0, execution 118.979ms.
- teacher detail original: Function Scan, actual rows 1, shared hits 15332, shared reads 0, execution 211.052ms.
- teacher detail candidate: Function Scan, actual rows 1, shared hits 1915, shared reads 0, execution 38.411ms.
- teacher search original: Limit, actual rows 11, shared hits 15332, shared reads 0, execution 162.979ms.
- teacher search candidate: Limit, actual rows 11, shared hits 2466, shared reads 0, execution 78.034ms.

All 3 actors returned identical ordered projections for detail, search, unfiltered, Arabic/German substring search, office descriptors and nonexistent IDs. No additional index justified by this function-scan optimization; inner plan and larger concurrency evidence still required.

To reproduce: install PGlite outside the lockfile, set an empty disposable ISOLATED_PGLITE_PATH, replay with ISOLATED_PGLITE_THROUGH=20261210000100, run directory-profile.mjs then directory-candidate.mjs against the same DB. The two scripts write full plans and synthetic rows to /tmp/directory-baseline.json and /tmp/directory-candidate.json. Never use a linked database.

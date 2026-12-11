# CI five-minute test sharding — execution checkpoint

Base: 7fe35269bdb7ed3ad16b2b140acf84ba4ddbd1ba (PR #44 merged). Owner constraint: every test job should complete within five minutes; parallelism is preferred to dropping coverage.

## Historical evidence (2026-12-10/11 UTC)
- Performance run 48619537626: production baseline 1972s, candidate 1846s; compiled measurement steps 1798s/1714s.
- Performance run 48645587998: candidate 1945s, baseline 1744s.
- Performance run 48303243357: browser integration Chromium 1054s; WebKit 887s.
- Native run 48691228057: authenticated 320dp 757s; 390dp 635s; populated 329s.
- Performance run 48696091054: integration 506s/364s, domain 457s, admin WebKit 373s and Chromium 306s.

## Phase 1 — production comparison
- [x] Introduce 64 logical strict-production slices per revision; exclude two candidate-only invariants from baseline (126 jobs).
- [x] Five-minute job limit for strict slices; independent five-sample batches, aggregate original 20-sample budgets; exact baseline/candidate/harness identity and all evidence required.
- [ ] Verify actual cold-run job durations, fixture isolation, artifact paths and all GitHub checks; do not merge on timeout or incomplete observations.
- [ ] Legacy comparison mode, all other workflows and Android instrumentation remain to be split.

Decision: split by browser, network, persona, sample batch and journey; do not reduce P95 observation counts or accept retries. Warm batches restart fresh browser contexts (measurement methodology differs in warm-up distribution; compare both revisions with the identical harness). Cold observations remain isolated. Dedicated runners repeat setup; a five-minute timeout is a guard, not evidence that the suite can finish within the budget. Main is not modified until verification.

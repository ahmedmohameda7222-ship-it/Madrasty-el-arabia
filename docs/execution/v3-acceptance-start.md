# PR 51 Lean Acceptance Closure — START HERE

> **For agentic workers:** Use @Superpowers (executing-plans, systematic-debugging, test-driven-development, verification-before-completion). This is the single active PR 51 scheduling and handoff plan; prior execution-wave schedules are historical. The owner authorized cleanup and a closure-first execution reset, not a design or acceptance change.

**Goal:** Close every applicable frozen V3 acceptance requirement with the smallest maintainable product/test changes and honest verified evidence, then reach squash-merge readiness (do not merge or deploy).

**Architecture:** Reuse the existing Web/Compose owners, fixtures, isolated stacks, CI selection and evidence infrastructure. Consolidate redundant test code and diagnostic workflows without losing distinct coverage. One case-completion queue, one compact checkpoint, no parallel competing plans.

**Stack:** pnpm/TypeScript/Playwright, Kotlin/Compose/Gradle, existing synthetic provider and GitHub Actions.

**Normative spec:** [freeze](../design/native-ui-freeze-v3.md), [acceptance case assertions](../design/native-ui-acceptance-v3.md), [registry](../design/native-ui-acceptance-registry-v3.json), [screen catalog](../design/native-ui-screen-catalog-v3.json), [consumer bindings/task registry](../superpowers/plans/native-ui-v3-task-registry.json). Read exact relevant entries, not all files at once. Follow the original design/authorization rules; this plan supersedes scheduling and duplicative reporting only.

## 0. Start in under one bounded context

- [ ] Inspect `git status --short --branch`, actual PR 51 HEAD/checks and this file. Continue `qa/native-ui-v3-acceptance-closure` only. If a local checkout is unavailable, use GitHub connector bounded reads; do not pretend local commands ran.
- [ ] Run `node qa/ci/branch-observed-map.mjs` and `node qa/ci/branch-observed-inventory.mjs` in the checkout (or parse their input JSON precisely). Use summaries, not `--rows` on startup. Live source of case status: `docs/execution/v3-observed-case-map.json`. Inventory details: `docs/execution/v3-observed-inventory.json`.
- [ ] Check only outstanding run IDs and relevant failed steps from the checkpoint below. Do not rerun known green siblings or re-download old archives without a specific provenance gap.
- [ ] Read only the chosen case, its actual owners and missing variants; use the [partial routing table](v3-partial-batch-ownership.md) as lookup, never as the live queue. Historical ledger is an index, not a required startup read.

## Global constraints (unchanged)

- Frozen 130 cases, 276 bindings, 250 scenes, 181 regions, 16 visual targets, 6 gates and 7 Final obligations remain. All applicable variants/owners, required CI, independent visual approval and device evidence remain required. WebKit is not a physical iPhone; emulator is not physical Android.
- Preserve 56 protected paths and all 8 frozen files. AX-001 permits only the explicitly approved Android MainActivity uiMode attribute change. No backend/business/auth/authorization/API/DB/migration changes or unrelated refactors. Preserve German/Arabic, RTL/LTR, theme, native platform behavior, draft/state, data isolation, idempotency, real authoritative outcomes and accessible alternatives.
- Existing fallback only when frozen G1–G6 permits it; verify the fallback separately. No fake PASS, self-approved golden, weakened assertion/threshold, removed unique required test, skipped lane or historical proof represented as exact-tip Final.
- Owner deferral: do not replay isolated A390 DE200 Basic Payment unless owner lifts that direction; retain its existing assertion and Final selection. T05-01 remains partial. Two physical cases remain blocked until actual proof/explicit permitted owner adjudication. No merge/deploy or main edits.
- Do not use any real student, guardian, payment or credential data in QA. No production mutations.

## 1. Cleanup and consolidation (not a new QA framework)

Pre-cleanup checkpoint: `590fe11e2859e90b8e4d45eeec9056c5a3ae597a`, archive branch `archive/pr51-before-lean-closure-2026-12-13`. Full recursive tree (not truncated): 1,645 tracked files, 624 QA/test files (5,405,408 bytes), 185 Web specs; 244 of 321 PR changed files are QA/test. No byte-identical QA blobs over 30 bytes or tracked build/report output folders were found. PR additions 41,434 and deletions 757 are diff statistics, not test counts. Biggest context sinks: AuthenticatedJourneyTest.kt 437,603 bytes, run-authenticated.mjs 209,750 bytes, selection/test/lock files, and the historical ledger. These are size indicators, not permission to delete coverage.

- [ ] Before deleting/merging a QA file, enumerate its exact test identities, owners, assertions, fixtures, platform/locale/width variants, current selection locks, workflow/Final consumers and artifact readers. Use `git ls-files`, `git grep -n`, `git diff --stat`, `git diff --numstat` and targeted reads; check dynamic references/globs as well as imports.
- [ ] Classify each candidate KEEP (unique coverage/security/Final), CONSOLIDATE (equivalent repeated setup/assertions), ARCHIVE (obsolete diagnostics/historical notes with no active consumer), or BLOCKED (equivalence unknown). Archive via pinned Git history, not duplicate in-tree copies. Record old -> canonical test mapping and missing assertions. No delete solely because a test is large, passing, old, or partial.
- [ ] First consolidate repeated signed-Web context/cookie/read-only guards and fixture setup into existing `qa/support/` helpers where semantics match. In Native, share common test-only helpers instead of copying new journeys; split the huge authenticated class by owner only if exact instrumentation identities and runner contracts remain valid. Reuse `qa/native/` host gates; do not add another parallel runner. In `qa/ci/`, reuse existing evidence helpers and declarative source descriptors; do not weaken the trusted artifact chain. Prefer deleting dead diagnostic branches with zero dependencies over mechanical file splitting.
- [ ] Verify list/discovery and canonical coverage before/after. Preserve mandatory tests, exact execution, result fingerprint, unique profile evidence and all original required CI. Run `node --test qa/ci/*.test.mjs`, existing affected unit/contract checks and actual affected runtime regression. If a refactor cannot be verified or changes behavior, retain the original or revert only that cleanup. Record LOC/files before/after by QA vs runtime, test identity diff, exact run/commit. No arbitrary LOC/test-count target.
- [ ] Timebox cleanup to concrete duplicate/dead-code candidates. Do not spend a whole acceptance cycle reorganizing valid code. Once no safe high-value cleanup is demonstrated, move immediately to closure. Continue verified cleanup within affected batches when it reduces future work.

## 2. Reconcile and prioritize closure

- [ ] Build a compact working queue from the case map and the frozen case/consumer/scene entries. For each partial or unreconciled case classify remaining predicates: proven unchanged / missing evidence / actual product RED / harness RED / external. Use archived source anchors and verified unchanged source before adding tests. A passing test may cover several predicates/cases; record each mapping once. Check provenance and applicable owners; do not infer coverage.
- [ ] Rank by the fewest genuinely missing independent predicates, then shared owner and impact. Include the 49 unreconciled cases in reconciliation before writing more tests: many may already have reusable evidence. No blanket restart or global rereview. Choose a small closable batch; keep at most 2 active independent cohorts, not 10 unrelated partials.
- [ ] Close each selected case end-to-end: existing evidence -> exact missing predicate -> smallest existing test extension if needed -> real RED before product correction -> minimal source fix -> affected GREEN/preservation -> verify evidence -> update case map only when every applicable assertion is reconciled. Use source-backed N/A only for genuinely inapplicable conditions and verified permitted fallback. If blocked, record exact remaining predicates and move to the next closable case; never keep starting near-identical probes without a root-cause decision.
- [ ] Report closed cases and remaining predicate gaps first, not screenshots or commits. Separate branch reconciliation from Final proof. No arbitrary promotion to make progress look better.

## 3. Execution cadence and efficient CI

- [ ] Reuse existing selectors and exact test methods. Prefer one parameterized test with multiple independent assertions/owners over one new spec, workflow marker and importer per small predicate; keep independent fail-closed behavior and exact selection. Batch compatible tests on the same server/emulator/build and avoid redundant fixtures/setup, without mixing identity or violating isolation.
- [ ] Check workflow trigger/path routing **before push**. Web uses exact full commit message marker (single line); Android trims first line. Validate selection locks/counts using existing policy tests. Do not introduce a new workflow for every fix. If a required marker is needed, use it exactly; no accidental full matrices.
- [ ] When CI is running, work on independent evidence reconciliation or another ready cohort; poll during the live session where practical, inspect exact failures, distinguish harness vs product, repair once at root cause. If an exact job is still pending, do not claim passed. Never promise background work. Stop only for actual tool/session limits, required owner decision/external blocker or verified merge readiness.
- [ ] One meaningful atomic commit per coherent tested change, not commits just for status updates. Update this checkpoint in place after a batch, and append short per-case evidence entries to the existing continuation ledger only for a material new result. Keep run/artifact IDs, candidate, scope, assertion and outstanding gaps; avoid transcripts, repeated screenshots, giant copied logs, duplicate plans and repeated history. Archive older ledger bodies at immutable SHAs with anchor links as needed. Limit default chat context: read a source window or exact function, summarize logs with source coordinates, inspect only necessary artifact frames.

## 4. Final qualification

- [ ] When branch cases and all applicable inventory obligations are reconciled, ensure existing Final producers and importers cover them; consolidate via existing trusted machinery rather than creating duplicate validators. Execute required CI/Final on one exact candidate with existing `V3_FULL_ACCEPTANCE` path or authorized dispatch. Keep `node qa/ci/final-audit.mjs require` fail-closed. Core green alone is not acceptance.
- [ ] Verify independent visual targets, G1–G6, physical evidence/owner adjudication, business/security/performance/migration/regression obligations, exact-tip proof and required branch checks. Confirm no uncommitted changes, no unauthorized modifications and no missing cases; request owner review before squash merge. No automatic merge or deployment.

## Review focus

- Lost unique assertion in QA consolidation: compare old/canonical test identities, variants and gates; run affected suites before removing it.
- Reused artifact from changed source or wrong candidate: verify dependency/provenance and current Final proof.
- Same case spans multiple owners: close only when all applicable predicates and scene bindings reconciled.
- Optional visual effect versus verified fallback: retain explicit gate decision, no fake motion claim.
- Wrong CI trigger or test matcher: inspect exact selected method/profile and root cause before rerun; don't silently change expected output.

## Current checkpoint (replace this section after each completed batch)

- Starting snapshot `590fe11e2859e90b8e4d45eeec9056c5a3ae597a`: 33 branch closed + 1 G1 fallback, 45 partial, 49 unreconciled, 2 hardware. Read live case map rather than assuming these numbers remain current.
- Core [49083222233](https://github.com/ahmedmohameda7222-ship-it/Madrasty-el-arabia/actions/runs/49083222233) passed at snapshot SHA. Historical green browse/composer artifacts indexed in continuation; not exact-tip Final proof.
- **T03-07 proven Staff RED, first closure candidate:** [49083222217](https://github.com/ahmedmohameda7222-ship-it/Madrasty-el-arabia/actions/runs/49083222217), Android 150982838951/artifact 16662858271, iOS 150982838991/16662879951, desktop 150982839021/16663266932. All three profiles ran actual signed test and failed 360 detail/24 gap assertions. Outer851/available787: list495.56, detail273.44, gap18. Outer1200/available1136: gap18. Actual source `apps/web/src/features/school/StaffWorkspace.module.css` uses outer breakpoint and 270 min detail. Fix only existing Staff layout, e.g. actual container-fit with min320/min360/gap24, single-column below 704, retaining selected edit and existing narrow form behavior. Reuse exact `qa/web/ui-adaptive-staff-workspace.spec.ts`, exact marker `V3_WEB_ADAPTIVE_STAFF`; verify all three, reconcile prior Thread/Directory/Invoice evidence and all applicable owners before closure. No separate new test framework.
- **T09-07 proven Native RED:** [49082863920](https://github.com/ahmedmohameda7222-ship-it/Madrasty-el-arabia/actions/runs/49082863920), A320 150982274742/artifact 16663411367, A390 150982274704/16663177246, tested `2c5e70a7244bc29e2f862fae482606f96f21a266`. Both reached final measured anchor assertion at AuthenticatedJourneyTest.kt:459 after retry. Pull/recovery path now runs; inspect existing diagnostic JSON/frames, actual `ThreadInbox.kt` and AsyncSurface layout. Preserve warning/authority/actual retained anchor. Do not relax geometry or duplicate probe. Exact marker `V3_ANDROID_INBOX_RETAINED_REFRESH`. German top-anchor only, other applicable variants and owners still require reconciliation.
- **T11-07:** compact/wide geometry passed previously; remaining motion gate/fallback, reply/preview and other applicable consumers. Reuse proven evidence, no repeated geometry runs unless affected.
- Accidental broad Web run 49082954989 returned successful first-page jobs but not a verified entire matrix; not acceptance credit. Do not repeat.
- Next: complete cleanup verification, then choose highest-confidence closure batch (start with Staff/Inbox known REDs plus reconciliation of near-closed cases). No further spec changes, no merge.

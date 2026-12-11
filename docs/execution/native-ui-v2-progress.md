# Native UI V3 — Progress and session handoff

**Design approval:** owner instructed “Tmam start” following the V3 approval/plan prompt on 2026-12-11; V3 approved collectively for plan publication. **Execution approval: PENDING.** No product code, real application tests, compatibility probes, device review, merge or deployment authorized/executed in this planning phase. The frozen documents retain their original status language as historical provenance; this ledger records later owner decision without modifying their original bytes.

- Baseline main: `1821d9f47fffa7729badf8465ed875225d442163`, tree `9c6ee27f034665ed63cc33caff52e901681097c7`.
- Feature branch: `feat/native-ui-v3-2026-12-11`. Frozen-design commit: `20fb2f01394b726a79b81417cde1e5593c90570d` (8 exact V3 files, byte-identical verified Git blobs).
- Plan: `docs/superpowers/plans/2026-12-11-native-ui-v2.md`; task registry and consumer bindings next to it. Scope: D01–D22, B00–B10, 48 task cards, 130 scenario owners, 276 consumer/copy row bindings, 56 protected rows, 175 numbered trace records + 12 additional areas, 250 static scene seeds, 181 consumer-region seeds, 16 VR targets, 6 compatibility gates.
- Branch protection: classic read returned 403; rulesets returned empty list, not proof of no required checks. Merge policy UNKNOWN, must verify at B00/final.
- Existing authenticated native runner hardcodes legacy AuthenticatedJourneyTest. B00-04 must bind V3 class/method selector safely and test it; new CI workflow is a planning requirement, not currently executed.
- Original missing Placement JSON not recovered; reconstructed file lookup from verified Markdown included in V3 screen catalog.

## Batch state

| Batch | State | Next gate |
|---|---|---|
| B00 | IN_PROGRESS — execution approved; see append-only checkpoints | Baseline, real fixture/scene/consumer bindings, G1–G6, safe QA/CI harness |
| B01 | NOT_STARTED | Rendered design tokens/typography/icon states |
| B02 | NOT_STARTED | Shell/navigation/guard and inset integration |
| B03 | NOT_STARTED | Controls/grouped rows/hit targets |
| B04 | NOT_STARTED | Forms/overlays/busy and preservation rechecks |
| B05 | NOT_STARTED | Motion/gesture and fallback evidence |
| B06 | NOT_STARTED | Actual loading/feedback/offline branches |
| B07 | NOT_STARTED | Calendar/dense/finance/academic consumers and rechecks |
| B08 | NOT_STARTED | Chat/media consumers and rechecks |
| B09 | NOT_STARTED | Every remaining consumer, scene, visual and physical/performance evidence |
| B10 | NOT_STARTED | Single-candidate full applicable tests and mandatory checks |

**Counters:** application tests run 0; compatibility gates run 0/6; actual scene captures 0; visual targets independently accepted 0/16; product tasks accepted 0. Planning file/hash/structure validation is not application test evidence.

## Next exact step

Obtain owner approval of complete implementation plan, not just design. Re-read actual `main`, active branch, PR/CI and uncommitted changes if accessible. Execute B00-01 from the plan only after approval. Keep old product roadmap and open unrelated PRs intact. Do not begin Product Code until affected B00 bindings, tests and compatibility supported/fallback path verified.

## Append-only checkpoint template

```
UTC timestamp:
Owner execution approval reference:
Task / Batch / status:
Branch / tested SHA / clean or unrelated changes:
Actual permitted file IDs / exact paths and regions:
Fixture / scene / platform instances:
RED or BASELINE_PASS evidence (command, observed result, run ID):
GREEN / cumulative regression / build evidence:
Visual/motion/physical review, reviewer, exact artifact digest:
Trace record and consumer instance closure:
Cross-phase pending IDs / blockers:
Commit / CI exact run IDs and statuses:
Next ready task / exact resume action:
```

Never overwrite earlier evidence or claim completion from source inspection alone. Update this ledger and task-instance evidence after each verified slice; use actual commits and output, not expected future results. Plan publication and approval are distinct from implementation, acceptance and release.

## Execution checkpoint — B00-01 preflight / B00-04 verifier slice · 2026-12-11

Owner execution approval: explicit V3 implementation authorization in the preceding conversation, reaffirmed in the continuation request. Supersedes historical "PENDING" text above. No merge or deployment authorization.

- Inspected PR #49 (open draft), main `1821d9f47fffa7729badf8465ed875225d442163`, feature parent `647d79d5431e1208d794f51da674afb94a11101f`. Previous preflight: eight frozen source blob hashes matched; 332/332 source paths exist in the baseline tree; task registry contains 48 tasks, 130 scenarios, 175 numbered trace entries, 12 additional areas, 56 protected file IDs with zero task write-scope violations. Other open PRs remain intact. Local full checkout/uncommitted state unavailable: `git ls-remote` failed with "Could not resolve host: github.com". A minimal isolated scratch directory is used only for byte-verified pure QA modules.
- Baseline CI: run 48888605925 failed (jobs 150348933472 palette test selector null, 150348933992 API count 286 vs 291, 150348934170 promoted teacher undefined elevated; policy job cancelled); runs 48888605910, 48888605884, 48888605886 skipped. Branch protection HTTP 403; rulesets returned empty, not proof of no required policy. Existing test defects remain open; no protected code or legacy checks changed.
- B00-04 first independently executable slice: `qa/native/native-shards.mjs` (parent blob `cb190cc67915243586bd652ae6d823c114186d5e`, verified locally with git hash-object), new `qa/native/native-ui-v3-runner.test.mjs`. Exact class and method verification now supports the V3 class, rejects arbitrary classes, mismatched methods, extra testcase records, failed/skipped results, preserves default legacy selection/stream acceptance. New file and changed module verified as Git blobs `c576378d7e2740006e3a09b01d33b19865f1d146`, `3ace6884808e797b9917ab4c6804e0bd43b68147`.
- Actual RED: Node v22.16.0, `node --test qa/native/native-ui-v3-runner.test.mjs` on byte-verified original module, exit 1, 5 tests / 2 pass / 3 fail; exact V3 XML returned empty names, raw V3 stream rejected unknown journey, wrong-class XML incorrectly accepted. GREEN: same command after narrow verifier edit, exit 0, 5/5 pass, 0 failures/skips; repeated green 5/5. These are synthetic runner-protocol unit tests, not UI acceptance, not a registered fixture or physical/emulator evidence. Related legacy dynamic behavior included in the unit test; full existing readiness suite/Node 24 remains unrun. No application changes.
- State: B00-01 IN_PROGRESS (baseline captures and runnable environment unverified); B00-04 IN_PROGRESS (pure verifier component slice verified; allowlist and real authenticated runner selection not yet wired); B00-02/03 NOT_STARTED; 0/48 tasks accepted, 0/130 UI scenarios, 0/6 G gates, 0/16 visual targets independently accepted. Current checkpoint commit is the commit containing this appended entry, not an accepted batch. All required consumer integration pending.
- Exact next action: add failing focused tests for validated V3 allowlist selection (reject simultaneous legacy/V3, unknown ID, wrong class/count/method, unbound variant); implement only after observing RED; preserve original legacy API/defaults; then wire real runner selection and validated branch-only CI bootstrap. No fake fixture/method binding. B00-02 real source/scene census and B00-03 isolated probes/captures still required before affected product edits. If workflow write access unavailable, record actual error and retain remaining independent work. Do not waive device or independent visual gate.

## B00-04 selection slice — 2026-12-11

- Parent `55595de47c656d72ea637f00e3539b4656688252`. Local Node v22.16.0 RED on previous verified module: 8 tests, 5 pass/3 fail, exit 1. Old selector returned all legacy journeys for a V3 key and ignored conflicts/invalid entries. GREEN: 8/8 pass, zero failures/skips, exit 0. Exact tested blobs: `0b091f58b881ee6a3325e9e959b3d59e3113416b` (native-shards.mjs), `15f74d3b19c2687d5c372387d3a27d778d6b1fda` (native-ui-v3-runner.test.mjs). No actual app or Android device execution.
- New selection file initially empty; fixture-only selector tests exercise the known registered case contract without claiming a real method exists. Live allowlist must not populate until actual source, variant, fixture, method and artifact minima are bound. Validates case ID, V3 class, single method count, method prefix, native journey destination, screenshot minimum and exclusive legacy/V3 choice. Legacy default unchanged.
- Existing PR workflow for parent: 48892563810 queued at last inspection; 48892563829, 48892563827, 48892563916 completed/skipped. Not a green mandatory check.
- New branch-only bootstrap workflow, request and empty allowlist are QA infrastructure only. Bootstrap explicitly rejects non-B00 requests and runs only protocol unit tests. It uses phase request shape with empty case_ids because B00 has zero UI cases, and sentinel fixture_manifest_revision B00-harness-only because no application fixture is used. This is a staged bootstrap, not phase acceptance; subsequent real fixture/runner workflow must add validated selection, discovery, runtime jobs and evidence gate. No existing workflow changed. No product files changed.
- Next: verify remote workflow execution, then wire selected V3 class/method and artifact minimum into actual authenticated runner; preserve both legacy verification call paths, loopback and private fixture safeguards. Complete B00-02 scene/fixture binding, B00-03 probes and B00-01 baseline captures. Do not start product changes or claim any accepted UI task. Mandatory checks/device/independent reviews remain open.

## B00-04 actual entry-point RED checkpoint — 2026-12-11

- Remote protocol bootstrap run 48892938722, job 150363944983, exact SHA `18ab613d490b5137e08492f97844bb37c219f1c6`, Node 24.22.3: success; read logs: 8 tests, 8 passed, 0 failed/skipped. Artifact 16578192032, sha256 972ac0f01c9512686ed42c8ec17a1a8dc80be402f8752c636a3d50939479e21e. This is pure QA infrastructure evidence only. PR performance run 48892945967 queued; other PR checks skipped. Prior performance run 48892563810 cancelled by new push.
- Local next helper RED 10 tests / 8 pass / 2 fail, exit 1; missing shared runner configuration and mode exclusivity. GREEN 10/10 pass, 0 failed/skipped, exit 0. Verified helper blob cfd2adea14597c2d5807af873d3383a471ba9680 and 10-test blob c3f9e9fe8e60ebbfda4f30fea43a6805b290a4f2.
- This checkpoint adds an 11th test BEFORE editing actual run-authenticated.mjs. It invokes the real entry point with an isolated scratch directory and intentionally empty PATH; no external provider commands can run. Expected RED: legacy script does not reject unknown V3 selection before setup. CI request B00-harness-bootstrap-02. Next: read actual CI failure and verify intended assertion, then wire validated helper before fixture setup and throughout actual class/method/XML/stream/artifact selection while preserving legacy and private-fixture safeguards. No UI/phase acceptance.

## B00-04 actual entry-point GREEN candidate — 2026-12-11

- Actual RED verified on `2284fa35346fb3864c9501ec094addf295c351c7`: GitHub run 48893362211, job 150365435838, Node 24.22.3, 11 tests / 10 pass / 1 fail / 0 skipped. The new actual entry-point test observed `spawnSync openssl ENOENT` instead of `Unbound V3 case variant`, proving the legacy runner attempted certificate setup before validating the V3 selection. Empty PATH deliberately prevented external commands; this is a runner negative-control test, not a fixture failure misclassified as product RED.
- Exact bounded change: `qa/native/run-authenticated.mjs` validates the V3 key against allowlist and frozen registry after existing host checks but before root/certificate creation. One validated configuration controls class, selector, exact XML/stream and screenshot minimum, rejects incompatible legacy modes, requires the existing disposable private-file emulator path and does not run unrelated legacy private-media test for a focused V3 case. Legacy verification calls, real isolated provider, TLS, APK/fixture integrity, broadcast worker, cleanup and old journey defaults preserved. Live allowlist remains empty. No product file touched.
- Request B00-harness-bootstrap-03 triggers the exact same 11-test suite on this candidate. GREEN pending actual logs; do not mark accepted until verified. Remaining B00-04: parallel-auth wrapper currently requires QA_NATIVE_JOURNEY; V3 must be explicitly supported without weakening host safeguards; full runtime workflow/discovery, actual native method and fixture binding and evidence gate pending. B00-01/02/03 and all product tasks remain open.

## B00-04 verified entry-point GREEN; parallel wrapper RED candidate

- Rechecked actual PR HEAD `c44a054b4aa4911e68bc31ae36b9ba53ae2e4ce1`, six commits, main `1821d9f47fffa7729badf8465ed875225d442163`, draft. Full local checkout/uncommitted state unavailable. Run 48893572153/job 150366175460: Node 24, 11/11 pass, 0 fail/skipped; exact tested SHA printed in logs. Artifact 16579602287, digest sha256:16c11b0d5dd02de7a740542c951ab706de4f6c9dab8995d2b4d98e98dc4f85ae. Actual entry-point negative-control verified GREEN. Legacy PR run 48893578235 queued at inspection; three legacy workflows skipped.
- Next focused RED checkpoint: add two real shell wrapper tests to qa/native/native-ui-v3-runner.test.mjs. First checks the actual worker forwards a V3-only request to the already verified fail-closed runner, preserving exit status. Second checks mutual exclusivity before creating runner state. No application or provider operation is authorized by the unbound key. The extra QA path qa/native/parallel-auth.sh is necessary because the approved workflow explicitly requires this wrapper and it currently requires the legacy key. Narrow change will preserve host/loopback/fixture safeguards and exact status handling, not relax them. No product files changed.
- CI request B00-harness-bootstrap-04, RED pending actual logs. B00-01/02/03 and real V3 test/fixture/runtime evidence remain open.

## B00-04 parallel wrapper GREEN candidate

- Actual RED on `fcaef8389d83f1781974d31f8425b91e9de61d33`: run 48893972624, job 150367586510, 13 tests / 11 pass / 2 fail / 0 skipped. The V3-only worker failed before forwarding because QA_NATIVE_JOURNEY was required; conflicting inputs reached mkdir rather than failing selection. Both assertions reproduced the intended wrapper defect. No external setup ran.
- Changed qa/native/parallel-auth.sh only in its input selection preamble: keep required host/runner/width checks, accept exactly one nonempty legacy or V3 selector, reject conflicts before launch; V3 key remains subject to real runner allowlist validation. Retained wrapper mode, worker invocation, private state, exit trap and await logic. Request B00-harness-bootstrap-05. Await actual 13-test GREEN, not phase acceptance.
- Next: use existing isolated Chromium/WebKit baseline capture jobs and ordinary native build/visual harness; bind source-backed scene entries and retain actual outputs. No product edits or accepted tasks yet.

## B00-01/02/04 existing baseline runtime checkpoint

- Parallel wrapper GREEN verified on `cf46676377d8768881488750532becce2dcf5672`: run 48894194324/job 150368312407, 13/13 passed, 0 failed/skipped. Artifact 16578998128 sha256:69d807bdc739b77fcb69e511130715a6749c07e57625452358ecebf09ac6f011. Both new real wrapper negative controls passed. No application/UI acceptance.
- First source-bound fixture slice persisted in docs/execution/native-ui-v3-fixtures.md (B00-existing-fixture-01), using actual existing role tests and actual SchoolPage/SchoolHome/native profile dispatch. Runtime evidence and complete per-scene bindings remain pending.
- Extended only new V3 scoped workflow with explicit validated B00 baseline request; six web jobs (three roles on Chromium/WebKit) and three native authenticated account journeys (390dp, API35, German light/dark). Exact baseline test discovery and execution, no retry credit; screenshot artifacts and sanitized result. No legacy workflow changed, no product edits, no V3 allowlist entries. These are legacy baseline captures, not V3 scenarios or acceptance; browser UA does not prove physical device. Existing test results and partial captures must be examined, never auto-approved.
- Current request B00-existing-baseline-01. Next: monitor actual run, record failures and screenshot IDs, inspect captures, bind actual scene instances and required compatibility probes; run ordinary native debug smoke separately. B00 remains IN_PROGRESS; 0/48 tasks accepted, 0/130 V3 cases. Main and live services untouched.

## B00-02 partial scene instance bindings (source only)

- Source-inspected SHA `db31bf93b16eb5c084514202740ce1b44d634001`; 40 explicitly distinct legacy baseline scene-instance records across 6 frozen scene seeds in `docs/execution/native-ui-v3-scene-bindings.json`. Actual route/caller, ready predicate, fixture capability evidence, expected observations and artifact names are source-bound. Required V3 case IDs are pending, not executed. Unknown device metadata, font scale, safe insets and actual adapter are null/pending rather than invented. Chromium iPhone UA is not Android-browser coverage. No N/A or acceptance assigned. Remaining scene/region census and G1–G6 open.
- Run 48894713220/job 150370090617 exact SHA, protocol 13/13 green, 0 failures/skips. Nine runtime jobs still pending at inspection; do not infer acceptance. Next: monitor exact runtime jobs, inspect result and artifacts, update each matching record only after actual evidence. Continue G4/G6 and remaining bindings independently. No product edits.

## B00-01/02 — verified web baseline archive reconciliation

- Source/tested SHA `db31bf93b16eb5c084514202740ce1b44d634001`, run 48894713220. All six existing web jobs passed exactly one discovered test, exit 0, retry 0, per downloaded sanitized JSON. Downloaded all six ZIPs, recomputed SHA-256 against GitHub metadata, checked ZIP CRC and opened PNG contact sheets. 42 PNGs (32 admin, 4 teacher, 6 guardian). All dimensions match recorded 320/390 x 844; 22 scene-instance records updated, not V3 acceptance.
- chromium/admin: job 150370320180, artifact 16577914814, sha256:bcbc554ff32f10ff560608de438b7dd5b7d1d92166dd6e84b61c09bfb4de9839, 16 PNGs.
- webkit/admin: job 150370320223, artifact 16579079581, sha256:e2f8d3e19820202923423e45a8e674446d2834216e220ea69c3cfa364e26aa5b, 16 PNGs.
- chromium/teacher: job 150370320367, artifact 16579968406, sha256:f073e9bb3fe08c3b5dd6918de181418af8d88ce17b241691db6e6d5ae5405994, 2 PNGs.
- webkit/teacher: job 150370320177, artifact 16579882796, sha256:2f046b5bf48fc842d5e5c266bc67ac08567bc0010c9dcf510bdf210aade14cca, 2 PNGs.
- chromium/guardian: job 150370320157, artifact 16579024606, sha256:4340cab9db179d36433d82a5948a2f49566f733bfc29855eadff2fa7f6c3e60b, 3 PNGs.
- webkit/guardian: job 150370320191, artifact 16579504555, sha256:44834ff214e51078bd8e7742721bddfb962f470e6504268c945259b5e8291b68, 3 PNGs.
- Visual observations: admin German lower sections show real loading skeleton / pending events in both engines, so not complete ready captures; Arabic lower sections show empty events/news. Teacher unstarted attendance sheet and class selector are visible; guardian long names and child link list are captured in both engines. No independent review, no device/font-scale certification, no Android-browser adapter claim from iPhone UA, no V3 case or compatibility credit. No product files changed.
- Native jobs at last inspection: 150370319702 completed/failure; 150370319728 in_progress/pending; 150370319761 completed/failure. Next: reconcile actual native results and preserve failures; separately exercise G4/G6 with real platform/geometry evidence before affected product edits. B00 remains IN_PROGRESS, 0/48 tasks accepted.

## B00 — legacy QA baseline repairs and root-source census

- Rechecked actual branch ref `57ec4250e0c83426acbc3ae577c5dbdd0459cf86`, not the lagging PR metadata. Six web baseline jobs and 42 captures already reconciled; retained their exact records. Integrated 14 root seed dispatch/authorization source bindings (23 distinct source IDs; unchanged baseline blobs), in addition to the 40 existing partial scene instances. Source binding is not full census or runtime acceptance.
- Actual baseline RED, PR performance run 48894721428: job 150370264953 stale palette locator returned null; job 150370265391 operation count 291 vs 286 and collision cleanup references missing app.mfa_challenge; job 150370265514 undefined elevated in promoted-teacher return-session assertion. These are legacy QA defects, not V3 UI RED.
- Narrow extra QA-only paths justified: qa/performance/mobile-palette.test.mjs updates selector to the actual role-independent shared rule, retains Android parity and contrast assertions, adds separate iOS palette/contrast checks; qa/contracts/api.test.ts retains uniqueness and existing endpoint assertions, reconciles exact six retired + one added operation after approved PR #46 (7f4fe1dcc6c1220a0fac111d871791b338859066), asserts retired IDs absent and required current-password proof contract; qa/fixtures/local.sql removes only the obsolete delete for table explicitly dropped by 20261211174218_remove_school_authenticator.sql (installed only by disposable local QA tooling; all run ID, ownership, FK and other cleanup safeguards unchanged); qa/web/role-pages.spec.ts reuses the actual original teacher token because the persona route changes the active persona on the same session and does not rotate the credential. Independent session assertion retained. No shipped app/backend/schema/migration/auth changes, no weakened acceptance or fixture safeguard. GREEN pending exact new PR run. No legacy workflow changed.
- Native baseline run 48894713220: teacher 150370319702 and guardian 150370319761 failed before instrument XML/screenshots: Local request timeout at run-authenticated.mjs:66. Teacher APK and test APK assemble succeeded; health/config requests appear in log but exact timed-out request and cause not yet isolated. Admin result pending at prior check. Not a UI failure or V3 RED; do not retry for acceptance credit or increase timeouts blindly. Next inspect admin result and native cold-start/transport evidence, isolate request timing; retain failed attempt, run new focused baseline only after root cause repair. Continue remaining G1–G6/source bindings independently. B00 IN_PROGRESS, 0/48 tasks and 0/130 V3 cases accepted.

## B00-01/04 — native infrastructure failure and bounded cache hypothesis

- Actual baseline run 48894713220 at db31bf93b16eb5c084514202740ce1b44d634001: 3/3 Android baseline jobs failed (teacher 150370319702, guardian 150370319761, admin 150370319728). Gradle APK builds succeeded (6m05s, 4m17s, 6m17s respectively); Next health 200, no successful auth/config line before Local request timeout at qa/native/run-authenticated.mjs:66, no instrumentation XML or PNG. Marked 18 native scene records BLOCKED_INFRASTRUCTURE, not RED or V3 acceptance.
- Root-cause hypothesis, not verified: new scoped workflow omitted existing credential-free Gradle compile cache; cold Android compile competing with initial loopback Next auth config compilation. Existing native-reference-parity.yml separates public dummy-resource compilation, restores only exact-SHA Gradle build/modules/wrapper caches and sets QA_NATIVE_PUBLIC_CACHE_HIT before runner launch. No change to existing runner timeout, TLS trust, provider, fixture, test assertions or legacy workflow.
- New branch-only request B00-native-cache-probe-01 runs existing protocol tests + credential-free compile cache + the three failed native journeys, not the already verified six browser jobs. Cache job uses dummy cert and empty fixture, caches only Gradle public compilation paths from existing workflow; restores exact candidate SHA and fails on miss. Results pending; if timeout persists, collect stage-specific evidence before proposing further changes. No product files changed.

## B00-03 — G4/G6 browser characterization candidate

- Native cache hypothesis run 48896774950 pinned bb38b439709fa0ac8bb90ab639586ead0265793f; protocol success, native-compile-cache job 150377389390 in progress at inspection. No cancellation or replacement of that candidate.
- Added first approved web contract destination qa/web/ui-native-v2-contract.spec.ts with B00-only executable characterization against actual existing guardian routes/fixtures; one exact test each Chromium/WebKit. Collects measured fonts/geometry at CSS-root 100/200%, real adapter, viewport and feature flags, actual input focus/blur, real search/refresh responses, wheel scrolling and before/after viewport captures. No mock app; no product changes. Explicitly does not claim physical IME, system font scale, independent visual approval or full gate acceptance.
- Request B00-web-compatibility-01 starts only the browser characterization and runner protocol jobs. Source-bound fixture extension recorded. Pending actual compile/runtime output and artifact inspection; no UI-T case credit. Continue native run separately, then source/scene consumers and all G1–G6 as required.

## B00-02 web identity source bindings and next baseline matrix

- Parent `4b8eb145b89ba4b0704d92406aac5656df8a635d`. Inspected current public/profile/preferences/security routes and actual AccountPreferences, ProfileEditor, SecurityForms, SessionControls, AppSettingsSheet, SchoolHeader, OptionalInstallLink plus existing profile/sign-in tests. Seven new identity scene source bindings and six consumer-region observations in scene ledger; exact frozen source blob IDs verified against baseline tree where inspected. No new V3 case or runtime acceptance. Important source distinction: ordinary authenticated header has separate profile/settings links, not a combined account menu; the existing AppSettingsSheet is public or draft-language only. Preserve authorized behavior rather than claim a missing overlay exists.
- B00-web-identity-baseline-01 request selects only 4 exact existing tests x Chromium/WebKit via static allowlisted roles (three persona profile matrices and blank login), exact test discovery/result verification, fixture guard, synthetic data and artifact paths. Reuses existing isolated job; no change to legacy tests, runtime safeguards or product. Browser UA and current actual theme/locale remain unverified; full matrix may reveal baseline failures, retained as such. New fixture revision B00-web-identity-fixture-01.
- Native cache probe 48896774950: credential-free compile job 150377389390 success, three native jobs queued/in progress. G4/G6 browser run 48897176108: protocol success, both real browser jobs in progress. Do not rerun or cancel these exact candidates. Next reconcile actual logs/artifacts and expand identity instance records only from proven test/runtime data. B00 remains in progress; 0/48 tasks accepted, no V3 case credit, no merge/deploy.

## B00-03 — WebKit test-driver repair after actual failure

- Run 48897176108 at 4b8eb145b89ba4b0704d92406aac5656df8a635d: Chromium 150378873843 passed, WebKit 150378873889 failed exactly one test (retry 0): mouse.wheel not supported in mobile WebKit at line 81. Artifacts 16582205010 and 16580422694 retained; no gate credit. This is a lab driver limitation, not product RED.
- Narrow QA-only fix at qa/web/ui-native-v2-contract.spec.ts: use actual last-child-action scrollIntoViewIfNeeded for mobile WebKit geometry, retain scrollTop assertion and all subsequent actual search, refresh, viewport, font and adapter checks. Chromium pointer-wheel branch unchanged. Explicit evidence labels distinguish programmatic geometry from physical gestures. Physical gesture/IME and full G4/G6 remain open. No assertion removed, no product changes. Request reuses fixed allowlisted compatibility scope; exact-SHA Chromium/WebKit regression pending, not a repeat for acceptance. Concurrent identity baseline request at 63d7cb5af882ad361190f44f1a6f9addc077d841 remains independently running; unique scoped runs not cancelled.

## B00 — route census and native/compatibility evidence reconciliation

- Persisted all 51 web route wrapper bindings; actual guards, validated inputs, dispatch/redirect and conditional rendering owners read at 4b8eb145b89ba4b0704d92406aac5656df8a635d; all 51 route blobs unchanged from pinned baseline. WR-011 itself redirects or notFound; no invented unavailable screen. Nested mode predicates/callers/fixtures/runtime still required.
- Native cache probe 48896774950 at bb38b439709fa0ac8bb90ab639586ead0265793f: public compile cache succeeded; teacher 150379069949 and guardian 150379069986 passed exactly one instrumentation method each, 0 failures/errors/skips, verified downloaded XML. Artifacts 16581765948 sha256:7287434daa1490feb69c1f139f876cd8436d95c42f0967253f8db1a522615d61 (14 PNG), 16581913072 sha256:e4f9dbe92e15b8ad3ac4bc8c8e1b569e7a2488a1d181b0bef025dd77fa73b300 (16 PNG). Both ZIP SHA/CRC verified; all PNGs 780x1688, opened contact sheets. Native 390dp HTTPS verified in runner; not a physical device. Updated 12 matching scene records; existing failed attempt retained. Teacher profile/settings no bottom tabs in captures, guardian profile/settings retains bottom tabs, credential screens do not; visual baseline only, not V3 pass. Admin 150379069934 got HTTPS 200 and started actual instrumentation, failed during edit/save/cancel with ComposeTimeoutException at AuthenticatedJourneyTest.kt:206; partial screenshot adb pull failed; updated 6 blocked records. Need inspect IME hidden/focused-window condition, no timeout increase or assertion removal. Cache hypothesis improves two roles, not universal green.
- G4/G6 48897176108 Chromium artifact 16582205010 sha256:ce68e98bdbab057a0a1c8992b56308abf7eff8521362556f1ee2c159557a56af: one passed test, 12 measurement records (8 G4/4 G6), 20 PNGs; WebKit failure artifact 16580422694 sha256:bd9f0a2c5b7ce3e14bb1f2c35da5b798e8ceabc6883cee08e414b9fd240b42b5: 2 G4 records/4 PNGs before unsupported wheel. SHA/CRC verified, Chromium contact sheet reviewed: German 200% root text breaks bottom-nav labels into multiple lines, long child name wraps; no 200% usability pass. Need inspect full metrics and WebKit retry, Arabic current-versus-fallback glyph evidence, physical IME/gestures/device evidence, independent reviewer. QA repair cac5c2164204169130e3515b94e5e5d6808248e9 run 48898241514 queued at observation. Identity run 48897972760 separately running at observation. No full G4/G6 or phase acceptance.
- B00 IN_PROGRESS; 0/48 tasks accepted, 0/130 cases accepted. Next: isolate admin IME failure, reconcile new runs/artifacts, complete nested consumers/native dispatch/scene census and remaining G1–G6. No shipped product changes.

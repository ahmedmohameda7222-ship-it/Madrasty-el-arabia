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

## Phase 2 — web and domain
- [x] Development performance: per-file jobs and per-persona benchmark jobs; original browser-specific exclusions and branch conditions retained. Five-minute job ceiling.
- [x] Domain regression: seven isolated fixture runners for contracts, school, policy, academics, communication, finance and dispatch. Seed baseline fixture separately on each runner.
- [x] Admin/unified-role acceptance: independent browser/spec runners, exact candidate checkout and original compiled HTTPS/TLS checks.
- [x] Static performance and upgrade jobs: five-minute ceiling, historical timings below five minutes for those jobs.
- [ ] Verify all new jobs actually complete inside the budget; subdivide any slow files and shared-state dependencies revealed by CI.

Decision: preserve test file order within a job (especially MFA enrollment) rather than blindly enable fullyParallel or change fixture behavior. Explicit new branch coverage exercises the expanded, notification and unified-role suites. No completed CI claim.

## Phase 3 — native
- [x] Replace the 14-method monolith with 20 exact native method selections per viewport: profile matrix split by role/language plus login; retain all 13 other journeys.
- [x] 40 independent authenticated instrumentation jobs and two independent private media jobs; assert exact XML names, zero failures/errors/skips, and per-journey visual evidence. Aggregate gate requires every matrix job to succeed.
- [x] Credential-free compile cache prepared in a separate runner, restored read-only by actual fixture shards. Actual dynamic certificates and synthetic credentials are never uploaded or cached remotely.
- [x] Separate guardian navigation, production navigation, and populated finance/academic phases by browser and scenario; preserve original fixture preparation before populated cases.
- [ ] Verify cold compile-cache preparation and all runner durations. Some single methods or full fixture seed may still require further decomposition.

## Phase 4 — remaining performance modes
- [x] Remove the 40-minute legacy production comparison matrix item: standard API, session, network and candidate-only diagnostics now run in independent five-minute jobs with exact-SHA completeness evidence.
- [x] Paired development comparison separates API, normal and throttled browser measurements; copy the new sample helper to both application revisions.
- [x] Production notification verification runs one browser per isolated job.
- [ ] Read-only route traversal and the older branch-specific workflows still require decomposition and runtime verification.

## Runtime refinement
- Split strict and standard API measurements by persona, validating all original endpoints, sample counts, distinct iterations and acceptance budgets; strict production matrix now 130 jobs.
- Split populated guardian academic checks into six route sections and two localized assessment checks; run only their needed setup suites. Retain all original communication domain checks in independent jobs. Cold attendance sign-in uses a bounded 30-second readiness assertion after the observed successful API response and pending Home navigation.
- Runtime verification remains pending; do not claim five-minute completion from job limits alone.

## Native runtime follow-up
- Initial sharded native run 48701351577: compile cache 206s, Android debug 172s, private-media 111/114s; real authenticated methods passed in 247–293s, but other shards timed out while booting, seeding or configuring Gradle. WebKit populated acceptance also exceeded the budget. A timeout is not a successful speedup.
- Follow-up commits separate public ordinary APK compilation from exact visual methods, split populated guardian acceptance, and overlap isolated provider/fixture preparation with emulator boot. The worker must return its actual status and the native runner still checks exact test XML, screen dimensions and PNG evidence. No real fixture data is published or cached.
- Cancel stale native workflow runs on new revisions to avoid exhausting shared hosted-runner capacity. Latest-head CI remains mandatory before merge.

## Runtime refinement — observed 2026-12-11 03:35 UTC
- Current-head performance run 48703771068: teacher academic WebKit job 149710206024 exceeded five minutes after 195s browser setup and 70s database setup; only 1 of 5 Playwright cases completed before cancellation.
- Native run 48703770854: communication calendar and unread-count jobs 149709627920 and 149709627960 exceeded the budget after 194s and at least 226s installing unnecessary WebKit dependencies. Calendar's domain assertion actually passed in 6.7s. The Ubuntu 26.04 runner log shows 176 MB of apt downloads and 186 new packages.
- Ruling: pin browser jobs to supported Ubuntu 24.04 LTS (same image for both paired production revisions), skip Playwright installation for domain/API-only jobs, and select each of the five existing teacher-academic scenarios independently by exact title. No coverage or thresholds removed. The LTS environment change and duration reduction require hosted CI proof; do not infer a runtime pass from configuration.

## Runtime refinement — full exact-head results (2026-12-11)
- `0b356592`: paginated Actions data: Performance 196 success / 8 failure / 1 cancelled / 6 skipped (211 total); Native 48 success / 4 failure / 15 cancelled / 4 skipped (71 total). Successful maxima 259s and 299s respectively. One production shard failed apt Microsoft repository HTTP 403 before running; the completeness gate correctly failed. Native Maven HTTP 429 and 14 cancelled authenticated journeys need further investigation. Browser dependency setup cancelled one additional job.
- Four WebKit numeric assertions expected Node ICU defaults, not browser ICU (Arabic digit and percent differences); compute exact expected localized strings in the relevant browser realm. Existing value, text and role assertions remain. Dual-role notification test now explicitly switches and verifies its session persona before testing denial and guardian scope. Desktop finance navigation prepares a configured billing school month and retains the actual family API response assertion. Split all nine role-page cases into six nonoverlapping groups per browser; add static coverage check.
- Navigation races in two guardian dev suites and native setup/timeout work remain unresolved. No production code, production data, thresholds or test cases removed. Hosted verification pending.

## Runner setup and authenticated instrumentation refinement
- Second run `400db66`: repeated APT Microsoft feed 403 during Playwright setup, and UTP Maven Kotlin stdlib 2.2.10 HTTP 429 before instrumentation; the latter also occurred on the preceding run. Browser setup cancellations and long native setup consume the five-minute budget. On disposable Ubuntu 24.04 only, disable standalone Microsoft APT source files, retaining normal Ubuntu repository signature verification and the pinned browser dependency install. Baseline/candidate harness uses identical setup.
- Native exact-method shards assemble the real per-run QA APKs before waiting for emulator readiness, then install and run AndroidJUnitRunner directly. Strict raw output checks require exact method/class, two status records (start/pass), one test, successful final status and JUnit success; verified XML and screenshot gates remain. No secret-bearing APK artifacts or Gradle fixture cache saved. Full legacy connected runner remains available. Stream existing worker log to reveal timeout phase.
- Role switch isolation must enroll and verify synthetic admin MFA before the office conversation is discoverable (SQL requires an active verified-factor admin). Verify active guardian persona and actual directory eligibility; leave draft preservation and real role switch assertions intact.
- Still need hosted proof of timing, both guardian navigation races and all completeness gates; no merge.

## Parallel setup and guardian dev document isolation
- Reconciled concurrent branch update `09786ea`: retained its existing guarded browser installer, direct AndroidJUnitRunner parser and explicit MFA/office eligibility proof. No force push or duplicated alternative implementation.
- Fresh logs of `400db66` reproduce the guardian direct attendance Back returning to the outgoing document after cold API compilation, and direct Homework navigation interrupted by a Home navigation. Separate Home/Homework documents across all three widths and warm real dev-only route/API compilation before direct Back; production retains cold route execution, existing visible and URL checks unchanged. This is a test harness correction hypothesis, not a confirmed application fix.
- Overlap independent disposable provider setup with browser/NSS preparation in core browser, compiled Admin, populated Native browser and paired strict-production jobs; both process statuses required, no retry/threshold change. API-only and communication-only jobs still skip browser installation. Hosted proof remains pending.

## Third full-run evidence and critical path refinement
- `9965824` completed: Performance 206 success, 8 cancelled, 1 completeness failure, 6 skipped (221). Every cancelled browser job stopped during Ubuntu APT download; no failed browser assertion. Native 53 success, 12 cancelled, 2 failures, 4 skipped (71). All 20/20 320dp real journeys passed in 216–289s. At 390dp 8/20 passed, 11 cancelled and Calendar instrumentation returned start/failure `[1,-2]` at 283s; completeness correctly failed. Populated WebKit finance also stopped during APT download. No merge.
- Preserve both emulator targets, widths, original Compose/API assertions, verified result and screenshots. Direct native APK assembly now overlaps real fixture seed using a dummy test asset and private debug-package fixture transferred via adb stdin and verified SHA-256. Legacy path remains available; private fixture mode fails closed, no secret-bearing remote artifact, runtime fixture removed during cleanup. Calendar failure logs only fixed stage, exception class and source locations; no false pass or retry. Actual failure location requires fresh run.
- On disposable Ubuntu 24.04, replace exact Azure archive entry in hosted mirror list with Canonical official HTTPS archive, retain package signature verification and Playwright's pinned dependencies. This targets measured package-fetch stalls, not a confirmed speed improvement. Added source regression checks. Full runtime proof pending.

- `edd6588` static job 150100081627: 108/109 passed, including private fixture concurrency check. The new mirror source assertion mismatched the escaped Python regex. Replace it with actual Python substitution tests on synthetic mirror lists (exact host/path, priority suffix, other feeds, comments, idempotency); preserve mirror signature settings. New full CI required.

## Fourth full-run evidence and early native assembly
- `7ee69a2` Performance: 212 success / 2 cancelled / 1 completeness failure / 6 skipped. Native: 56 success / 8 cancelled / 3 failures / 4 skipped. Native Calendar 390dp failed at system Back guard (`AuthenticatedJourneyTest.kt:1076`), ComposeTimeoutException, not a result parser error. The ordinary Android job failed resolving pinned Compose plugin 2.3.21. All remaining eight authenticated cancellations were 390dp; logs show APK assembly 84–130s and very little runtime left. WebKit finance cancellation followed slow package fetch/unpack; home cancellation also occurred before tests.
- Direct runner now starts real credential-free APK assembly before provider start, requires both setup and seed success, uses offline assembly only with exact public cache hit; ordinary Android build restores the public dependency cache. Preserve both targets and exact fixture integrity, no test bypass. Clear text focus and dismiss keyboard before actual Espresso system Back in Calendar; retain discard-dialog and persisted event/authorization checks. This is a targeted input-focus hypothesis, not a confirmed application fix; hosted execution remains mandatory.

- `c804e1a` hosted static 110/110, 152 QA sources parsed, build passed in 62s; public native cache passed in 225s. Subsequent compiled WebKit `ui-contact-refresh` failed all-session logout: preferences remained visible with both original buttons, no revocation alert. SessionControls previously rendered enabled sign-out/role controls before hydration unlike neighboring AccountPreferences. Gate those controls until mounted; preserve role/cookie/revocation semantics, require explicit POST sign-out 204 and exact allDevices body in the original UI test, then assert both real sessions' status as before. This is a narrow production interaction correction based on evidence, not confirmed until hosted run.

## Fifth run isolated-document and IME findings
- `4ff94da` static passed 111/111 (53s); native public compile passed 162s and ordinary Android build passed. Observed during active run: WebKit academic editor failed while scrolling guardian evaluation during document navigation; Chromium offline attendance timed out after entering the service worker offline fallback document, before reconciliation; separate installed-worker case passed. Native 320dp broadcast failed in Espresso.closeSoftKeyboard() before publishing, with emulator ColorBuffer warnings. Preserve both real offline contracts by blocking SW only in live-document reconnect case; separate installed-worker test still requires actual controller. Bound focus refresh wait, close teacher document before guardian cookie switch, set Arabic preference explicitly, warm authenticated guardian dev detail/page requests. Broadcast uses focused Compose view and IME insets with bounded wait rather than Espresso root selection on API 30+. All original persistence/authorization/visual assertions retained. Runtime proof pending; no merge.

- Late `4ff94da` Calendar 390dp failure (job 150141841662, 290s) moved from system Back assertion to timeout waiting for the retained Compose root's focus/IME condition at line 1071. Use the actual focused Android window on every poll (same established WindowInspector pattern as profile and attendance), dismiss IME before the header confirmation and again after the modal closes. Keep actual Espresso system Back, dirty confirmation, discard and real cross-role persistence assertions. Broadcast shares the helper rather than retaining the original localized Compose view. No runtime pass claimed before fresh emulator evidence.

# PR #43 — performance and clean-code execution

## Incoming checkpoint (2026-12-10)
Application baseline: a01c9c0fcf9f5eff879d6c52e51450afadfd621e.
Main: 9c98839be2498774dc1eba30442aa1c37c65c34b. PR #43 open/draft; mergeable but unstable.
Exact-head workflows 48558515452 and 48558515540: 11/13 executed gates passed; Chromium and WebKit performance integration failed.
Isolated Vercel clone at exact baseline; clean before edits; frozen pnpm install succeeded. No Docker or Supabase CLI in this environment.
Static baseline 73/73. New QA routing/cookie tests RED 0/2 then GREEN 2/2; complete static suite 75/75 and 147 QA TS sources parsed.

## P0 / P11 / P13 — partial harness preparation
Reuse same-repo hosted production comparison, pin application baseline to incoming PR head (not main), verify application and harness SHAs separately. Production Students test uses secure production cookie. Both browsers get the three previously failing actual-click journeys; production benchmark normal network in both, CDP throttling Chromium only. Retain failure traces. No product code modified.
Current harness still diagnostic: existing sample counts and readiness boundaries do not certify P95 targets; cold/warm acceptance, WebKit network shaping, repeated critical journeys and before/after metrics pending. No P1–P10, P12, P14–P16 completion claimed. F8 A01–A35 remaining gaps still apply.

## Linked database — read-only
Project ycsyghyigkadtugluugm ACTIVE_HEALTHY. Repository 96 migrations vs linked 75. Thirteen older migration names match but versions differ; 21 later names are absent (13 notification and eight PR43 migrations). Verify effective definitions and reconcile historical IDs before any apply. No linked writes, fixture resets, migration application, merge or deployment.

## Production diagnostic baseline acquired
- Run [48577160702](https://github.com/ahmedmohameda7222-ship-it/Madrasty-el-arabia/actions/runs/48577160702), baseline artifact 16418929355, candidate (QA-only) artifact 16418604864. Baseline app SHA a01c9c0fcf9f5eff879d6c52e51450afadfd621e; harness SHA 8dabda3b171ae45c233acf9868c0ec6c95ca10ae. Both production comparison jobs succeeded, including all three previously failing clicks in both Chromium and WebKit. No product fix or performance improvement is implied by these QA-only results.
- Baseline 54 API measurements, 3 per endpoint/persona: admin work queues 68–84 ms; directory 42–46 ms; finance reports summary 23–30 ms. Diagnostic navigation 90 observations across profiles: guardian Kinder Chromium normal 113–132 ms (2 API requests), throttled 627–647 ms (2 requests); guardian Home Chromium normal 168–171 ms (5 requests), throttled 1153–1161 ms (5 requests); teacher Home normal 159–460 ms (5 requests), throttled 659–662 ms (5 requests); admin Students normal 410–412 ms (2 requests); admin Calendar normal 170–185 ms (3 requests). All are host-observed existing harness timings, not certified primary-content P95. No navigation failure in these artifacts. WebKit throttling not measured.
- Baseline evidence preserved before product changes. Existing harness still needs cold/warm primary readiness budgets and sufficient navigation samples. No claim of production SLA.

## First product candidate (after baseline)
- P1: Children renders validated authorized summary directly; selected detail API remains available for other clients. Collect every authorized page using existing scoped request transport; repeated cursor or failed page fails the read. Focus revalidation retained, no account/global cache. Home also follows child pagination. Unit tests cover >100 children and failure behavior; updated real browser test asserts one list request, no child detail GET on entry/switch/focus and all 13 actions. Existing foreign deep-link and focus navigation tests retained. Real browser gates pending.
- P2: additive `/school/timetable?view=today` projection uses school-local server date and existing actor authorization/weekly timetable SQL, filters slots to current day before returning, preserves weekly response and empty setup. Teacher schedule and assignments start independently; guardian summary first, selected-child daily timetable thereafter. This removes one frontend waterfall request; no claim that underlying timetable_week SQL has been optimized. Runtime equivalence and request-count tests added. Midnight/DST, substitute and full negative coverage remain to verify.
- P4 partial: list-only family summary, skip unchanged family search URL and deduplicate paginated IDs. Runtime request count test added; broader shared pagination and SQL detail profiling remain.
- P12 partial: strict production mode collects 20 API samples per path/persona with nearest-rank P95 budgets 300 ms ordinary/1000 ms reporting. Invalid/missing samples cannot pass, baseline reports without enforcing candidate budgets; dev diagnostics retain 3 iterations. Navigation P95 and throttled/cold primary readiness gates still outstanding.
- Local static suite 79/79 passed; pnpm check:types passed (then Playwright discovery failed only because isolated sandbox has no qa/.env.local/Docker fixture). No synthetic fixture tests were executed in sandbox; production candidate verification requires hosted CI.
- P3, P5–P10, remaining P11/P12/P13, P14 migration reconciliation/apply, P15 acceptance and P16 release are not complete. Main and linked Supabase untouched. No squash merge authorized until all release conditions are verified.

## 2026-12-10 — continuation from 684507044037edc1674b4f2389dfc56385e5f581

- Exact incoming HEAD: 6845070; main remains 9c98839. Draft PR 43. Hosted [performance run 48580856519](https://github.com/ahmedmohameda7222-ship-it/Madrasty-el-arabia/actions/runs/48580856519) passed all 11 executed jobs. Candidate artifact 16423575038, baseline 16421792578; 360 API observations (20 per each of 18 endpoint/persona combinations), all API budgets passed. Targeted candidate journeys 9/9 Chromium + 9/9 WebKit. Cold/warm route P95, throttled cross-browser and complete critical journey budgets remain open.
- [Native run 48580856525](https://github.com/ahmedmohameda7222-ship-it/Madrasty-el-arabia/actions/runs/48580856525) passed build, populated acceptance and 320dp; 390dp failed nativeAttendanceExcuseAndApprovalPersistAcrossRoles: enabled submit node had zero bounds after text entry and scroll. Artifact 16422143227 includes XML and pre-input screenshot, not a confirmed post-input IME root cause. Native test now explicitly dismisses IME, waits for hidden state, asserts typed text and retains visible/enabled click and actual server receipt checks. Requires hosted rerun, not claimed fixed.
- P3: opt-in workspace projection on existing /comms/calendar; same actor transaction reads authorized options, normalized filters, grid and first agenda page. Legacy projection and cursor paging unchanged; Android contract not replaced. Pending filter changes keep controls but hide previous rows. Error/retry and parity tests added.
- P4: student/guardian detail related fields projected in one SQL statement per authorized request, preserving permission gates, stable JSON ordering and optional relationships. Local static checks pass; populated hosted parity pending.
- P5.1: explicit validated teacher class/date starts catalog and sheet reads independently. Rendering and offline draft mounting still require matching authorized catalog entry. Unchanged URL writes skipped. Added real browser test holding catalog response to prove independent request and denial of another teacher's class; hosted validation pending.
- P7: prelaunch cron definition dispatches every two minutes (activation/live schedule not verified here). Baseline replay under app_delivery_worker issued 0 but acquired 1 advisory lock. New additive migration 20261210000100 adds private candidate projection shared between speculative no-work and locked issuance. Disabled, future, before cutoff, no eligible payer and completed paths skip lock; positive issuance revalidates after existing school-calendar lock and per-student locks. No once-per-month flag or scheduler split. Isolated PostgreSQL/PGlite upgrade applied; fresh 97/97 migrations replayed. Seeded probe: disabled/future/before cutoff/no payer/completed 0 invoices and 0 advisory locks; batch 1, batch 2 and late payer each 1 invoice and 2 locks. Exactly 3 monthly invoices, lines, invoice.issued outbox events and finance.invoice_auto_issued audits; helper execute denied to app_runtime and app_delivery_worker. PGlite single connection does not certify concurrent worker/crash recovery or exact cutoff; hosted gates pending.
- Local static suite 83/83. Web TypeScript checked. Full build and hosted verification recorded separately. No writes to linked Supabase, no merge. P5.2, P6, P8–P16 and original F8 acceptance gaps remain. Linked migration reconciliation still required.

### Follow-up checkpoint (2026-12-10)
- `fb2e470`: production comparison candidate passed 360 API observations / all 18 budgets and 11/11 targeted journeys in each Chromium/WebKit. Native 320dp passed; 390dp passed prior excuse regression but failed teacher profile discard dialog timeout (`nativeRoleProfileVisualMatrix`, line 170). Root cause not established; keep gate open.
- P5.2 current-month finance projection: isolated populated 1,200 receipts, five EXPLAIN ANALYZE samples; median 27.745 -> 3.609 ms; exact current month and six-month parity; refund-specific/hosted verification outstanding.
- P6 directory filter before relationship/context calculation: exact restricted-actor parity for Admin/Teacher/Guardian, Arabic/German searches, role/office/unknown ID; five samples per case. See `directory-performance-evidence.md`. Fresh replay 98/98 and contact smoke passed. No speculative indexes.
- P8 split DB timing spans and combine restricted-login setup; isolated restricted role succeeds, privileged/bypass logins denied. TLS/pool/actor guards retained. P9 shared initial-read transport, fresh refresh path retained.
- P12 adds strict 20 cold + 20 warm route observations, primary-content readiness, frame/rollback/duplicate diagnostics and budget assertions; hosted execution not yet verified. Throttled Chromium profile only; WebKit throttling and physical-device FPS not certified. Full P10/P11/P14–P16/F8 remain open. No linked migration or merge performed.
- Hosted incoming HEAD final status: performance 10/11 executed jobs green; only dev WebKit Students history test failed. Trace records actual Students request at 218511.608ms still pending at the 5s assertion; Fast Refresh rebuilding at 223260.981ms. Preserve production 5s bound and use existing 20s dev compilation allowance. Native 390dp profile dialog timeout: teacher form confirmed in XML and API sequence; explicit IME synchronization and failure screenshot/diagnostics added; causal mechanism remains provisional until hosted rerun.
- Snapshot restored without discarding staged work: source tree 518114fb2c81d979ae26a02e12e6d47d19ed61bd. Current complete static suite 83/83; type check and production build exit 0. No claim of hosted native or latency acceptance yet.

## Linked reconciliation and populated upgrade evidence
See [linked-schema-reconciliation.md](linked-schema-reconciliation.md) for the read-only P10/P14 audit, 13 aliases, 99/99 fresh replay, 24/24 populated upgrade, historical record and authorization assertions, advisor findings and live deployment/delivery blocker. No linked migration was applied.

### Strict production measurement on 51b576e (2026-12-10)

Exact baseline a01c9c0fcf9f5eff879d6c52e51450afadfd621e; candidate and harness 51b576e3d3e9311ca47a39eb728e346a0bc2253c. Run 48592757659, baseline artifact 16429727411, candidate artifact 16428007692. Both artifacts contain 360 API observations (20 per path/persona); all 18 candidate API budgets passed. Each of the six completed Admin/Teacher browser/network groups contains 100 warm and 100 cold observations (20 per route). All their feedback, primary readiness, duplicate-read and rollback gates passed; zero browser runtime errors.

| API (persona) | Baseline P95 ms | Candidate P95 ms |
|---|---:|---:|
| Admin work queues | 75 | 49 |
| Admin families | 17 | 10 |
| Admin invoices | 19 | 10 |
| Admin finance summary | 27 | 17 |
| Admin automatic billing | 22 | 13 |
| Admin directory | 44 | 27 |
| Admin threads count | 14 | 10 |
| Admin notifications count | 13 | 8 |
| Teacher teaching | 16 | 7 |
| Teacher timetable | 21 | 12 |
| Teacher attendance classes | 17 | 10 |
| Teacher threads count | 13 | 7 |
| Teacher notifications count | 15 | 7 |
| Guardian children | 20 | 8 |
| Guardian work queues | 13 | 7 |
| Guardian invoices | 16 | 7 |
| Guardian threads count | 13 | 8 |
| Guardian notifications count | 14 | 7 |

Candidate API timing medians over all 360 observations: aggregate db_acquire 0.4 ms, db_setup 0.8 ms, db_actor 1.3 ms, db_business 1.2 ms. db_acquire includes connection/TLS/BEGIN and is not pure pool wait. Separate spans unavailable on baseline.

| Role/browser/network | Max route P95 feedback before/after (ms) | Max route P95 warm before/after (ms) | Max route P95 cold before/after (ms) |
|---|---:|---:|---:|
| Admin Chromium normal | 18 / 14 | 445 / 397 | 571 / 390 |
| Admin Chromium throttled | 17 / 14 | 562 / 547 | 1503 / 1469 |
| Admin WebKit normal | 25 / 15 | 446 / 395 | 739 / 484 |
| Teacher Chromium normal | 17 / 13 | 379 / 96 | 496 / 315 |
| Teacher Chromium throttled | 17 / 14 | 562 / 447 | 1177 / 1007 |
| Teacher WebKit normal | 15 / 13 | 446 / 383 | 649 / 425 |

These are worst per-route P95 values within each completed group, not pooled P95s. Guardian groups on both revisions have only 3 warm observations each and no cold samples; neither passes strict acceptance. All six Guardian runs timed out in waitForPrimary on /ar/school/more. Candidate trace error-context shows the loaded Arabic Settings heading and preference controls. Both baseline and candidate embed AccountPreferences for guardians, not .more-row. Corrected shared primarySelector to use the real embedded preference theme select for guardians only; Admin/Teacher retain .more-row. Added failing-then-passing regression and explicit failed primary observation recording. No budget or functional assertion relaxed. Static suite 84/84, 148 QA TypeScript sources parsed, git diff --check clean. Hosted rerun required. Three critical functional journeys passed in production Chromium and WebKit, but 20 isolated repetitions per exact scenario are not yet established. Native authenticated 320/390 and build passed on 51b576e; both dev integrations passed, as did static, domain, admin workflows, notification upgrade and admin workflows upgrade. Notification production still running when recorded. Physical FPS, WebKit network shaping, full P11/P13/P14/P15/F8 and release remain open.

### 2026-12-10 — exact-head rerun and critical-journey acceptance
Head c5b851a51412b2684c8174c09183b258dec823fe: performance workflow 48598052300 and native workflow 48598052315 succeeded, 15/15 executed jobs; other workflows skipped. Complete comparison artifacts baseline 16431207392, candidate 16438692163 (candidate rerun job 149391405624). 18 API groups x 20 samples, 9 navigation groups x 200 samples, 180/180 navigation gates, zero rollback or duplicate reads. Normal maximum group P95 feedback/warm/cold: 16/431/652 ms; throttled 18/546/1507 ms. All absolute budgets passed.

Do not cherry-pick the earlier comparison: latest rerun API P95 baseline -> candidate (ms):
- Admin queues 44->69, families 12->13, invoices 10->13, finance summary 16->26, billing 15->27, directory 25->39, threads 7->12, notifications 6->11.
- Teacher teaching 8->15, timetable 12->17, classes 10->14, threads 7->10, notifications 6->10.
- Guardian children 8->13, queues 6->10, invoices 7->10, threads 7->13, notifications 6->10.

All 18 relative API timings worsened on this separately scheduled runner pair, despite the prior 51b576e comparison improving all 18. Median app 5.2->7.8, DB 4.6->7.0, auth 2->2.95 ms. Runner variability is plausible, not established. Same-host SQL results and request-count improvements remain independent evidence, but paired end-to-end relative gain is not certified. Frame gaps: candidate group P95 range 18–24 ms, baseline 17–21 ms; worst individual candidate observation 334 ms (WebKit Admin Students). Physical 60 FPS and WebKit throttled mode not certified.

Critical-journey acceptance strengthened: exact three scenarios, Chromium and WebKit, 20 independent runs each per baseline/candidate, zero retries and no skip credit. Reporter gate requires one exact spec with 20 successful attempts; compact correlated request/frame/click/loading diagnostics omit query parameters and credential data. Local reporter probe 20/20 and regression tests pass. Real 120-per-revision hosted repetitions pending on new head; prior single-run evidence is not a substitute.

Isolated billing exclusion probe expanded: no collection method, inactive student, no effective enrollment, expired payer link, approved enrollment stop all returned zero issuance and zero advisory locks. Restored eligible synthetic fixture then exactly three invoices/lines/outbox/audit events, no duplicate issuance. Harness corrections respected immutable enrollment and link revision constraints. No linked mutations.

Release remains blocked by pending repeated browser evidence, incomplete F8 acceptance, relative performance uncertainty and linked schema/delivery safeguards. Do not equate green CI alone with merge readiness.

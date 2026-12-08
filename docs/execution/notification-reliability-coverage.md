# Notification reliability & coverage execution ledger

- Specification: Madrasty_Notification_Audit_and_Implementation.md (2026-12-08, N0–N9 / A01–A18).
- Verified base: `87bd03b43eea029c67f1f4abe7ef3766244c02e5`; PR #41 merged into this SHA; main unchanged at start.
- Branch: `fix/notification-reliability-coverage`.
- Safety: linked Supabase read-only; no replay, migration application, deployment, provider send or merge authorized.
- Superpowers loaded: executing-plans, systematic-debugging, test-driven-development, using-git-worktrees, requesting-code-review, verification-before-completion, finishing-a-development-branch.
- Ruling: GitHub connector branch is the isolated change workspace; local checkout unavailable (DNS failure), PostgreSQL/Docker/pnpm not present in the chat sandbox. Use official isolated GitHub Actions QA stack for executable regressions; no production writes. No independent reviewer dispatched.

## N0 — in progress (not verified)
- F07: live `app.delivery_push_devices(uuid,uuid)` returns OUT column installation_id and uses `ON CONFLICT(job_id,installation_id)`. Confirmed PK `push_delivery_attempt_pkey PRIMARY KEY (job_id,installation_id)`. Isolated RED confirmed: run 48140133834 / job 147739183236, queued instead of suppressed. Named constraint migration verified GREEN: exact HEAD 9cd75466240825067bd88267254763c2f9faf475, run 48142647608, domain job 147748198251, all 9 communication tests passed (including no-device terminal and original chat assertions).
- F08: live `app.refresh_invoice_reminders(uuid,uuid)` declares milestone and uses `ON CONFLICT(invoice_id,milestone)`. Confirmed PK `invoice_reminder_pkey PRIMARY KEY (invoice_id,milestone)`. Isolated direct real future-invoice function returned SQLSTATE 42702 (run 48142647608/job 147748198251, qa/finance/ledger.test.ts:257). Named-constraint migration added; GREEN pending.
- Regression-first changes: local-only QA evidence helper, actual authorized teacher message -> dispatch -> push no-device terminal and readable in-app notice; actual authorized future invoice -> rollback-only direct function probe -> actual dispatch and payer-only notification assertion. No final notice manually inserted.
- Tests: NOT RUN locally. Isolated domain RED observed (A08 queued instead of suppressed); contracts, school, policy and academics passed; static, Chromium and WebKit passed on PR merge ref, not exact HEAD. Finance not reached. Subsequent CI checks exact branch SHA and runs all domain suites even if one fails. Existing finance/communication assertions retained.
- Next: inspect exact-head CI and diagnose focused failures; add new migration only after reproduction. Investigate delivery rejection accounting, bounded retries, lease recovery and provider failures.

- Follow-up: shared synthetic thread state contaminated unread-count baseline after the RED assertion interrupted the first chat test; explicitly establish a read, unarchived thread before measuring the delta (all original assertions retained). Verify next run.
- F08 isolated RED confirmed, then corrected in a new migration. Linked schema rechecked read-only; no historical migration edited.
- No production writes or deployments performed.

- Added rollback-only direct SQL probes for an eligible synthetic installation on the real chat-generated job, duplicate submission guard, expired exhausted lease and uncertain delivery. Controlled SQL outcomes only; NOT real provider delivery. Runtime checks pending.

- Exact-head run 48142647608 static passed; domain contracts/school/policy/academics/communication passed, finance RED as above. Chromium failed existing guardian Kinder navigation test at ui-more-back.spec.ts:226 (URL remained /school/more; no frontend change in that revision). Root cause not established; must reproduce focused before changing navigation. WebKit still running at this checkpoint.

- Exact-head run 48144170597 / domain 147753512179: future invoice reminder and full finance suite passed; eligible-device rollback probe passed before the next assertion; exhausted lease RED (claims=7, state=queued). All six N1/N2 API scenarios RED on missing outbox producers. Chromium still failed preexisting Kinder navigation; notification wake test log to inspect.
- New bounded lease migration: expired uncertain sends become terminal uncertain; exhausted claims terminal failed rather than claiming again; sanitized rejected dispatch error classes/count. No migration executed on linked database.
- Initial homework and assessed activity result producers now accept initial and correction; first score zero allowed, no null first mark. Existing correction handling retained. Runtime GREEN pending.

## N1/N2 — publication and homework implementation (GREEN pending)
- Transactional typed publication and homework events added; identical valid saves return current revision, drafts do not emit. New scope/currentness functions preserve existing class-reading/roster visibility; school-wide uses current enrolled linked guardians and active teachers, class scope uses current assignment; removed audiences receive generic withdrawal only if previously notified. No new mail category. New assignment targets chunked into groups of 50 (no silent truncation for that producer).
- New migration updates existing live-equivalent projector and delivery currentness without reinstating retired applicant flows; rebuilds partial event index. Initial results require non-null score at projection. New news/event target contracts, web destinations and Android native publication detail routing added. Existing pre-baseline OpenAPI/generated application discrepancy preserved (retired applicant); verify generated consistency separately.
- Future-issued homework waits for visibility date (deferred scheduling efficiency still needs review). School-day producer now compares effective per-class teaching state under calendar lock and emits only changed classes; reset carries prior scope. News/event/homework no-op checks moved into SQL after revision/permission checks. Calendar day native and web routing added; timetable still outstanding. Runtime verification pending.

- Exact-head 6205ffc / run 48147047072: static type checks/build passed; isolated DB startup failed (migration/database category; actual SQLSTATE hidden by existing safe log policy). Source inspection found four malformed dollar quote delimiters in newly generated school-day functions (replacement-string escaping); repaired. Added safe startup diagnostics limited to migration filename and SQLSTATE. No raw logs/credentials. Native workflow enabled for branch Android build and existing native authenticated journeys; unrelated reference/voice/browser duplicate jobs skipped on this branch.

## N0/N4/N8 worker implementation (GREEN pending)
- Provider configuration absence classified explicitly; registration options require both sending and client config presence. No allowlist change. Per-device rejection now reaches sanitized dispatch recovery, uncertain submissions terminal, stale attempts suppressed, throttle reason preserved.
- Projection failure after eight retries terminal failed; future-issued homework deferred to school-local midnight. Worker-only aggregate GET /internal/dispatch reports heartbeat, projection lag/errors, queue states/claims, eligible devices, per-channel outcomes and sanitized failure classes; degraded thresholds: >6m heartbeat, >4m projection lag, >10m due job or >100 due jobs, missing provider/device, projection/worker errors. No retired admin queue reinstated. HTTP POST remains compatible; response status field is processed/degraded (not provider delivery proof).
- Health tests pending; no raw credential access, linked writes or real provider send.

## N0/N4/N8 additional regressions
- Added local rollback probes for invalid installation removal, stale guard rejection, 429-style controlled retry with preserved reason/backoff, and protected aggregate worker health with missing provider config. Added dispatch smoke to domain CI. Tests are unverified until run; direct SQL probes do not prove external transport.

## N1/N2 regression-first
- Added six actual API mutation/projection/inbox tests for class event lifecycle, school news, school-day closure/reset, homework assignment/change, first homework mark/correction and first activity mark.
- Local-only evidence records source events and recipient notices without private payloads. Runtime RED pending; no N1/N2 producer code included in this commit.

## N7 — refresh implementation (GREEN pending)
- Real authenticated Chromium/WebKit inbox test: committed teacher message -> dispatch -> recipient notice -> opaque SW wake signal -> visible row within 5 seconds -> tap actual thread -> read state persisted. Arabic/German and 320/393/430px screenshots. No fake API or provider delivery claim. Chromium RED confirmed on wake (real projected notice row absent within five seconds). Web list now subscribes to both change/wake signals, foreground/online/visibility and 25-second polling; 150ms coalescing, retain authorized content on refresh error, reset local state on actor/session/persona switch. Android list observes push revision, resume and polling; read actions signal count refresh. Pagination preservation and device instrumentation remain outstanding.

## Exact-head bbc549 evidence and scope correction
- Run 48147458146 static passed. Domain 147765191458: contracts, school, policy, academics and finance green; communication 14 passed / 1 failed. New no-device, eligible-device, exhausted-lease/uncertain probes and five of six new coverage cases passed. Class-event negative teacher test used teacher-other, whom earlier onboarding and direct-staff suites explicitly assign to Apple. Corrected fixture assertion to follow actual read permission and separately assert dual-role teacher persona is excluded while its linked guardian persona receives exactly one notice. No access policy widened. Full event update/withdraw assertions still need execution.
- Vercel metadata-only inspection: production Web Push public/private/subject keys, all five FCM configuration keys, worker secret/DB, prelaunch allowlist, environment and Brevo provider/key/from present. Android and Brevo keys absent in preview; Resend absent. Presence is not configuration validity, cron success or real provider acceptance. No decrypted values requested or changed.
- Native workflow adds explicit PR exact-head checkout for Android build and authenticated journeys; unrelated workflows skipped on this PR.
- Finance named-constraint fix verified GREEN on d1696 and bbc549. A10 isolated regression passed, not production replay.

## N5 — consent and device lifecycle (implementation pending verification)
- Authenticated web and Android home offer a dismissible localized entry into existing notification preferences, scoped to account/persona on this installation, only when sending configuration exists; no automatic OS prompt. iPhone Safari Add to Home Screen instructions, missing-config state and account-keyed preferences.
- Web provider-key mismatch no longer unsubscribes during settings preparation; rotation only on explicit enable; epoch checks before/after subscribe/bind and serialized guard writes prevent late account-switch writes. Android checks binding epoch and OS permission before persisting a returned guard.
- Needs exact-head permission/lifecycle tests, including two accounts/two installations, denied/revoked/rotation and offline behavior. No physical consent claimed.

## N3 — explicit timetable command coverage (pending CI)
- Timetable creation and recurring/one-off/future edits and cancellation now emit typed transactional events after existing locks, validation and revision checks. Exact no-op saves/cancellations return existing revision; no events for purely past schedule ranges.
- Current-revision projection includes linked children enrolled on affected date and currently eligible assigned/delegated teachers, deterministic chunked targets, old/new scopes on move, generic notice title, authorized child/week navigation on both clients. Conservative supersession of previous revision; separate dated changes on same recurring slot require further review.
- Added real authorized save → outbox → projection → class/teacher positive and unrelated guardian negative → cancellation → idempotency/no-op regression. Runtime not yet verified.
- Indirect timetable changes from staff revocation/assignment trimming, full producer matrix and cross-role tests remain to audit.

- d907f55 run 48148790985 / domain 147770158122: class-event test progressed to dual-role guardian assertion; earlier qa/policy/privacy.test.ts deliberately revokes that actor's approved family link. Corrected to require zero when current resource read denies, one only if still authorized. Teacher persona negative passed; other coverage tests remained green. Native exact-head Android build (147769955497) passed; authenticated journeys still running at this checkpoint.

## N6 — durable school reminders (implementation, not yet tested)
- Proposed defaults: timed exams/events 24h absolute lead; date-only exams/homework/all-day events previous local day 09:00; configurable internal per-kind policy, default enabled for academic types, events require explicit important-event opt-in. No historical backfill, 10-minute minimum lead after publication, six-hour bounded catch-up and no reminder after start/deadline. Existing invoice reminder policy unchanged.
- Additive persisted event opt-in with backward-compatible writer overload; localized Web/Android editor; scheduled work keyed by source/revision, currentness check at materialization and send, distinct immediate/reminder keys and chunked child targets. Old versions cancelled and notices superseded. No production migration or send.
- A13 controlled-clock/runtime verification pending. Android timetable external resource parser now permits dated optional-child target.

- a50a810 run 48150594758: static GREEN; domain/Chromium/WebKit and native journeys stopped before API tests on SQLSTATE 42601 applying timetable migration 20261208193500. Replaced bare date alias with explicit affected_day, added stale projector guard and safe statement-index/grammar-token diagnostics; exact syntax cause still pending confirmation. No test skipped or production change.

- Added API-to-reminder controlled clock rollback probes for homework and important event, date-only 09:00, Europe/Berlin DST date/timed math, early/duplicate/expired, scoped recipient counts, rescheduling and withdrawal, optional event exclusion. No external send. Exact runtime pending.

## N3/N0 — bounded fan-out continuation
- Existing exam/result projection no longer truncates at 50 destinations: deterministic chunks preserve the original first-chunk key. Device set freezes on first enumeration; each pass still processes at most 12 devices, ordered by attempts. Progress batches do not consume the failure budget, total claims remain observable; per-device retry exhaustion bounded. New registrations do not receive old in-flight pushes.
- Added rollback-only 85-device test helper using actual claim/submission/completion functions and controlled accepted outcomes. Chat domain regression now invokes it and asserts all 85 attempts complete in eight claims/seven continuations; runtime verification pending; no actual provider send.

## Phase and gate status
| Phase | State |
| --- | --- |
| N0 | IN PROGRESS — regression tests added, runtime unverified |
| N1 | Partial GREEN — news/day passed; event lifecycle retest pending |
| N2 | Initial homework/activity coverage GREEN; broader gates pending |
| N3 | Timetable command coverage implemented; full matrix and tests pending |
| N4 | Config metadata checked; provider classification and tests pending CI |
| N5 | Onboarding and binding safeguards implemented; tests pending |
| N6 | Scheduled reminders implemented; controlled-clock tests pending |
| N7 | Regression test added — NOT RUN |
| N8 | Protected health / bounded worker recovery implemented; CI pending |
| N9 | NOT STARTED |

A01–A07 NOT RUN; A08 automated PASS at 9cd7546 (RED 472451f → GREEN 9cd7546); A10 invoice RED 42702, GREEN pending; A09, A11–A17 NOT RUN; A18 physical iPhone PWA/Android NOT RUN. No acceptance gate claimed passed.

## Latest consolidated verification checkpoint (supersedes earlier provisional status)

- **Verified candidate**: `bb38241a498ca52a04cde785bd4c6a68eb4c4119`. Official performance run [48153563768](https://github.com/ahmedmohameda7222-ship-it/Madrasty-el-arabia/actions/runs/48153563768): domain job 147786987608 **155 passed, zero failed** (93 contracts, 15 school, 11 policy, 17 academics, 17 communication, 1 finance, 1 dispatch), static 147786987259, Chromium 147786987890 and WebKit 147786986880 successful. Native run [48153563687](https://github.com/ahmedmohameda7222-ship-it/Madrasty-el-arabia/actions/runs/48153563687): Android build 147786782895 successful; authenticated 320/390 journeys still running at this recorded checkpoint. Unrelated skipped readiness/production/reference jobs are not acceptance evidence.
- Verified at this SHA: named conflict fixes, no-device terminal/readable notice, controlled eligible SQL submission, invalid installation and throttling, stale guard, exhausted and uncertain lease, frozen 85-device fan-out in eight claims, class publication lifecycle, school-wide publication, school-day reset, homework assignment/update and zero/correction, initial activity zero, explicit timetable cancellation, academic/event reminder scheduling and controlled DST/expiry, worker health denial/degraded status. Actual Web notification refresh and Arabic/German browser layouts tested by dedicated spec; existing navigation suites remain.
- Earlier native 390dp run 48151330746/job 147778937937 failed calendar editor IME-hidden wait. Native rerun is still evidence-required; previous failures are not erased by green compilation.
- Descendant changes after verified SHA: extracted actual push submission orchestration and tested controlled transport outcomes/HTTP classifiers; Android data-only HIGH priority for time-sensitive user-visible notices, not a delivery guarantee. Added exam announcement/reschedule/reminder and real exam result/evaluation/activity correction plus authorized context assertions. Added rollback-only real two-account/two-installation binding test, rotation/revocation and missing-provider API assertions. These descendant changes require exact-head CI.
- Full producer inventory and indirect timetable/staff change audit, complete per-event/per-persona/per-platform assertions, native notification-specific screenshot/interaction coverage, controlled upgrade-from-deployed-schema check and independent reviewer remain incomplete. Physical devices and provider acceptance remain unverified. No production operation has been performed.

| Gate | Latest verified evidence or outstanding requirement |
| --- | --- |
| A01 | PARTIAL: actual school-wide in-app projection; eligible push tested separately, not every event/platform. |
| A02 | PASS on bb38241: class event positive/negative scope. |
| A03 | PARTIAL: actual draft/update/withdrawal, calendar closure/reset and timetable add/single cancel passed; indirect staffing/series change cases not exhausted. |
| A04 | PARTIAL: existing exam domain behavior passed; added end-to-end notification assertions and supersession migration awaiting exact-head results. |
| A05 | PASS on bb38241: actual assignment, due-date update, first zero grade and correction. New child-context assertions awaiting rerun. |
| A06 | PARTIAL: first activity mark passed; new activity/evaluation correction projection assertions awaiting CI. |
| A07 | PARTIAL: existing attendance, finance, broadcast/chat domain regressions passed; complete notification-specific producer matrix outstanding. |
| A08 | PASS on bb38241: real message, terminal no_eligible_device, readable inbox. |
| A09 | PARTIAL: actual SQL claim/attempt/completion and 85-device rollback probe passed; new controlled transport orchestration awaiting CI; no real provider acceptance. |
| A10 | PASS on bb38241: conflict-safe push and future invoice reminder regressions. |
| A11 | PARTIAL: unrelated class/guardian, revoked-link persona and payer isolation checks passed; new lifecycle checks awaiting CI; complete race/transfer matrix outstanding. |
| A12 | PARTIAL: bounded retry/expiry, throttling, uncertain and multi-device fan-out SQL probes passed; controlled transport classifier tests awaiting CI. |
| A13 | PARTIAL: homework/event early/due/duplicate/expiry/reschedule/withdrawal/DST passed; exam reminder and revoked-at-due coverage need confirmation. |
| A14 | PARTIAL: Chromium/WebKit refresh and navigation passed; native notification-specific acceptance and screenshots remain incomplete. |
| A15 | PARTIAL: onboarding and client guard implementation built; actual binding probe added, awaiting CI; OS permission and installed-device behavior not proven. |
| A16 | PASS on bb38241 for protected worker health/degraded configuration and sanitized aggregate fields; real cron/provider validation outstanding. |
| A17 | NOT COMPLETE: final candidate differs from verified SHA, native journeys pending, independent review unavailable. |
| A18 | NOT RUN: owner physical iPhone PWA and Android evidence required. |

### Android notification-specific acceptance
- bb38241 native 320/390 authenticated journeys both completed successfully (run 48153563687; jobs 147786783448/147786783557). Prior IME timeout did not reproduce on that candidate. No unrelated native test removed.
- Added real exam publication-to-worker fixture, dedicated eleventh authenticated native journey with actual bell/list/child selection/navigation, Kinder ownership and back, read state, opaque wake + real API read refresh, account switch denial, and Arabic/German light/dark screenshots. Exact test-name/count gate expanded from ten to eleven. Physical delivery not simulated; runtime evidence pending.

The branch is not release-ready solely from the preceding passing run. Re-evaluate the exact candidate, do not mark a skipped gate as passing, do not merge without the owner's separate approval. See [operational runbook](./notification-reliability-operations.md).

### Verification 6de3983
- Native run 48156493012: Android build and both 320/390 authenticated journeys GREEN, including new eleventh inbox/child navigation test. Chromium, WebKit and static GREEN on performance run 48156493074. Domain job 147797361297: 19/20 communication tests passed; lifecycle missing X-School-Persona on authenticated PUT, which requireActor rejects before session/config validation. Corrected test headers, retained explicit missing-persona denial and wrong-session denial, added DELETE assertion. No authorization change. Retest required.

### N3 indirect timetable audit
- Existing trim_assignment_slots trigger cancels or trims weekly_slot on assignment shortening/revocation (including staff grant revocation) without passing through explicit timetable command. New nested trigger writes same typed cancellation outbox event only for future material changes in active school year with actual actor context; no duplicate for direct edits. Recipient resolution for this origin uses current assigned class teachers, not a revoked teacher. Existing parent roster/date checks retained. Regression appended to actual assignment/timetable API flow, pending CI. Background actorless changes and substitute-only staff index changes remain separate policy limitations.

### Accelerated batch checkpoint — 2026-12-08
- Source: verified ZIP README_FIRST/IMPLEMENT_NOW, acceptance and producer matrices; 9 manifest hashes verified. Exact live PR head `90355b847d1b667f6d7c6822c3a63ccf68d2522b` remains draft. Performance run 48164814592: domain 147826874482 (161 tests), static 147826874617, WebKit 147826873938 passed; Chromium 147826874475 failed. Native run 48164814605: Android build and 320/390 authenticated journeys passed; both downloaded XML reports show 11 tests, 0 failures/errors/skips, including notification-specific navigation. Arabic/German light/dark screenshots inspected. Unrelated skipped jobs not counted.
- Chromium artifact shows correct Arabic thread route but loading state; no completed matching detail GET in captured log tail, unlike German. No trace ZIP. Supplied readiness patch not runtime-proven; original assertion unchanged. Root cause remains open.
- Detached candidate: actual dated override revision captured transactionally and typed optional outbox fields preserve legacy compatibility; additive currentness migration preserves independent dated notices, invalidates same-date revision and removed dates, and reconciles prior slot on future split. Regression covers two pending dated cancellations, third date, same-date replacement, future truncation, series cancellation and scope. No linked migration executed.
- Added real school-wide event and class-event rollback-only push attempts; arrival projection/target/outsider coverage extends existing actual API journey. These tests are UNRUN; synthetic accepted attempt is not real provider acceptance.
- Local runtime unavailable (Git remote DNS resolution failed; no pnpm, Docker, PostgreSQL or repository checkout). No RED/GREEN claimed. Detached source only, no branch push, no final CI. Remaining: Chromium runtime diagnosis; substitute/staff transitions; remaining producer, authorization/race, reminder, finance and upgrade coverage; final integrated verification and review. A18 physical devices/provider acceptance outstanding. Not merge-ready.

- Additional detached source coverage: existing finance flow now asserts the real approved fee-stop's requester-only notice, idempotent retry, and partial-refund reversal payer-only notice. Operational runbook now distinguishes accepted, uncertain/in-flight, stale, expired, eligible/retryable and unknown/ineligible work without calling dispatch or changing records. Runtime not executed; no additional acceptance gate closed.

### Continuation: substitute scope and Chromium diagnostics
- Added typed substitute-origin payload fields and an additive trigger/currentness migration for actual future teaching occurrences, including override assignment, cancellation, delegate capability, active year and revocation. No actorless event, no public grant. Actual add/deactivate regression compares guardian timetable teacher/substitute state; asserts unrelated scope, retry, irrelevant capability, absent/cancelled date. Existing assignment trimming remains separate. Current supported substitute writes are add and revoke; unsupported direct maintenance edits are not promoted to application operations.
- Ruling: no local Chromium runtime; retain original five-second post-route conversation assertion and add actual message assertion, scoped request lifecycle logging and failure-only trace capture. Do not claim the supplied longer readiness wait as a fix. Risk: original race can still fail, but the next isolated CI provides decisive trace and network evidence instead of hiding it.
- All added regression tests remain unexecuted locally; source review only. No linked operation.

- Added dedicated local-only guardian-race principal (not globally seeded), approved/revoked via actual guardian-link APIs. Tests assert projected homework detail/context denied after revocation, actual SQL delivery eligibility/start denied with a synthetic installation, retained household scope, revoked-at-due and disabled reminder policy. Existing controlled accepted submission before revocation is rollback-only, not provider acceptance or a persistent OS device.
- Added actual unapproved/approved absence/correction/read-count/outsider regressions in the separate fixture class; added old/new class/date exam projection and due-reminder assertions to the existing dated transfer. All new runtime checks pending official isolated CI.

- Added separate hosted-only notification-upgrade job, pinned to exact PR SHA and Supabase CLI. It starts the supplied base schema in a separate worktree, seeds synthetic identities and a legacy event with the actual old projector, snapshots existing accounts/children/links/outbox/notice/read/projection/jobs, verifies historic migration byte equality and local container/loopback identity, applies only new migrations using local migration-up, verifies preserved rows/ACL/index and old payload/read/open/outsider behavior, and runs focused actual new event/timetable regressions. No live database, deploy or provider call. New job pending execution.

### Integrated source-review handoff
- Final candidate prepared as one fast-forward commit on the original PR head. Historic migrations preserved; isolated upgrade gate added. New tests and migrations require hosted execution because local dependencies/runner are unavailable. A01–A17 must not be marked green from source inspection; previous baseline results are not candidate results. Chromium remains a diagnostic gate, not a confirmed correction. A18 still requires physical-device/provider acceptance. No independent reviewer was available in this chat; source self-review is not an independent approval.
- Conditional substitute payload validation added with backward-compatible series, single-occurrence and assignment payload coverage. No public API or generated mobile schema changes.

### Exact candidate d14d9b1: hosted failure diagnosis
- Performance run 48182913057: static 147890328779 passed (54 static checks, 132 QA sources parsed, typecheck/web build); isolated upgrade 147890328437 passed (legacy history and 2 focused tests). Full domain 147890328937: 166/167 passed; all 25 communication tests green, including distinct occurrence, substitute and revocation tests. Existing exam-room calendar test failed because the new transfer case created Berry's FIQH assignment with a different idempotency key from the existing later test. Corrected transfer case to reuse the byte-identical shared assignment command/key, not skip or weaken the existing conflict guard.
- WebKit 147890328945: 35 existing browser cases passed; German notification passed, Arabic failed. Trace artifact 16228791216 proves correct route and actual detail GET issued, but pending at teardown (no response observed, not a 401/403/404 or known app rejection). German GET returned 200; server log reports 516ms including 441ms development compile. No evidence yet of a completed Arabic response; possible cold readiness issue, not established product latency. Apply the owner-supplied response-aware diagnostic: real GET armed before tap, 20s bounded response, 200 required, 5s fresh inbox/render and exact message/read assertions retained. If the request hangs again, investigate lifecycle rather than extend wait. Do not mark the original latency gate green merely from the diagnostic.
- No production operations. No independent reviewer or physical installed-device/provider evidence.

### Follow-up on green f956a44 (A12/A14/A15)
- Prior exact-head eight required jobs and 167 domain tests passed; the PR comment records that historical evidence. This batch adds the previously disclosed missing controlled evidence, not a notification redesign.
- A12: a real committed exam supplies email and push jobs; two restricted delivery worker backends hold overlapping transactions, claim distinct oldest available work with row locks and prove rollback preserves queue identity. Other synthetic queue rows are locked (not changed) during the probe; no provider call.
- A15: run actual browser push client functions with controlled permission, IndexedDB, localStorage and transport, including denied, explicit gesture, offline failure, online recovery and account isolation. This is not real OS permission/display/provider evidence.
- A14: real compiled Next production application on the existing disposable HTTPS and verified DB TLS harness; both browsers and locales, real authorized GET and message content, same fresh-inbox/render assertions, timing broken into notice GET/PATCH/thread/messages. Ruling: add a provisional 5-second cold production tap-to-content diagnostic gate, not a user-approved SLA; if it fails diagnose actual production trace, never hide it by extending the dev response window. No prewarming or authorization shortcut. No change to production behavior before diagnosis.
- Local preflight remains unavailable (no checkout, dependencies, Docker/Postgres; DNS failure). All additions pending hosted verification. No deployment, linked migration, recovery/replay, external send or merge; A18 and independent review remain owner-dependent.

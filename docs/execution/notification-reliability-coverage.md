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

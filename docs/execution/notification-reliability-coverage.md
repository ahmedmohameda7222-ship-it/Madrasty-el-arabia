# Notification reliability & coverage execution ledger

- Specification: Madrasty_Notification_Audit_and_Implementation.md (2026-12-08, N0–N9 / A01–A18).
- Verified base: `87bd03b43eea029c67f1f4abe7ef3766244c02e5`; PR #41 merged into this SHA; main unchanged at start.
- Branch: `fix/notification-reliability-coverage`.
- Safety: linked Supabase read-only; no replay, migration application, deployment, provider send or merge authorized.
- Superpowers loaded: executing-plans, systematic-debugging, test-driven-development, using-git-worktrees, requesting-code-review, verification-before-completion, finishing-a-development-branch.
- Ruling: GitHub connector branch is the isolated change workspace; local checkout unavailable (DNS failure), PostgreSQL/Docker/pnpm not present in the chat sandbox. Use official isolated GitHub Actions QA stack for executable regressions; no production writes. No independent reviewer dispatched.

## N0 — in progress (not verified)
- F07: live `app.delivery_push_devices(uuid,uuid)` returns OUT column installation_id and uses `ON CONFLICT(job_id,installation_id)`. Confirmed PK `push_delivery_attempt_pkey PRIMARY KEY (job_id,installation_id)`. Isolated RED confirmed: run 48140133834 / job 147739183236, queued instead of suppressed. Named constraint migration added; GREEN pending.
- F08: live `app.refresh_invoice_reminders(uuid,uuid)` declares milestone and uses `ON CONFLICT(invoice_id,milestone)`. Confirmed PK `invoice_reminder_pkey PRIMARY KEY (invoice_id,milestone)`. Runtime reproduction pending.
- Regression-first changes: local-only QA evidence helper, actual authorized teacher message -> dispatch -> push no-device terminal and readable in-app notice; actual authorized future invoice -> rollback-only direct function probe -> actual dispatch and payer-only notification assertion. No final notice manually inserted.
- Tests: NOT RUN locally. Isolated domain RED observed (A08 queued instead of suppressed); contracts, school, policy and academics passed; static, Chromium and WebKit passed on PR merge ref, not exact HEAD. Finance not reached. Subsequent CI checks exact branch SHA and runs all domain suites even if one fails. Existing finance/communication assertions retained.
- Next: inspect exact-head CI and diagnose focused failures; add new migration only after reproduction. Investigate delivery rejection accounting, bounded retries, lease recovery and provider failures.

- Follow-up: shared synthetic thread state contaminated unread-count baseline after the RED assertion interrupted the first chat test; explicitly establish a read, unarchived thread before measuring the delta (all original assertions retained). Verify next run.
- F08 remains unchanged pending isolated runtime reproduction. Live function definition rechecked read-only.
- No production writes or deployments performed.

- Added rollback-only direct SQL probes for an eligible synthetic installation on the real chat-generated job, duplicate submission guard, expired exhausted lease and uncertain delivery. Controlled SQL outcomes only; NOT real provider delivery. Runtime checks pending.

## N1/N2 regression-first
- Added six actual API mutation/projection/inbox tests for class event lifecycle, school news, school-day closure/reset, homework assignment/change, first homework mark/correction and first activity mark.
- Local-only evidence records source events and recipient notices without private payloads. Runtime RED pending; no N1/N2 producer code included in this commit.

## N7 regression-first
- Real authenticated Chromium/WebKit inbox test: committed teacher message -> dispatch -> recipient notice -> opaque SW wake signal -> visible row within 5 seconds -> tap actual thread -> read state persisted. Arabic/German and 320/393/430px screenshots. No fake API or provider delivery claim. RED pending.

## Phase and gate status
| Phase | State |
| --- | --- |
| N0 | IN PROGRESS — regression tests added, runtime unverified |
| N1 | Regression tests added — NOT RUN |
| N2 | Regression tests added — NOT RUN |
| N3 | NOT STARTED |
| N4 | NOT STARTED |
| N5 | NOT STARTED |
| N6 | NOT STARTED |
| N7 | Regression test added — NOT RUN |
| N8 | NOT STARTED |
| N9 | NOT STARTED |

A01–A07 NOT RUN; A08 FAIL (RED observed); A10 invoice assertion NOT RUN; A09, A11–A17 NOT RUN; A18 physical iPhone PWA/Android NOT RUN. No acceptance gate claimed passed.

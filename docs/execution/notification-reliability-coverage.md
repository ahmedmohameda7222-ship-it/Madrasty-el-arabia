# Notification reliability & coverage execution ledger

- Specification: Madrasty_Notification_Audit_and_Implementation.md (2026-12-08, N0–N9 / A01–A18).
- Verified base: `87bd03b43eea029c67f1f4abe7ef3766244c02e5`; PR #41 merged into this SHA; main unchanged at start.
- Branch: `fix/notification-reliability-coverage`.
- Safety: linked Supabase read-only; no replay, migration application, deployment, provider send or merge authorized.
- Superpowers loaded: executing-plans, systematic-debugging, test-driven-development, using-git-worktrees, requesting-code-review, verification-before-completion, finishing-a-development-branch.
- Ruling: GitHub connector branch is the isolated change workspace; local checkout unavailable (DNS failure), PostgreSQL/Docker/pnpm not present in the chat sandbox. Use official isolated GitHub Actions QA stack for executable regressions; no production writes. No independent reviewer dispatched.

## N0 — in progress (not verified)
- F07: live `app.delivery_push_devices(uuid,uuid)` returns OUT column installation_id and uses `ON CONFLICT(job_id,installation_id)`. Confirmed PK `push_delivery_attempt_pkey PRIMARY KEY (job_id,installation_id)`. Runtime reproduction pending.
- F08: live `app.refresh_invoice_reminders(uuid,uuid)` declares milestone and uses `ON CONFLICT(invoice_id,milestone)`. Confirmed PK `invoice_reminder_pkey PRIMARY KEY (invoice_id,milestone)`. Runtime reproduction pending.
- Regression-first changes: local-only QA evidence helper, actual authorized teacher message -> dispatch -> push no-device terminal and readable in-app notice; actual authorized future invoice -> rollback-only direct function probe -> actual dispatch and payer-only notification assertion. No final notice manually inserted.
- Tests: NOT RUN locally. CI must demonstrate RED before production function changes. Existing finance/communication assertions retained.
- Next: inspect exact-head CI and diagnose focused failures; add new migration only after reproduction. Investigate delivery rejection accounting, bounded retries, lease recovery and provider failures.

## Phase and gate status
| Phase | State |
| --- | --- |
| N0 | IN PROGRESS — regression tests added, runtime unverified |
| N1 | NOT STARTED |
| N2 | NOT STARTED |
| N3 | NOT STARTED |
| N4 | NOT STARTED |
| N5 | NOT STARTED |
| N6 | NOT STARTED |
| N7 | NOT STARTED |
| N8 | NOT STARTED |
| N9 | NOT STARTED |

A01–A07 NOT RUN; A08 and A10 regression assertions added, NOT RUN; A09, A11–A17 NOT RUN; A18 physical iPhone PWA/Android NOT RUN. No acceptance gate claimed passed.

# Notification reliability: release, observation and recovery

**This is a review-only runbook, not authorization to execute a live change.** No production migration, deployment, cron modification, provider send, queue mutation or historical replay was performed during this implementation. Approve each separately.

## Release preconditions
- Freeze the reviewed candidate SHA; confirm official contract/domain, clean ordered migration, Chromium, WebKit and Android checks on that exact SHA. Distinguish device/emulator, controlled transport, provider acceptance and actual OS display/open. Record all outstanding gates and independent review status.
- Check current linked migration history and function definitions against the reviewed additive migrations, including upgrade from the deployed baseline, before touching the linked database. Confirm backup/PITR availability and a tested recovery route. Do not copy production personal data into QA.
- Confirm environment/provider configuration presence and consistency without printing values, worker authorization and schedule, allowed recipients and school timezone. Never disable prelaunch recipient restrictions to make a smoke test pass.
- Capture aggregate baseline (projection state/error, queue state/channel and oldest age, attempts/claims, eligible device coverage, reminder state) read-only. Distinguish preexisting backlog from newly generated events.

## Deployment sequence (separate approval required)
1. Arrange a controlled change window. If needed, pause the existing worker using the authorized operational mechanism; verify that no submission is in flight before proceeding. Never interrupt uncertain provider submissions and then retry them blindly.
2. Apply reviewed additive migrations in dependency order. Verify their actual success and compatibility with the deployed application. New publication/projector contracts must be deployed together; do not assume partially updated clients and workers can interpret new target kinds.
3. Deploy the reviewed application and worker version. Verify schema compatibility, authenticated list/open/read and protected worker health. Resume the worker only after code/schema match and historical-work handling is reviewed. Do not invoke dispatch blindly against a large existing backlog.
4. With explicit permission, perform a small smoke using approved test identities and already consented installations: one class-scoped event, one homework, one exam result and one direct message; verify recipients, outbox/projection counts, job outcome, no duplicate, correct child destination, mark/read and badge. Provider acceptance does not imply OS display. No unauthorized family receives a test.
5. Check authenticated iPhone installed PWA and physical Android foreground/background/locked, grant/deny, account switch and opt-out; record OS/app version, observed display and actual tap behavior separately.

## Monitoring
Use the existing worker-secret-protected GET /api/v1/internal/dispatch health response. Do not expose the worker secret or raw device tokens. Investigate degraded status, heartbeat older than 6 minutes, projection lag above 4 minutes, due delivery older than 10 minutes or over 100 due jobs, zero eligible devices, missing provider configuration, projection/worker errors. Check whether a legitimate school closure or lack of opt-in accounts explains zero devices. Track trend rather than treating HTTP 200 as proof of delivery. Keep sanitized aggregate error keys only; never export names, email addresses, endpoint URLs, subscription keys, message bodies, grades or financial amounts.

## Backlog recovery (separate approval required)
- No mass replay: the original audit identified old academic history (72 exams, 426 result notifications). Existing historical records and failed jobs remain untouched. Take read-only aggregate inventory and a dry-run list of candidate counts, current revision, age, event type, recipient persona and eligibility; do not include recipient names in shared logs.
- Confirm each candidate still has a current authoritative event, active account, current approved child link/enrollment or staff assignment, payer/thread scope, current session/persona and eligible installation. Cancel/leave stale or expired reminders; do not enqueue deleted, withdrawn, superseded or draft items.
- For previously attempted jobs inspect terminal and per-device attempt history. Never retry accepted or uncertain outcomes automatically. Only explicitly approved, current, safely retryable, unsubmitted work qualifies for a bounded recovery batch. Preserve original logical keys and idempotency; do not generate new keys to bypass deduplication.
- Review dry-run counts, maximum batch size, rate/backoff and affected cohorts with owner. Execute only after explicit approval and verify aggregate outcomes before another batch. No direct SQL mass reset or indiscriminate replay.

## Rollback
Stop new dispatch if authorized and necessary to prevent further unintended sends. Preserve audit/outbox, notices, job/attempt and reminder histories; never delete already delivered records to pretend a send did not happen. Restore a compatible reviewed code/worker version only after checking migration compatibility. Prefer a forward corrective migration over destructive down-migration. Reconcile all in-flight/uncertain attempts before resuming; never resend an unknown submission. Document exact SHA, schema state, affected scope, evidence and recovery approval.

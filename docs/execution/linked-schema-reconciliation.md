# PR43 — linked database reconciliation (read-only audit, 2026-12-10)

Candidate application and migration tree: 51b576e3d3e9311ca47a39eb728e346a0bc2253c.
Linked development project: ycsyghyigkadtugluugm, PostgreSQL 17.12.
The latest READY production deployment is main 9c98839be2498774dc1eba30442aa1c37c65c34b (#42), Vercel dpl_8TqSFfAfE1hA8AsUaZe1SiCM1vRH.
No linked DDL, data writes, cron changes, sends, or migration-ledger edits were performed.

## Migration history

99 tracked migrations, 75 linked, 24 pending by name. 13 recorded version aliases (repository -> linked), not new migrations:

| Name | Repository version | Linked version |
|---|---|---|
| open_direct_school_messaging | 20261125041000 | 20261125062539 |
| communication_calendar | 20261125043000 | 20261125062541 |
| read_all_communication_notices | 20261125043500 | 20261125062543 |
| direct_thread_lookup | 20261125044000 | 20261125062545 |
| fix_event_insert_record | 20261125044500 | 20261125062546 |
| family_management | 20261125220000 | 20261126125411 |
| finance_single_payer_receipt | 20261127210000 | 20261127205533 |
| finance_invoice_corrections | 20261127210100 | 20261127205536 |
| finance_receipt_refunds | 20261127210200 | 20261127205539 |
| finance_unified_ledger | 20261127210300 | 20261127205541 |
| finance_refunded_queue | 20261127210400 | 20261127205543 |
| unified_account_profile | 20261206230400 | 20261207041858 |
| exam_room_booking | 20261207060200 | 20261207073942 |

No unmapped linked migration names. Do not replay aliases or edit historical migration files. The 24 pending migrations are the 13 notification migrations (20261208193000–20261208200100), 8 PR43 migrations (20261209000100–20261209000800), and 3 performance migrations (20261210000100–20261210000300). Preserve repository ordering; use the approved migration mechanism only after deployment compatibility and delivery safeguards are verified.

## Effective schema fingerprints

Compared read-only catalog fingerprints on linked Postgres with a fresh isolated PGlite replay through 20261207060200 (75 files). Matched all 423 app function definitions (body, argument defaults, security definer, volatility, strictness, parallel flags, config, scoped execute privileges), 125 relations including RLS flags, 303 indexes, 51 policies, 48 triggers, 89 scoped relation ACL rows, 876 non-NOT-NULL constraints, 982 structural columns, and 236 column defaults. PGlite PG18 represents 760 NOT NULL constraints separately; compare NOT NULL at the column level and exclude pg_constraint.contype='n'. Normalize PGlite's extensions.gen_random_uuid() default to the linked PG17 built-in gen_random_uuid(). This is effective app-schema parity, not a byte-for-byte provider schema or migration-ledger identity assertion.

## Replays and populated upgrade

Fresh 75/75 and 99/99 migration replays passed in disposable PGlite. The populated upgrade probe at qa/readiness/isolated-postgres/linked-baseline-upgrade.mjs passed all 24 pending migrations in order. It seeds real legacy authorization sessions, family links, enrollments, assigned and foreign threads, automatic invoice, cash/bank/prior-month receipts, void and verified refund; compares 14 historical record sets including invoices, ledger, outbox, contacts and chat; verifies root/ordinary admin capability boundaries and guardian denial, preserves assigned thread and historical foreign thread while denying its access, and checks current-month reporting parity (cash 750 minor units, bank 500). No added outbox events on migration. Test execution uses a disposable copy of the isolated baseline, never a linked database. PostgreSQL hosted notification-upgrade and admin-workflows-upgrade also passed on 51b576e; full linked compatibility remains unverified.

## P10 — Index and advisor review

Read-only EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) on linked data:

| Predicate | Plan | Rows | Buffer hits / reads | Execution |
|---|---|---:|---:|---:|
| Current receipt month, void exclusion | finance_receipt seq scan + receipt_void_once index-only scan | 9 | 12 / 0 | 1.424 ms |
| Enrollment by student | enrollment_student_id_year_id_daterange_excl GiST | 1 | 30 / 0 | 12.336 ms |
| Effective fee payer by student | fee_payer_effective_idx composite index | 1 | 5 / 0 | 2.618 ms |
| Due delivery jobs | seq scan/sort of 33-row queue | 8 | 10 / 0 | 7.12 ms |

Existing family person, attendance sheet/child, invoice period/queue and delivery_due_idx coverage inspected. Linked tables are small (44 students, 42 enrollments, 44 child links, 97 invoices, 57 receipts, 96 postings, 33 delivery jobs, 480 attendance rows). No index is justified by these plans; a sequential scan on a tiny relation is not evidence that an index is missing. No index additions/removals or statistics resets. See directory-performance-evidence.md for populated directory plans and the main ledger for the finance query projection. These are SQL execution times, not end-to-end UI latency.

Supabase advisors returned security INFO rls_enabled_no_policy and WARN auth_leaked_password_protection; performance INFO unindexed_foreign_keys, no_primary_key, unused_index and WARN multiple_permissive_policies. Advisor classes, not proof of six individual affected objects. Review specific metadata and authentication policy separately; do not make blanket changes to indexes or RLS to silence advisors. No critical/error advisor class was returned.

## P14 release blocker: active external-delivery path

The latest READY deployment is already #42 main, but its 13 notification migrations are absent. Linked dispatch cron is active every 2 minutes and recorded 60 failures (HTTP 500 category) in the preceding 2 hours; media cleanup succeeded twice. Delivery job aggregate: 8 queued push, 6 suppressed push, 7 delivered email, 12 suppressed email. One active push installation exists. Notification projections: 1 pending, 58 projected, 38 ignored; 6 unprojected invitation.dispatch_requested events. These counts do not prove any recipient is approved for external test delivery or establish the cause of HTTP 500.

Do not apply pending migrations merely because disposable replays passed: enabling previously failing dispatch could send queued notifications, and PR43 intentionally changes contact and admin authorization semantics while the old app is deployed. Verify safe deployment ordering and worker compatibility, establish a controlled delivery window with approved synthetic accounts, preserve queued data, then apply only the 24 missing migrations, inspect history/grants and authorized smoke results, and check worker health/no unexpected sends. Linked migration application, live smoke and delivery verification remain OPEN.

## Current exact candidate CI

51b576e: [Performance regression](https://github.com/ahmedmohameda7222-ship-it/Madrasty-el-arabia/actions/runs/48592757659), [Native parity](https://github.com/ahmedmohameda7222-ship-it/Madrasty-el-arabia/actions/runs/48592757764). Native authenticated 320/390, native build, populated acceptance, Chromium and WebKit integration, admin workflows, domain regression, notification upgrade and admin workflows upgrade passed; both production comparisons failed at the same Guardian Settings readiness selector (documented in the main ledger); notification production was still running at this checkpoint. No final P12/P15/F8 acceptance or squash merge is claimed.

### 2026-12-10 — deployment compatibility and delivery audit
Read-only catalog: current deployed main #42 calls record_notification_worker_run(boolean,integer), notification_worker_health(), and recover_delivery_failure(uuid,uuid,text); all three signatures are absent from linked schema. Missing final worker-recording RPC guarantees failure if execution reaches that call. Generic HTTP 500 logs do not establish which call failed or whether earlier sends occurred.

Isolated replay of the 13 missing #42 notification migrations: 449 app functions versus candidate 479. All 285 old restricted-role-exposed RPC signatures preserved argument identity, return type and per-role execute grants (runtime, delivery, invite, media, onboarding). Zero interface differences. This is not a behavior-level old-app/new-schema certification.

Linked read-only queue checks: 8 due queued push jobs, zero matching confirmed unexpired installations by account/persona; six unprojected invitation events correspond to expired/inactive invites, none reserved-domain; one pending invoice.issued event. These observations cannot rule out newly generated deliveries after migration. No verified approved synthetic linked recipient, no external send, no cron pause, no linked writes. Safe behavior-level transition and delivery isolation remain prerequisites to applying the ordered 24 missing migrations.

# Final Parent & Native Experience — execution ledger

Scope: owner-approved Madrasty_Final_Implementation ZIP, 21 decisions, B1–B5. No unrelated audit or framework changes.
Baseline refreshed: `6fa3da75f8985b6ed3e5883ac9759c6d7e2100eb` (newer than planning main f62789b).
Branch: `feat/final-parent-native-experience`. Existing unrelated draft PRs #15, #23, #33 preserved.
Required-check lookup /branches/main/protection returned 403; main branch metadata says protected=false, but merge requirements not confirmed. No merge until mandatory acceptance and actual checks verified.

| Batch | State | Evidence / next action |
|---|---|---|
| B1 | In progress | 01 greeting implemented both platforms; isolated TypeScript greeting test 1/1 and Kotlin 24 hour checks passed (local copies; not full builds). 02/03 one hero and popup identity implemented in both clients; shared web account/session selection and native existing workspace selection. 10 root/manifest/theme meta and native contrast updated. 13 Start preview and standalone feed wired on both clients; authorization and publishing acceptance pending. Local checkout DNS failure; GitHub-only editing. Existing guardian tests updated to assert popup rather than obsolete stacked cards. Actual WebKit/native build not run. |
| B2 | In progress | Header/thread settings, inbox filters, Start feed split, direct camera and private voice/photo send with pause/resume implemented. Archive count, attachment panel and runtime error/retry acceptance still open. |
| B3 | In progress | Parent-only two-tab entry and filters, period/child scope links, total vs partial balance, hide historical issue snapshot in parent presentation, preserve existing payer query and receipts. Invoice-empty scenario not reproduced; no auth or ledger change. Full finance functional tests pending. |
| B4 | In progress | 11 compact day-grouped agenda and 17 subject-grouped homework implemented on both platforms. Timetable, curriculum, attendance, exams and common child selection remain open; grouping/date/runtime acceptance pending. |
| B5 | Pending | Linked Madrasty Supabase project confirmed healthy; read-only information_schema and migration history inspected. Exam and exam_announcement store nullable start time but no duration/room; room master exists. No migration written or applied; transactional validation and synthetic upgrade/fresh tests required. |
| Final gate | Pending | Exact-head functional tests, builds, review, migration and deployment verification. |

Ruling: greeting uses user's device-local clock (not academic scheduling clock); SSR shows neutral greeting until hydration. No fabricated name. Both clients use 05–11, 12–17, 18–04 hour bands.
Physical-device QA: owner after merge. No migrations or deployments performed. No mandatory tests marked PASS.

B1/B2 compile baseline `8737151`: [focused GitHub Actions run 47755859206](https://github.com/ahmedmohameda7222-ship-it/Madrasty-el-arabia/actions/runs/47755859206), web types/build/greeting test and Android debug assembly/focused JVM test PASS. These passes do not cover the current B3 diff or acceptance. No migration or merge.

B3 navigation follow-up: `7a0b202` connects Finanzen to the actual guardian Einstellungen screen on web and native, preserves scoped invoice-list back navigation and legacy family origin, and adds a focused authenticated browser navigation test. Pure navigation helper isolated RED (missing export) → GREEN 2/2 on local copy. Functional browser test and full exact-head builds not yet run; no new API, migration or ledger changes. Ruling: retain the existing two URLs as the two-tab workspace to preserve deep links; no new finance route or duplicate permission check.

B2 archive follow-up: additive account-scoped archive total reuses the badge poll in both shells, compact Android inbox filter, and archive/unarchive/account-isolation regression assertions. No migration or additional periodic requests. Exact-head test/build pending.

B2 interaction follow-up: Web modal attachment sheet and Android Material3 bottom sheet, composer camera/send column separation, localized same-day time, role subtitle, long-press/context menu and native accessible long-click. Voice worklet duplicate-finalize regression on local exact source copy: RED 1/2, GREEN 2/2; native pause-race guard. Runtime permission/media and exact-head compile acceptance pending.

B4 shared child scope: AssessmentScope, Curriculum, AttendanceHistory and Timetable now use the same validated inline child selector as Start/Kinder. Native scope shares the session SchoolNavigation selection via CompositionLocal; revoked IDs fall back only to verified authorized children. Initial detail is dropped after switch or invalid child fallback; staff scopes unchanged. Focused selection regression added; builds/runtime pending.

B4 Wochenplan: compact heading/arrow/date controls, seven-day strip with actual lesson indicators, localized day headings and chronological flat time/lesson rows on both platforms. Existing server week semantics and Admin editor remain unchanged. Day selection filters the visible week; selecting again restores all days. Exact-head build/runtime pending.

B4 attendance: database student/date uniqueness confirmed; existing approved_attendance_counts excludes cancelled, non-teaching and unrecorded rows. Family-only API adds optional period/status and first-page aggregate, excluding future using app.school_today(); existing callers retain all-period behavior. Both clients use aggregate ring and four status counts, automatic valid filters, localized month/day rows and separate pending excuses. Tests added to existing approved attendance scenario. Ruling: denominator includes approved excused absences; numerator present + late, no invented zero percentage for no eligible records. No schema migration. Exact-head test/build pending.

B4 attendance follow-up: preserve explicit period chooser mode even before dates are chosen; month picker defaults to server current month until selection. Accumulated B2–B4 compile and focused local-unit CI requested without unrelated acceptance suites.

CI 47759701548 web failed at FinanceReports.tsx:80 TS1005: guardian-only JSX fragment lacked its closing expression brace. Corrected the exact parse error; new build required. Android job was still running when inspected.

B4 exams: server-authoritative guardian group filter and keyset pagination using school-local date/time, published result priority, official announced date/time, nearest-first upcoming and latest-first results/pending. Both clients use independent group sections and localized schedule; no future-result pending copy. Legacy staff list unchanged; B5 room display pending. Runtime acceptance pending.

B4 curriculum: parent offering projection includes published-only latest actual delivery and next planned undelivered lesson across the complete authorized projection, not the visible first page. Current enrollment defaults first, historical classes remain selectable. Both clients show subject overview cards and actual paginated lesson history. Room/date association pending B5. CI 47759701548 on 03c6b7c Android PASS; web failed FinanceReports JSX missing brace. Latest immutable source ab1953 already contains the closing brace (different file blob), so avoid duplicate fix; exact-head retest required.

B5 exam room implementation candidate: additive nullable migration, official immutable room snapshots, legacy command wrappers, scoped room choices, shared school-calendar lock, known-start conflicts and reciprocal timetable guards. Both clients have room selection and official room display. Extended synthetic results test for authorization, snapshot rename, conflict. NOT applied to linked Supabase; isolated migration and all final gates required. Existing room master has no archive/active flag; all existing room rows are valid options. No local Supabase CLI, so migration version follows repository timestamp convention via GitHub direct commit. Curriculum occurrence resolver remains next.

B5 lesson room resolver: exact offering/class/date plus recorded teaching assignment where available, effective recurring/override timetable, teaching-day and cancellation checks, unique occurrence only; ambiguity/missing room returns null. Both subject overview and lesson history/detail display timetable-derived room and time, no invented actual room or duration. Exam options check uses already granted exam_scope; private exam_writable remains unexposed. Added result/upcoming group assertions. Full B5 migration validation and acceptance pending, not deployed.

CI 47761622203 web TS2345: shared history pagination accepted the narrower guardian status type; staff may also filter cancelled. Narrowed the internal helper to date bounds, cursor and limit; preserves both public contracts and status predicates. Awaiting exact-head verification.

CI 47761622203 disposable stack startup succeeded with migration 20261207060200. The five academic cases failed before any school API, because the focused workflow omitted the existing qa/contracts/fixtures.test.ts bootstrap that creates synthetic Auth accounts. Restored that exact bootstrap; no production auth change. Added curriculum API assertions for no occurrence, unique match, moved room/time, ambiguous duplicate, and cancellation. Rerun tests before migration/merge; no test declared passed from stack startup alone.

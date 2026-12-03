# Admin experience — Home first

**Status:** Design proposal for owner review, 2026-12-03. No implementation authorized by this document. Values are project recipes, not claims of Apple or Google requirements. See 18_DECISIONS.md.

## A01 Home — detailed proposed layout
Source read: apps/web/src/features/school/SchoolHome.tsx, WorkQueues.tsx; apps/android/app/src/main/java/de/madrasty/app/school/SchoolHomeScreen.kt; tab and capability checks. Current sections: greeting, today/profile, notebook task hero, students/classes/teachers, attendance, finance, quick actions, next school day, updates. Keep data order unless usability evidence supports change. 
- Header: date 13/18, greeting 34/41 iOS or 32/40 M3, wrap long name; notification and existing settings/profile action only where source exposes it. No duplicated brand header; accessibility label.
- Hero: original approved notebook asset (verify RoleHero source/asset before change), preserve image composition, proposed blue tonal background #DCE7F5/#293D59; 28–32 corner, 16 inset, no new stock art. Show actual total and first 2 active queue highlights; one “Aufgaben öffnen” CTA, inline partial unavailable state. Setup-required uses source mayConfigure/directory. All done still truthful, no artificial task.
- Overview: three equal typography-first metrics in one group, not three unrelated framed cards. If available, class monitor link. At 320 or large text wrap/reflow; hide unavailable metrics rather than fake zero.
- Attendance: single ring showing (present+late)/marked per source (label precisely present including late); three labeled counts; approved/expected classes; actual date and last-day fallback; no ring when marked=0. Monitor action only mayMonitor.
- Finance: amount in 32–40 tabular; source month and currency, cash + bank split with optional proportional bar if values nonnegative and total positive, text fallback for zero/negative; not profit, no invented trend. Action only source route. 
- Quick actions: family, event, announcement, invoice; visible only students/mayPublish/mayIssue as source. iOS 44–48 glyph control grouping, Android tonal icon buttons; no fake extra destination. Family action opens large wizard after this route's work is reviewed.
- Next school day: one value + timetable link if maySchedule. No invented upcoming schedule. Updates: date/type + title and source links to news/calendar. Empty states per source.
- iOS scrollable content with floating glass controls, M3 top app bar/tonal nav, footer clearance. No glass on data cards. 
- QA: setup/no permission, no work, partial queues unavailable, missing metrics, attendance none/last day, finance omitted/zero/long currency, quick permissions, no next day, updates empty; long name/AR; before/after. Verify each CTA via actual click.
## A02–A18 remaining sections (detailed source audit required before coding)
| Route family | Visual composition | Actions/presentation |
|---|---|---|
| tasks/queues | Date filter + counts + grouped open/zero/unavailable | date picker; detail push; source queue review |
| students | Segments Schüler/Familien, search, counts, flat directory | plus menu, detail push, Add Family five-step large sheet |
| import | full-screen guided file workflow | mapping/decisions/review/result, no backend |
| classes | class/year directory, roster, enrollment | picker, detail push, assignment form |
| assignments | staff directory/role summary | staff profile push, teacher/admin form and substitute sheet |
| oversight | class monitoring, student detail, attendance/exams/homework/activity/evaluation | hierarchy, read-only vs action by source |
| school-calendar | academic year and schedule configuration | date picker, editor, source confirmation |
| enrollment-stops/stop-reviews | requests grouped by state | detail, resolve/review/refund where authorized |
| timetable | time grid and agenda, rooms | day/week navigation, occurrence editor, conflict/confirm |
| finance-reports | monthly amount first, ledger/statement | period filter, detail, no unsupported chart |
| invoices | amount/status list and detail | PDF, transfer/correction only source |
| issue-invoices | guided monthly/class/manual | review duplicates and result |
| record-payment | short amount form, advanced selection | review, confirmed outcome |
| receipts | cashbook and reconciliation | detail, allocate/unapply/void/refund/correction, explicit review |
| fee-settings/bank | grouped fee/account settings | forms and verification factor per source |
| messages/directory | inbox/search, thread, composer | actual report/media/photo/voice states, no invented feature |
| calendar/news/broadcasts | agenda and editorial feed | create/edit/publish/withdraw/review according to guards |
| message-reports | moderation queue | report detail and source resolution |
| more/profile/preferences/security/access | native grouped lists/forms | profile edit, theme/language, MFA, permission controls, sign out |
Staff invitations and deep links: map actual route, existing query and role, don't assume all admin capabilities present. Admin oversight redirects for academic screens where source requires.

## Detailed supplements
20_ADMIN_HOME_SCREEN_SPEC.md and 21_ADMIN_TASKS_SCREEN_SPEC.md refine A01/A02 source action/fixture/layout decisions; 22_SOURCE_ROUTE_MATRIX.md records exact route guard/redirect discrepancies. The finance contract is nonnegative minor units; do not interpret hypothetical negative fallback as supported data. Keep source platform differences (Android metrics has no class-monitor link in reviewed Home). Exact decisions still pending owner review.

Detailed continuation: 25 covers directory and profile, 26 the exact five-step Add Family, 27 import/invitation, 28 classes/enrollment/rollover. D08 overrides previous tonal hero proposal: B Deep Blue selected by owner. These files refine but do not claim completed route audit or implementation.

## Staff and monitoring detail
29_ADMIN_STAFF_MANAGEMENT_SPEC.md, 30_ADMIN_STAFF_ACCESS_SPEC.md, 31_ADMIN_SCHOOL_OVERSIGHT_SPEC.md specify source-mapped controls, states and platform differences. Class monitor is official-only and read-only; preserve prior owner class-first choice. Android parity gap remains open. Next school calendar/timetable/stop reviews.

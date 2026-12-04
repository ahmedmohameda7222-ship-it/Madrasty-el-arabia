# Parent and Teacher mobile polish

Baseline `b90fab0bec705b4bf25eb8e43f4f6f8eaa6de77a` on `feat/parent-teacher-native-ui-polish`.

- [x] B0 Baseline and shared UI foundation
- [x] B1 Parent Home and child hub implementation
- [x] B2 Parent learning, attendance and timetable presentation pass
- [x] B3 Parent finance and participation pause presentation pass
- [x] B4 Teacher Home and attendance presentation pass
- [x] B5 Teacher academics presentation pass
- [x] B6 Communication, More and account presentation pass
- [ ] B7 Full visual audit and Admin regression

## Route inventory

Web paths are relative to the locale. Android names describe the native destination. Entries below are source inventory and require runtime acceptance.

| Role | Web route | Android destination | States and interactions to verify | Batch |
|---|---|---|---|---|
| Parent | `school/home` | Home | One/many/no children, select child, open child, schedule and weekly plan, no class, busy/error | B1 |
| Parent | `school/children?child=` | Children | List/selected identity, 14 actions, switching/back, invalid or revoked child denied | B1 |
| Parent | `school/more/timetable` | Timetable | Scoped day/week, schedule rows, empty/no class | B2 |
| Parent | `school/more/reports`, `curriculum`, `academics` | Report, Curriculum, AcademicWork | Date range, lesson/detail and source links, published entries, empty/error | B2 |
| Parent | `school/more/homework`, `exams`, `evaluations` | Homework, Exams, Evaluations | Published list/detail, assignment and feedback, score zero vs missing, contact links, empty/error | B2 |
| Parent | `school/children/[child]/attendance`, `excuse` | AttendanceHistory, Excuse | Date/status rows, details, sent/locked, offline draft and retry, revoked child denied | B2 |
| Parent | `school/more/invoices`, `finance-reports`, `receipts?id=` | Invoices, FinanceReports, Receipt | Scope, periods, statuses, copy, PDF, receipt ownership; unscoped receipt URL guarded | B3 |
| Parent | `school/more/enrollment-stops` | Stops | List, request, confirmation/cancel and history | B3 |
| Teacher | `school/home`, `school/attendance` | Home, Attendance | Primary/subject schedule, class/date, roster, draft/locks/conflicts, bulk, save and approve | B4 |
| Teacher | `school/more/attendance/history` | AttendanceHistory, OfflineAttendance | History/detail, correction where authorized, cached draft selection | B4 |
| Teacher | `school/more/attendance` | AttendanceReview where granted | Supervisor capability guard on web; expected denial for ordinary teacher based on source | B4 |
| Teacher | `school/more/curriculum`, `academics`, `reports`, `timetable` | Curriculum, AcademicWork, Report, Timetable | Scoped lists, detail/editor, draft, source links, no assignment/setup, loading/error | B5 |
| Teacher | `school/more/homework`, `grading`, `exams`, `evaluations` | Homework, Gradebook, Exams, Evaluations | List/detail, authoring, roster/individual entry, correction, explicit publication and conflicts | B5 |
| Both | `school/messages`, `directory`, `school/more/notifications` | Contact, Thread, Directory, Notifications | Inbox/archive/search/unread, thread/menu/composer, attachment/audio, notify, busy/error | B6 |
| Both | `school/calendar`, `school/more/news`, `school/more/broadcasts` where authorized | Calendar, Publication | List/detail, deep links, feed tabs; compose by capability | B6 |
| Both | `school/more`, `account/profile`, `account/preferences`, `account/security/*` | More, Profile, Account, Security, interface settings | Disclosures, role filtering, locale/theme, push, sign-out confirmations | B6 |
| Both | `account/sign-in` and linked invitation/recovery flows | Sign-in and reachable activation/recovery | Form, error, success/navigation, keyboard | B6 |
| Admin | Home/tasks, Students, finance, Calendar, Contact, More | Matching native screens and tabs | Compare baseline, restricted variant has four tabs; students route denied without grant | B7 |

## Runtime evidence

| Role | Platform | Route/state | Source | Before | After | Interaction | Visual | Tests | Blocker |
|---|---|---|---|---|---|---|---|---|---|
| Parent | WebKit, iPhone UA, de/light | Children, bottom of action list | ScopedShell | `guardian/ios-webkit/de/light/children-final-action-before.png` | `guardian/ios-webkit/de/light/children-final-action-after.png` | Change tabs and return, 44px targets, 200% nav text | Opened both. Removed the initial 6px overlap after the last row touched the bar. | Focused test passed | Standalone Safari and physical device pending |
| Parent | Android 15 emulator, de/light | Shell and scope selector with synthetic Compose content | SchoolShell | `guardian/android/de/light/{children,scope-sheet}-before.png` | `guardian/android/de/light/{children,scope-sheet}-after.png` | Back dismisses sheet first; reopening and selecting updates scope; 48dp minimum | Opened both pairs. Full-width rows, localized title and tonal bar visible. | NativePolishShellTest passed | Populated APK workspace and other locale/theme combinations pending |
| Parent | WebKit and authenticated Android emulator, de/light | Home with long names, child hub and scroll continuation | SchoolHome, Families, SchoolHomeScreen, FamiliesScreen | `{home-long-name,children-selected,children-final-row}-before.png` in both platform directories | Paired `-after.png` files | Opened child from Home. Web asserted all 14 destinations and report/back child context. | Opened captures on both platforms. Identity wraps and all four groups appear. | Focused WebKit route test passed. APK built and launched against local fixtures. | Fixture has no current timetable setup. Full locale/theme and offline matrix pending. |
| Parent | WebKit and authenticated Android emulator, de/light | Homework selection, report dates | AssessmentScope, Homework, AcademicReport, AcademicReportScreen | Web scope and report; Android report field pair | `homework-child-scope-after.png`, `learning-report-date-range-after.png`, native picker capture | Web date validation and 44px geometry passed. Native picker opened. | Compared field hierarchy. Native dialog capture revealed platform-locale drift, so switched to the installed Material 3 date picker. | B2 red read 34px. WebKit rerun and Android compile succeeded. | Updated native dialog recapture, populated data and full route coverage pending. |
| Parent | iPhone WebKit, de/light | Invoice filters and finance report | InvoiceDetails, FinanceReports, FinanceWorkspace | `invoices-filter-before.png`, `finance-report-before.png` | `invoices-filter-after.png`, `finance-report-after.png` | German mobile matrix exercised status/filter states and tablet/desktop widths | Opened invoice before/after. Full labels and selected pill visible. Finance report showed an existing fixture validation state. | `ui-finance-ios.config.ts --grep 'matrix guardian-de'` passed before and after | Populated suite still running; native finance and all receipt/stop states pending |
| Teacher | iPhone WebKit, de/light | Attendance ready, class and date controls | DailySheet | `teacher/ios-webkit/de/light/attendance-ready-before.png` | `teacher/ios-webkit/de/light/attendance-ready-after.png`, `attendance-open-action-after.png` | Real calendar fixture, selects class, confirms existing open-sheet action remains available | Opened both. Compacted secondary actions after seeing the open-sheet button at the fold. | WebKit focused test reproduced 34px and passed after. Android build passed. | Full roster locks, approval/conflict/offline and native screenshots pending |
| Teacher | iPhone WebKit, de/light | Populated homework grading roster | Gradebook, GradebookScreen | Baseline audit pending | `teacher/ios-webkit/de/light/grading-roster-after.png` | Opened a real synthetic homework roster and filled a score. | Visual comparison pending. | Local browser mutation initially rejected a test session missing the fixture CSRF cookie; rerun pending. | Native populated authoring/marking and other locale/theme combinations pending |
| Parent and Admin | WebKit, de and ar | Expanded More | MoreGroup, SchoolWorkspace | `guardian/webkit/de/light/more-learning-expanded-before.png` | `guardian/webkit/de/light/more-learning-expanded-after.png` | Keyboard/pointer disclosure, reduced motion, focus retention | Opened both. Guardian rows and icons have more space at 320px. | 3 More disclosure cases passed. Android compile and language test passed. | Authenticated Android More recapture and full communication actions pending |

## Local verification

- `git fetch origin main` confirmed the baseline. `pnpm install --frozen-lockfile` succeeded.
- `qa/start-stack.ps1` could not bind Windows-reserved TCP 55422. A dedicated local-only QA overlay on 58431/58432 succeeded with LF-normalized copies of the unchanged migrations in the disposable local stack. `GET http://127.0.0.1:4300/api/v1/health` returned 200.
- Historical reference review opened IOS-004, M3E-008 and the two Parent contact sheets. Android emulator `emulator-5554` connected.
- `pnpm check:types` passed. B0 WebKit sweep saw 18/22 pass on the first run. The new navigation geometry and the header test passed on rerun. The two More tests used stale Admin and Contact targets; they now exercise the existing role-appropriate destinations. Arabic direct-visit rerun pending.
- `:app:connectedDebugAndroidTest` filtered to `NativePolishShellTest` reproduced the 32dp baseline row and passed after the adjustment.
- B1 changed the child list height and reproduced a scroll-restoration failure after switching tabs through a loading state. Mobile web restoration now retries when asynchronous content mounts. Focused WebKit rerun passed.
- `pnpm build:web`, `pnpm check:types`, `:app:assembleDebug :app:testDebugUnitTest` succeeded during B1. `next start` with the standard HTTP fixture bindings returned auth errors; runtime screenshots and interaction results use the fixture development server. APK screenshots use a debug-only local HTTPS bridge and the normal Android app screens.
- Wider B1 WebKit sweep saw 13/19 pass. The open failures include existing dev-server navigation races, an unlinked-fixture case, and the newly reproduced scroll restoration issue. Those results remain open for the final gate.
- B3 populated WebKit finance ran to completion and failed waiting for the Arabic Admin “إنشاء فاتورة” button to enable. The Admin invoice-creation screen and its business rules are outside the changed finance presentation.
- Latest Android verification `:app:assembleDebug :app:testDebugUnitTest :app:connectedDebugAndroidTest` succeeded with `NativePolishShellTest` and `LanguageStateTest` on the Android 15 emulator.

**NEXT** B7 paired baseline and current visual audit, regression reruns, and final scope check.

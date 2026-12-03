# Route-wrapper and authorization audit

Status: SOURCE WRAPPER INVENTORY ONLY, not complete feature/permission audit. Read 47 current Next.js page wrappers at main b90fab0bec705b4bf25eb8e43f4f6f8eaa6de77a. Each path is relative to apps/web/src/app/[locale]/, ending page.tsx. Handoff's 49 preview IDs/196 scenes are different units. Nested feature/API/DB checks and Android mapping must be inspected per route before implementation. This matrix records actual source behavior rather than prescribing security changes. All rows OPEN for visual acceptance.
| Actual path | Source screen / resolution | Wrapper guard and context to preserve |
|---|---|---|
| / | Welcome | public; sign-in/install only |
| account/sign-in | SignInForm | next safe path, refreshable cookie state, android=1 notice; do not invent sign-up |
| install | InstallSchoolApp | iOS Safari Home Screen web app instructions; Android APK if release exists, hash, version; otherwise unavailable |
| invite | InvitationLanding | validated locale; invitation states in feature |
| account/security/[action] | EmailAction | only recover/email/activate; token_hash; no real token in preview |
| account/profile | ProfileEditor | signed in; admin AAL2 else security; role shell |
| account/preferences | AccountPreferences | signed in; admin AAL2; source theme/locale |
| account/security | AccountSecurity | signed in; public-page shell; back hidden when admin not assured |
| directory | ContactDirectory | signed in; admin AAL2; contact param parsed |
| open-notice/[id] | redirect via resource landing | valid UUID only |
| open/[kind]/[id] | resource link redirect | parsed kind/id/child/date; sign-in next; resource authorization; forbidden/not found |
| school/[tab] | SchoolHome/Families/DailyAttendance/Children/CommunicationHub/SchoolPublishing/More | common home/messages/calendar/more; admin students only students.manage; guardian children; teacher attendance; messages section=calendar legacy redirect; valid item/thread etc; More capability-specific |
| school/home/tasks | AdminWork tasksOnly | admin, asOf date |
| school/home/queues/[key] | WorkQueue | admin valid key, asOf; source API checks per-key eligibility |
| school/students/import | FamilyImport | students.manage, job UUID |
| school/more/classes | ClassWorkspace | school.manage OR students.manage OR academics.supervise; separate manageClasses/manageEnrollment/manageTeachers, canMonitor both academic + attendance; initial student only enrollment |
| school/more/assignments | StaffWorkspace/StaffAssignments/StaffProvisionOnly | school.manage OR academics.supervise OR staff.invite; invite-only staff cannot manage assignments; admin provision only Hauptadmin; advanced=1 & class => advanced assignment; class without advanced => classes redirect preserving year/class |
| school/more/oversight | AdminClassMonitor | admin + academics.supervise AND attendance.supervise |
| school/more/calendar | SchoolCalendar | school.manage; distinct from public school events |
| school/more/enrollment-stops | StopQueue | guardian own scope or staff mayManageStops; request/student UUID |
| school/more/stop-reviews | StopReview | finance.read OR finance.post; review UUID; finance nav |
| school/more/timetable | Timetable | authenticated; admin AAL2 + school.manage OR academics.supervise; child, class/year only admin for class/year |
| school/more/attendance | DailyAttendance or redirect | attendance.supervise, admin additionally academics.supervise then oversight redirect with class only; see potential mismatch below |
| school/more/attendance/history | AttendanceHistory | teacher OR attendance.supervise; class/row UUID |
| school/children/[childId]/attendance | AttendanceHistory | guardian, valid child ID, row UUID; resource authorization deeper |
| school/children/[childId]/excuse | FamilyExcuse | guardian valid child ID and date; resource authorization deeper |
| school/more/academics | TeachingActivity or redirect | auth; admin both academic+attendance then oversight; child/activity |
| school/more/curriculum | Curriculum or redirect | auth; admin both academic+attendance then oversight; child/lesson |
| school/more/homework | Homework or redirect | auth; admin oversight; child/work |
| school/more/grading | Gradebook or redirect | auth; admin oversight; guardian forbidden; work |
| school/more/exams | Exams or redirect | auth; admin oversight; child/exam; class declared but initialClass undefined |
| school/more/evaluations | Evaluations or redirect | auth; admin oversight; child/evaluation |
| school/more/reports | AcademicReport or redirect | auth; admin oversight; guardian child vs teacher student; from/to schema |
| school/more/finance-reports | FinanceReports | guardian scoped; non-guardian finance.read OR finance.post; staff canPost/canIssue separately; student, period, status, asOf |
| school/more/invoices | InvoiceDetails | guardian scoped; staff finance.read OR finance.issue OR finance.post; invoice, student, period, state, q |
| school/more/issue-invoices | IssueInvoices | finance.issue; bank.configure controls setup link; initial student/period |
| school/more/record-payment | RecordPayment | finance.post; invoice UUID or advanced=1 else invoices redirect; restore list period/student/state/q/from |
| school/more/receipts | ReceiptDetails/Cashbook/Reconciliation | guardian only specific receipt ID, staff finance.read OR finance.post; invoice return context; view=cashbook + month or state; enabled post |
| school/more/fee-settings | FeeSettings / bank link | finance.issue OR bank.configure; show each independently, student |
| school/more/bank | BankSettings | bank.configure; verification flow in feature |
| school/more/message-reports | ReportQueue | mayManageMessageReports |
| school/more/broadcasts | BroadcastHub | authenticated; announcement; author/reader guards in feature |
| school/more/news | SchoolPublishing news | item UUID, create=1; page has no explicit session guard, inspect layout/feature authorization |
| school/more/notifications | NotificationCenter | notice UUID; page no explicit session guard, inspect layout/feature |
| school/more/events | redirect school/calendar | retains item/add/month/day/classId/view string queries |
| staff/access | StaffAccess | mayProvisionAdmin (Hauptadmin, AAL2), not just access.manage; own account |
| staff/invitations | redirect students | valid batchId/invite UUID; legacy deep link |

## Source discrepancies to verify, not silently fix
S01 More menu shows oversight when academic OR attendance, while oversight wrapper requires both. Review capability fixture and mark permission mismatch; no backend change.
S02 More exposes teacher “Anwesenheit prüfen”; /more/attendance wrapper requires mayUseMany attendance.supervise, but mayUseMany returns false for non-admin; verify in runtime/source context before representing a reachable teacher review. Don't silently promise feature is functional.
S03 Admin Home attendance link includes date, /more/attendance redirect preserves only class and drops date; maintain existing destination and document context-loss risk. Android callback not assumed identical.
S04 Staff access menu guard access.manage versus route mayProvisionAdmin; same capability discrepancy requires testing restricted admin.
S05 Staff invite-only can provision teachers via StaffProvisionOnly; bounced-invite target /students may be unavailable to staff lacking students.manage. Verify source behavior and record route reachability.
S06 Handoff receipts base role “a” understates actual guardian-owned specific receipt view; map as conditional guardian scene, no guardian ledger/list.
S07 Noncontinuation queue key remains in contract/action target but current dashboard excludes it; do not restore obsolete card.
S08 Source install is iOS web app/PWA, actual Android Compose APK. HTML preview cannot provide real native iOS SDK material or certify platform motion; owner approval for platform migration is separate.
S09 Admin role route redirects academic/editor pages to oversight; do not create admin editing views based on teacher scenes. 
S10 Actual source finance contract uses nonnegative cash/bank minor-unit values. Invalid data should be out-of-contract failure, not valid negative finance fixture.
All source issues remain open for runtime verification. Do not widen permissions or bypass checks to make the prototype look complete.

## Staff and oversight follow-up (2026-12-04)
S11 Web DirectStaffForm /staff/provision differs from Android StaffProfileForm POST /school/staff; native direct account route not found in inspected SchoolWorkspace. Do not claim equivalent account creation.
S12 Native advanced assignment uses explicit primary/subject and capability choices, web automatic primary/support. Native replacement request has no end field whereas web includes untilExclusive. Verify native staff role eligibility and substitute target constraints with source API; do not normalize silently.
S13 Android dedicated class-first read-only monitor not found in inspected route/workspace tree; web monitor API requires BOTH academic and attendance; legacy /school/oversight aggregate OR guard differs. Record native parity as OPEN, not implementation authorization.
S14 StaffWorkspace counts and local search only loaded pages (cursor). Distinguish partial directory from school total; source loading currently [] can appear empty. Verify proposed state labeling before implementation.
S15 AdminClassMonitor upcoming label computed report.exams.length; verify SQL scope before describing as future-only. No source-backed new-since-last-visit state.

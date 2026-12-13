# Native UI V3 — Static source conformance progress

**Owner-directed clean baseline reset, 2026-12-13.** PR #51 was squash merged in its entirety into main as `825fa909490c239b0f228caf82fd19c29b9809ef` (tree `d093ae41ce494da16ee7cf2c4cc600c18057b57e`, exact old PR head tree). The new branch `qa/native-ui-v3-static-audit` is the only active **static-audit** branch. No old branch continuation, no detached replay, no fresh design or product roadmap. Scope here is comparison of existing implementation against approved frozen V3, and minimal corrections at original owners. PR #51 integration is not acceptance or release approval.

## Resume (read this section first)

- **Stage:** B — static design-to-source comparison and correction only.
- **Base:** `825fa909490c239b0f228caf82fd19c29b9809ef`; initial HEAD has this progress document only. On resumption verify actual current branch/HEAD, uncommitted changes, last row/evidence and next owner; continue from current branch, never from an old detached SHA.
- **Next:** continue actual named-page inventory binding (root persona variants, child/editor modes and standalone recovery); D01 next: reconcile effective heading size/weight/line-height at root/list/detail consumers and Android typography slots, then palette/contrast/shape/spacing. Tracking correction below is a bounded slice, not D01 closure.
- **Static completion:** named page denominator not yet bound. Completed named pages: 0 certified on this new baseline. No percentage claim until actual inventory is bound. This is a new audit's evidence count, NOT a claim that existing implementation has no compliant code.
- **Declaration binding queue:** 51 Web declarations (48 actual page.tsx files, 3 shell/layout/loading declarations), 43 Android WorkspacePage declarations, 14 root seeds. These are navigation/source crosswalks, NOT the named-page denominator. Bind actual reachable page/child/editor/overlay modes and public, auth, recovery, offline surfaces; do not count redirects/wrappers, repeated state/profile seeds or theoretical routes as pages.
- **Prior evidence:** [merged PR #51](https://github.com/ahmedmohameda7222-ship-it/Madrasty-el-arabia/pull/51); original immutable [old recovery notes](https://github.com/ahmedmohameda7222-ship-it/Madrasty-el-arabia/blob/a7b1478fe606916c34441cae99c4b668a3213dbd/docs/execution/v3-static-ui-progress.md) are optional lookup ONLY if relevant; do not load in full or replay their detached corrections blindly. Never inherit pass claims without current source verification. Older acceptance map and archived ledgers are not the live queue.
- **Open release evidence:** prior exact-head [Performance regression](https://github.com/ahmedmohameda7222-ship-it/Madrasty-el-arabia/actions/runs/49093738425) failed domain-regression (policy); no fix or waiver. Full 130-case runtime, independent visual review, physical-device evidence and required CI remain pending; old A390 DE200 Basic Payment deferral and device constraints remain recorded. No manual CI dispatch or runtime/device acceptance in this static-only PR; automatic CI may run from ordinary GitHub operations.

## Normative inputs (targeted reads, not startup dump)

Read AGENTS.md applicable scope and latest owner reset above. Use `docs/design/native-ui-freeze-v3.md` (CR resolutions), `docs/design/native-ui-v2.md` (approved D01–D22 despite filename), `docs/design/madrasty-tokens.json`, `docs/design/native-ui-placement-v2.md`, `docs/design/native-ui-screen-catalog-v3.json`, `docs/superpowers/plans/native-ui-v3-task-registry.json`, `docs/superpowers/plans/native-ui-v3-consumer-bindings.md`, and exact relevant assertions in `docs/design/native-ui-acceptance-registry-v3.json` / `native-ui-acceptance-v3.md`. Original manifest `docs/design/native-ui-v3-source-manifest.json` lists 8 frozen blobs: 8/8 verified exact at baseline. All 56 PRESERVE paths exist; verify their baseline blob identities after each batch, with only previously approved exact AX-001 MainActivity uiMode attribute exception relative to original freeze. Preserve all registry IDs and obligations (250 scenes, 181 regions, 276 consumer bindings, 175 traces, 130 cases).

## Static workflow and compact recording contract

1. Use @Superpowers; local checkout/worktree first, GitHub connector bounded reads if no checkout. Do not use Vercel Sandbox. Do not pretend connector reads are a local build. Read relevant design clauses and source owner(s) only, including real callsites, cascade/media/container overrides, Compose modifier order, supported states and platform variants. Before correction record independent expected value/behavior and actual mismatch. If already compliant, record BASELINE_STATIC_PASS with exact source evidence.
2. Fix original source declaration or existing shared primitive/consumer; remove only superseded/duplicated declarations proven unnecessary, never append another override layer or new parallel style system. Keep product workflows, business logic, API, authorization, security, database, payments, drafts, offline model, content and locales. No unrelated refactor, test framework rewrite, new dependencies or redesign. Preserve native platform behavior, Arabic RTL/German LTR, light/dark, scaling, keyboard, accessibility and existing states.
3. For each changed slice run focused executable **static** RED → GREEN predicate checks where possible, plus local parse/typecheck/compile only as appropriate and available; record exact commands/results. Static predicates do not certify rendered geometry, interaction, visual quality or runtime acceptance. Never weaken or remove mandatory tests. No broad runtime suite, manual CI dispatch, deploy, merge or main edits under this phase.
4. Maintain ONE current progress document. Use actual named page rows with a stable ID, platform/persona/mode where needed, shared owner links, exact clause/expectation, actual source, result (BASELINE_STATIC_PASS / STATIC_FIXED / PARTIAL / BLOCKED / source-backed NOT_APPLICABLE) and short evidence with commit SHA + path/symbol. Check `[x]` only when all applicable static requirements/regions/consumers for that named page are independently reconciled on the current candidate. Individual corrected items get nested `[x]` even when page still PARTIAL. Reopen affected rows if owner changes. Keep long logs in existing evidence locations or pinned Git history, never paste entire registry or old transcripts.
5. Update after every small verified batch, commit normally to this branch (no force push, no detached edits), confirm read-back and exact head. Report actual fully static-closed named pages / actual bound named pages; calculate percentage from those counts, with Web and Android breakdown, not from seed counts, LOC or files. Record blockers separately, continue independent ready work. Continue until all static rows are reconciled or an actual blocker prevents further work. Keep PR draft; stop at static gate for next owner direction.

## Shared owner closure

- [ ] D01 semantic tokens, typography, spacing, shapes, elevation, contrast source pairs — PARTIAL.
  - [x] D01.2 Web explicit negative tracking: frozen D01 forbids Arabic negative tracking; Latin default is 0 and no named title token specifies -0.02em. Original selectors were not language-gated, and module consumers render Arabic/German. Corrected 16 existing declarations in CS-002 `native-polish.css`, CS-003 `school.css`, CS-006 `FinanceWorkspace.module.css`, CS-008 `AdminTeachingOverview.module.css`, CS-009 `Calendar.module.css`, CS-010 `StaffWorkspace.module.css` to `letter-spacing: 0` (no additional selectors/overrides). Actual consumers: `Shell.tsx` reference root; `AttendanceHistory.tsx` guardian form; `ThreadInbox.tsx` contact title; `AcademicReport.tsx` report headings; `Curriculum.tsx`, `Exams.tsx`, `SchoolHome.tsx` guardian sections; `FinanceReports.tsx`, `InvoiceDetails.tsx` finance headings/amounts; `AdminTeachingOverview.tsx`, `Calendar.tsx`, `StaffWorkspace.tsx` module headings. Connector JS predicate across all 13 Web src CSS files: `/letter-spacing\\s*:\\s*-\\s*(?:\\d+(?:\\.\\d+)?|\\.\\d+)(?:px|em|rem)\\b/g` RED 16/6 files at `dd7a7e17b984785836c695969788d4f165dd4d13`, GREEN 0 after replacements; static declarations only, inline styles/Compose/positive tracking/size/scaling/actual shaping and rendering not certified.
  - [ ] D01.2 other typography roles and effective cascade, including Compose and Arabic supporting line heights.
  - [x] D01.1/D04/D20 native `SchoolButton` filled disabled roles — STATIC_FIXED. `SchoolTheme.kt` lacked frozen disabled pair; all three variants in `SchoolControls.kt:SchoolButton` inherited Material alpha defaults. Existing theme now exposes exact #E2E4E6/#62636C (light) and #303033/#A1A1AA (dark), selected using actual active scheme background (not OS-only mode); primary, tonal secondary and destructive pass these roles to native ButtonDefaults. Actual disabled consumer: `SignInScreen.kt:SignInScreen` (empty input); `BankSettings.kt` (review/current-password), `BroadcastComposer.kt` (recipient/copy readiness), `RecordPayment.kt` (preview readiness). JS source predicates RED 0/3 explicit pair bindings, GREEN 3/3; opaque label/background contrast light 4.68:1, dark 5.13:1; spinner primary/disabled surface 4.83:1/8.34:1. Existing pending guard, label, slot and click unchanged. Not a claim for direct Material buttons, icon buttons, fields, toggle glyphs or runtime semantics.
  - [x] D04/CR-13 `FinanceExtras.kt:FinancePdfButton` — STATIC_FIXED. `busy=busy` was passed without `reserveBusy`, so shared `SchoolButton` could not display reserved spinner for actual PDF export. Set `reserveBusy=true` at original callsite; predicate RED false, GREEN true; shared idle/busy slot 20dp + 8dp and existing guard retained, no export/lifecycle changes. Actual geometry/announcement later.
- [ ] Shared shell / navigation / scope / screen frames / safe areas / responsive adaptation
- [ ] Shared controls / form fields / action groups / feedback / disabled, focus and busy states
- [ ] Shared overlays / menus / confirmations / sheets / gestures
- [ ] Shared lists / rows / status / media / loading, empty, filtered, retained-refresh and error regions
- [ ] Shared theme / locale / RTL / scaling / keyboard / accessible semantics / approved fallbacks
- [ ] Feature-owned variants and effective cascade, including Web iOS/Android/desktop and Android Compose
- [ ] Public, sign-in, invitation, recovery, offline, unavailable, install and other standalone surfaces outside tab dispatch
- [ ] Final static completeness crosscheck against actual source inventory, every applicable frozen requirement and protected paths (runtime remains pending)

## Named-page inventory

**Binding partial; denominator still pending.** Repository tree at `dd7a7e17b984785836c695969788d4f165dd4d13` contains 48 real Web `page.tsx` declarations. `SchoolPage` (`[locale]/school/[tab]/page.tsx`:31–67) gates admin students, teacher attendance, guardian children; home/messages/calendar for all, more for admin/teacher only (guardian redirects to preferences). `SchoolWorkspace.kt`:144–186, 449–476, 641–760 binds the native workspace dispatch; admin legacy academic routes collapse into monitor sections, guardian broadcast root redirects to messages, invoice and receipt IDs select different owners. These are source-bound dispatch facts, not certified named pages. Create compact named rows as real source routes/modes are bound; use existing declaration IDs below as crosswalk, not as the denominator. One page is one independently identifiable actual screen/mode. Repeated role/state/theme/viewport coverage belongs under that page; independently different real persona pages/modes get explicit rows. No invented screens. Record why a declaration is redirect/shell-only, and count actual reachable pages once. Prefer one concise row per page and only add child evidence for unresolved or fixed predicates.

Format:
- [ ] `P-<stable ID>` — Actual page name (platform / persona / route or WorkspacePage mode) — owners; relevant D/CR/case IDs — PARTIAL/UNREVIEWED.
  - [x] Example format only: <exact static clause> → <source assertion and evidence SHA:path:symbol>. **Do not treat this example as work completed.**

## Declaration crosswalk — Web (51)

- [ ] WR-001 — `[locale]/account/preferences/page.tsx` — PreferencesPage -> AccountPreferences (page/variant)
- [ ] WR-002 — `[locale]/account/profile/page.tsx` — ProfilePage -> ProfileEditor (page/variant)
- [ ] WR-003 — `[locale]/account/security/[action]/page.tsx` — EmailActionPage -> EmailAction (page/variant)
- [ ] WR-004 — `[locale]/account/security/page.tsx` — SecurityPage -> AccountSecurity (page/variant)
- [ ] WR-005 — `[locale]/account/sign-in/page.tsx` — SignIn -> SignInForm; RecoveryLink; OptionalInstallLink (page/variant)
- [ ] WR-006 — `[locale]/directory/page.tsx` — DirectoryPage -> ContactDirectory (page/variant)
- [ ] WR-007 — `[locale]/install/page.tsx` — InstallSchoolApp (page/variant)
- [ ] WR-008 — `[locale]/invite/page.tsx` — Invite -> InvitationLanding (page/variant)
- [ ] WR-009 — `[locale]/layout.tsx` — LocaleLayout; viewport; metadata (shell/dispatch)
- [ ] WR-010 — `[locale]/open-notice/[id]/page.tsx` — OpenSchoolNotice (redirect)
- [ ] WR-011 — `[locale]/open/[kind]/[id]/page.tsx` — SchoolResourceLanding (page/variant)
- [ ] WR-012 — `[locale]/page.tsx` — Launch (redirect)
- [ ] WR-013 — `[locale]/school/[tab]/page.tsx` — SchoolPage; tabs; HomeGreeting; SchoolHome; Families; Children; DailyAttendance; CommunicationHub; SchoolPublishing; MoreGroup (shell/dispatch)
- [ ] WR-014 — `[locale]/school/children/[childId]/attendance/page.tsx` — ChildAttendancePage -> AttendanceHistory (page/variant)
- [ ] WR-015 — `[locale]/school/children/[childId]/excuse/page.tsx` — ChildExcusePage -> FamilyExcuse (page/variant)
- [ ] WR-016 — `[locale]/school/home/queues/[key]/page.tsx` — WorkQueuePage -> WorkQueue (page/variant)
- [ ] WR-017 — `[locale]/school/home/tasks/page.tsx` — TasksPage -> AdminWork (page/variant)
- [ ] WR-018 — `[locale]/school/layout.tsx` — SchoolLayout@10 (shell/dispatch)
- [ ] WR-019 — `[locale]/school/loading.tsx` — LoadingSchoolRoute@2 (shell/dispatch)
- [ ] WR-020 — `[locale]/school/more/academics/page.tsx` — AcademicWorkPage -> TeachingActivity (page/variant)
- [ ] WR-021 — `[locale]/school/more/assignments/page.tsx` — AssignmentPage -> StaffProvisionOnly; StaffAssignments; StaffWorkspace (page/variant)
- [ ] WR-022 — `[locale]/school/more/attendance/history/page.tsx` — StaffAttendanceHistoryPage -> AttendanceHistory (page/variant)
- [ ] WR-023 — `[locale]/school/more/attendance/page.tsx` — AttendanceReviewPage (redirect)
- [ ] WR-024 — `[locale]/school/more/bank/page.tsx` — SchoolBankPage -> FinanceNavigation; BankSettings (page/variant)
- [ ] WR-025 — `[locale]/school/more/broadcasts/page.tsx` — BroadcastPage -> BroadcastHub (page/variant)
- [ ] WR-026 — `[locale]/school/more/calendar/page.tsx` — CalendarPage -> SchoolCalendar (page/variant)
- [ ] WR-027 — `[locale]/school/more/classes/page.tsx` — ClassesPage -> ClassWorkspace (page/variant)
- [ ] WR-028 — `[locale]/school/more/curriculum/page.tsx` — CurriculumPage -> Curriculum (page/variant)
- [ ] WR-029 — `[locale]/school/more/enrollment-stops/page.tsx` — EnrollmentStopsPage -> StopQueue (page/variant)
- [ ] WR-030 — `[locale]/school/more/evaluations/page.tsx` — EvaluationsPage -> Evaluations (page/variant)
- [ ] WR-031 — `[locale]/school/more/events/page.tsx` — PublishingPage (redirect)
- [ ] WR-032 — `[locale]/school/more/exams/page.tsx` — ExamPage -> Exams (page/variant)
- [ ] WR-033 — `[locale]/school/more/fee-settings/page.tsx` — FeeSettingsPage -> FinanceNavigation; FeeSettings (page/variant)
- [ ] WR-034 — `[locale]/school/more/finance-reports/page.tsx` — FinanceReportsPage -> FinanceNavigation; FinanceReports (page/variant)
- [ ] WR-035 — `[locale]/school/more/grading/page.tsx` — GradebookPage -> Gradebook (page/variant)
- [ ] WR-036 — `[locale]/school/more/homework/page.tsx` — HomeworkPage -> Homework (page/variant)
- [ ] WR-037 — `[locale]/school/more/invoices/page.tsx` — InvoicesPage -> FinanceNavigation; FamilyFinance; InvoiceDetails (page/variant)
- [ ] WR-038 — `[locale]/school/more/issue-invoices/page.tsx` — IssueInvoicesPage -> FinanceNavigation; IssueInvoices (page/variant)
- [ ] WR-039 — `[locale]/school/more/message-reports/page.tsx` — MessageReportsPage -> ReportQueue (page/variant)
- [ ] WR-040 — `[locale]/school/more/news/page.tsx` — PublishingPage -> SchoolPublishing (page/variant)
- [ ] WR-041 — `[locale]/school/more/notifications/page.tsx` — NotificationsPage -> NotificationCenter (page/variant)
- [ ] WR-042 — `[locale]/school/more/oversight/page.tsx` — OversightPage -> AdminClassMonitor (page/variant)
- [ ] WR-043 — `[locale]/school/more/receipts/page.tsx` — ReceiptsPage -> ReceiptDetails; FinanceNavigation; Cashbook; Reconciliation (page/variant)
- [ ] WR-044 — `[locale]/school/more/record-payment/page.tsx` — PaymentPage -> FinanceNavigation; RecordPayment (page/variant)
- [ ] WR-045 — `[locale]/school/more/reports/page.tsx` — AcademicReportPage -> AcademicReport (page/variant)
- [ ] WR-046 — `[locale]/school/more/stop-reviews/page.tsx` — StopReviewsPage -> FinanceNavigation; StopReview (page/variant)
- [ ] WR-047 — `[locale]/school/more/timetable/page.tsx` — TimetablePage -> Timetable (page/variant)
- [ ] WR-048 — `[locale]/school/more/updates/page.tsx` — UpdatesPage -> CommunicationFeed (page/variant)
- [ ] WR-049 — `[locale]/school/students/import/page.tsx` — FamilyImportPage -> FamilyImport (page/variant)
- [ ] WR-050 — `[locale]/staff/access/page.tsx` — StaffAccessPage (redirect)
- [ ] WR-051 — `[locale]/staff/invitations/page.tsx` — FormerInvitationPage (redirect)

## Declaration crosswalk — Android WorkspacePage (43)

- [ ] AD-001 — Tabs — SchoolTabs; SchoolShell
- [ ] AD-002 — Account — AccountScreen
- [ ] AD-003 — Profile — ProfileScreen
- [ ] AD-004 — Security — SecurityScreen
- [ ] AD-005 — Credential — SecurityScreen
- [ ] AD-006 — Directory — DirectoryScreen
- [ ] AD-007 — Updates — CommunicationFeed
- [ ] AD-008 — Thread — ThreadScreen; Conversation
- [ ] AD-009 — MessageReports — ReportQueue
- [ ] AD-010 — Bank — BankSettings
- [ ] AD-011 — FeeSettings — FeeSettings
- [ ] AD-012 — IssueInvoices — IssueInvoices
- [ ] AD-013 — Invoices — InvoiceDetails; FamilyFinanceScreen
- [ ] AD-014 — Payment — RecordPayment
- [ ] AD-015 — Receipts — ReceiptDetails; CashbookPanel; Reconciliation
- [ ] AD-016 — FinanceReport — FinanceReports
- [ ] AD-017 — Stops — StopQueue; StopRequest
- [ ] AD-018 — StopReviews — StopReview
- [ ] AD-019 — Broadcasts — BroadcastHub
- [ ] AD-020 — Notifications — NotificationCenter
- [ ] AD-021 — ResourceUnavailable — SchoolWorkspaceContent existing recovery branch
- [ ] AD-022 — Publication — SchoolPublicationScreen
- [ ] AD-023 — Calendar — CalendarScreen
- [ ] AD-024 — Enrollment — EnrollmentScreen
- [ ] AD-025 — AttendanceReview — SupervisorAttendanceScreen
- [ ] AD-026 — AttendanceHistory — AttendanceHistoryScreen
- [ ] AD-027 — OfflineAttendance — OfflineAttendanceScreen
- [ ] AD-028 — Excuse — FamilyExcuseScreen
- [ ] AD-029 — AcademicMonitor — AdminClassMonitorScreen
- [ ] AD-030 — Curriculum — CurriculumScreen
- [ ] AD-031 — Homework — HomeworkScreen
- [ ] AD-032 — Gradebook — GradebookScreen
- [ ] AD-033 — AcademicWork — TeachingActivityScreen; ActivityWork
- [ ] AD-034 — Report — AcademicReportScreen
- [ ] AD-035 — Evaluations — EvaluationScreen
- [ ] AD-036 — Exams — ExamScreen; ExamMarksScreen
- [ ] AD-037 — Timetable — TimetableScreen; TimetableEditor
- [ ] AD-038 — Invitations — GuardianInvitationsScreen
- [ ] AD-039 — Import — ImportScreen
- [ ] AD-040 — Assignments — StaffAssignmentsScreen
- [ ] AD-041 — Family — FamilyWorkspace; FamiliesScreen; FamilyGroupScreen; FamilyWizard
- [ ] AD-042 — AdminTasks — AdminTasksScreen
- [ ] AD-043 — Queue — SchoolWorkQueueScreen

## Root variant crosswalk (14 seeds)

- [ ] W-ROOT-home — verify actual permitted persona(s), root content, conditional modes and owner(s)
- [ ] W-ROOT-students — verify actual permitted persona(s), root content, conditional modes and owner(s)
- [ ] W-ROOT-attendance — verify actual permitted persona(s), root content, conditional modes and owner(s)
- [ ] W-ROOT-children — verify actual permitted persona(s), root content, conditional modes and owner(s)
- [ ] W-ROOT-messages — verify actual permitted persona(s), root content, conditional modes and owner(s)
- [ ] W-ROOT-calendar — verify actual permitted persona(s), root content, conditional modes and owner(s)
- [ ] W-ROOT-more — verify actual permitted persona(s), root content, conditional modes and owner(s)
- [ ] A-ROOT-home — verify actual permitted persona(s), root content, conditional modes and owner(s)
- [ ] A-ROOT-students — verify actual permitted persona(s), root content, conditional modes and owner(s)
- [ ] A-ROOT-attendance — verify actual permitted persona(s), root content, conditional modes and owner(s)
- [ ] A-ROOT-children — verify actual permitted persona(s), root content, conditional modes and owner(s)
- [ ] A-ROOT-messages — verify actual permitted persona(s), root content, conditional modes and owner(s)
- [ ] A-ROOT-calendar — verify actual permitted persona(s), root content, conditional modes and owner(s)
- [ ] A-ROOT-more — verify actual permitted persona(s), root content, conditional modes and owner(s)

## Latest checkpoint

- 2026-12-13: Android shared filled-button disabled-pair and Finance PDF pending-slot static slice. Prior exact verified branch HEAD `923ec75e925c4e620604fee8804d61f1696fe8e6`: six corrected CSS blobs read back, 16 zero-tracking replacements, protected 56/56 and frozen 8/8 at candidate tree. Current batch source evidence in containing commit; JS RED/GREEN verified before commit; no compilation/device/CI claims. Next: continue inventory, D01 effective type roles and contrast, then remaining control states. No named-page completion promoted.

- 2026-12-13: D01.2 negative-tracking slice; inspected pinned source, actual consumers, placement IDs and CSS import order in `[locale]/layout.tsx`. Local `git ls-remote` exit 128 (DNS github.com), so GitHub connector + executable JS source predicates only; no local build or CSS render. 56 protected paths mapped from placement rows; 8/8 frozen blobs matched at parent. Last independently read head before this atomic batch: `dd7a7e17b984785836c695969788d4f165dd4d13`; evidence for the corrections is the containing commit (self-SHA cannot be embedded). No named pages closed; denominator pending. Next as above.

- 2026-12-13: PR #51 consolidated into `825fa909490c239b0f228caf82fd19c29b9809ef`, exact tree confirmed; static-only branch initialized with this compact progress file. Frozen manifest 8/8 matches; 56 protected paths present. No product file edits, no page/requirement completion promoted, no fresh build or acceptance run. Next action above.

# Native UI V3 — Consumer integration bindings

Every row owns the exact placement and preservation constraint copied from the frozen source. Case IDs are concrete candidate execution instances; use B00 actual scene/predicate and fixture binding to determine which apply. All required direct trace assertions apply to their real consumer. Do not count unvisited UI or missing fixtures as passed. Each row receives an independent task instance, not 276 redundant components.

## B07-I01
Calendar and timetable consumer integration

### CS-009 — `apps/web/src/features/school/Calendar.module.css`
**Allowed region:** `.root palette; .monthActions; .smallButton/.arrowButton; .removeButton; .iconButton; .weekSelector; .confirm; .modal`. **Class:** CHANGE/REUSE.
**Placement:** Replace local palette with semantic tokens; arrows 44, close 44, remove >=48/44 by type, related gap8; local modal removed only after shared overlay; narrow grid D12 exception; text >=12 except approved nav.
**Preserve:** Calendar grid/agenda structure, event states and desktop layout.
**Direct cases:** UI-T01-01, UI-T01-03, UI-T01-10, UI-T01-11, UI-T01-12, UI-T02-01, UI-T02-04, UI-T02-07, UI-T02-10, UI-T02-11, UI-T07-01, UI-T07-07, UI-T10-01, UI-T10-02, UI-T12-02, UI-T12-11, UI-T12-12
**Case candidates:** UI-T01-01, UI-T01-03, UI-T01-10, UI-T01-11, UI-T01-12, UI-T02-01, UI-T02-04, UI-T02-07, UI-T02-10, UI-T02-11, UI-T07-01, UI-T07-07, UI-T10-01, UI-T10-02, UI-T12-02, UI-T12-07, UI-T12-09, UI-T12-11, UI-T12-12.
**Static scene seeds:** Bind actual consuming scenes in B00; no fabricated screen.
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### CS-011 — `apps/web/src/features/school/timetable/Timetable.module.css`
**Allowed region:** `.dayOption; .dayStrip; .weekControls; .lesson; .dayGroups`. **Class:** CHANGE/REUSE.
**Placement:** 42px dayOption -> hit target; day strip uses width formula and scroll, arrows shared icon buttons; stable time/lesson grouping.
**Preserve:** Current timetable day jump, week content, RTL arrows and data layout.
**Direct cases:** UI-T02-07, UI-T10-01, UI-T10-02, UI-T12-02, UI-T12-12
**Case candidates:** UI-T02-07, UI-T10-01, UI-T10-02, UI-T12-02, UI-T12-07, UI-T12-09, UI-T12-12.
**Static scene seeds:** Bind actual consuming scenes in B00; no fabricated screen.
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### WR-026 — `apps/web/src/app/[locale]/school/more/calendar/page.tsx`
**Allowed region:** `CalendarPage -> SchoolCalendar`. **Class:** CHANGE/REUSE.
**Placement:** School-year/calendar browse shows owning tabs; edits modal/task as actual mode; header back; no compact nav minimization.
**Preserve:** Calendar permission, current year/date model.
**Direct cases:** No direct source case; apply actual scene/profile obligations below.
**Case candidates:** UI-T01-01, UI-T01-03, UI-T02-01, UI-T02-10, UI-T02-11, UI-T03-05, UI-T04-04, UI-T04-05, UI-T05-01, UI-T06-01, UI-T06-02, UI-T06-03, UI-T07-01, UI-T07-02, UI-T07-03, UI-T07-04, UI-T07-06, UI-T07-07, UI-T08-11, UI-T09-06, UI-T09-11, UI-T10-01, UI-T10-02, UI-T10-03, UI-T10-04, UI-T10-07, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-05, UI-T12-07, UI-T12-09, UI-T12-11.
**Static scene seeds:** W-026-school-year-calendar, W-026-calendar-year-day-settings, W-026-calendar-modal
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### WR-047 — `apps/web/src/app/[locale]/school/more/timetable/page.tsx`
**Allowed region:** `TimetablePage -> Timetable`. **Class:** CHANGE/REUSE.
**Placement:** Week browse shows tabs; timetable/room editor hides tabs; no compact nav in grid.
**Preserve:** Timetable scope and date/room data.
**Direct cases:** No direct source case; apply actual scene/profile obligations below.
**Case candidates:** UI-T01-01, UI-T02-07, UI-T02-10, UI-T03-05, UI-T04-04, UI-T05-01, UI-T06-01, UI-T06-02, UI-T06-03, UI-T06-08, UI-T08-17, UI-T10-01, UI-T10-02, UI-T10-03, UI-T10-04, UI-T10-05, UI-T10-06, UI-T10-07, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-04, UI-T12-07, UI-T12-09, UI-T12-11.
**Static scene seeds:** W-047-weekly-timetable, W-047-timetable-editor, W-047-rooms-editor
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### WF-061 — `apps/web/src/features/school/Calendar.tsx`
**Allowed region:** `SchoolCalendar@171; Modal@149; WeekSelector@159; Notice@143`. **Class:** CHANGE/REUSE.
**Placement:** Month header arrows shared icon buttons; day grid and agenda; Modal replaced by common sheet/dialog with localized Close, focus restore and dirty guard; WeekSelector scrolls when too narrow; settings/day edits keep current scope.
**Preserve:** School date model, year/calendar exception operations, warning and confirmation semantics.
**Direct cases:** UI-T01-03, UI-T02-01, UI-T02-10, UI-T02-11, UI-T04-05, UI-T06-02, UI-T07-01, UI-T07-02, UI-T07-03, UI-T07-04, UI-T07-06, UI-T07-07, UI-T08-11, UI-T09-06, UI-T09-11, UI-T10-01, UI-T10-02, UI-T10-03, UI-T10-04, UI-T10-07, UI-T12-03, UI-T12-05, UI-T12-11
**Case candidates:** UI-T01-01, UI-T01-03, UI-T02-01, UI-T02-10, UI-T02-11, UI-T03-05, UI-T04-04, UI-T04-05, UI-T05-01, UI-T06-01, UI-T06-02, UI-T06-03, UI-T07-01, UI-T07-02, UI-T07-03, UI-T07-04, UI-T07-06, UI-T07-07, UI-T08-11, UI-T09-06, UI-T09-11, UI-T10-01, UI-T10-02, UI-T10-03, UI-T10-04, UI-T10-07, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-05, UI-T12-07, UI-T12-09, UI-T12-11.
**Static scene seeds:** W-026-school-year-calendar, W-026-calendar-year-day-settings, W-026-calendar-modal
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### WF-078 — `apps/web/src/features/school/timetable/Timetable.tsx`
**Allowed region:** `Timetable@33; WeekRows@158`. **Class:** CHANGE/REUSE.
**Placement:** Week header and date controls, scrollable strip using D12 width formula; selected day, existing day anchors and grouped lesson times; existing load region week skeleton.
**Preserve:** Date, timetable query and role-specific available functions.
**Direct cases:** UI-T02-07, UI-T06-02, UI-T08-17, UI-T10-01, UI-T10-02, UI-T10-04, UI-T10-05, UI-T10-06
**Case candidates:** UI-T01-01, UI-T02-07, UI-T02-10, UI-T06-02, UI-T08-17, UI-T10-01, UI-T10-02, UI-T10-03, UI-T10-04, UI-T10-05, UI-T10-06, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-07, UI-T12-09, UI-T12-11.
**Static scene seeds:** W-047-weekly-timetable
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### WF-079 — `apps/web/src/features/school/timetable/TimetableEditor.tsx`
**Allowed region:** `TimetableEditor@32; RoomsEditor@244; RoomForm@258`. **Class:** CHANGE/REUSE.
**Placement:** Editor frame; current schedule rows, time/room field and assignment controls; keep data-table horizontal scroll local; shared room editor and action area.
**Preserve:** Slot edit/room rules, conflict checks, order and persistence.
**Direct cases:** UI-T10-06, UI-T10-07
**Case candidates:** UI-T01-01, UI-T02-10, UI-T03-05, UI-T04-04, UI-T05-01, UI-T06-01, UI-T06-03, UI-T06-08, UI-T10-06, UI-T10-07, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-04, UI-T12-07, UI-T12-09.
**Static scene seeds:** W-047-timetable-editor, W-047-rooms-editor
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### WF-080 — `apps/web/src/features/school/timetable/shared.tsx`
**Allowed region:** `useTimetableRead@45; TimetableRead@68`. **Class:** CHANGE/REUSE.
**Placement:** TimetableRead uses existing state and week-specific AsyncSurface; hook unchanged.
**Preserve:** Read/caching, requests and refresh contract.
**Direct cases:** No direct source case; apply actual scene/profile obligations below.
**Case candidates:** UI-T12-07, UI-T12-09.
**Static scene seeds:** Bind actual consuming scenes in B00; no fabricated screen.
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### AK-071 — `apps/android/app/src/main/java/de/madrasty/app/school/CalendarScreen.kt`
**Allowed region:** `CalendarScreen@84; SettingsForm@144; YearForm@170; DayForm@206; Field@270; Submit@276`. **Class:** CHANGE/REUSE.
**Placement:** Native shared calendar header/day grid and selection state; settings/year/day editor modes use task/sheet as appropriate; localized close, focus, calendar skeleton.
**Preserve:** School year, exception, date rules and existing save paths.
**Direct cases:** UI-T02-01, UI-T02-11, UI-T07-01, UI-T07-07, UI-T09-06, UI-T10-01, UI-T10-02, UI-T10-03, UI-T10-04, UI-T10-07, UI-T12-11
**Case candidates:** UI-T01-01, UI-T02-01, UI-T02-10, UI-T02-11, UI-T03-05, UI-T04-04, UI-T05-01, UI-T06-01, UI-T06-03, UI-T07-01, UI-T07-03, UI-T07-06, UI-T07-07, UI-T09-06, UI-T10-01, UI-T10-02, UI-T10-03, UI-T10-04, UI-T10-07, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-07, UI-T12-09, UI-T12-11.
**Static scene seeds:** A-023-school-year-calendar, A-023-calendar-settings-editor, A-023-calendar-overlay
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### AK-079 — `apps/android/app/src/main/java/de/madrasty/app/school/TimetableEditor.kt`
**Allowed region:** `TimetableEditor@36; RoomsEditor@264`. **Class:** CHANGE/REUSE.
**Placement:** Native task frame with stable dense rows, room/time controls, local table scroll, save feedback.
**Preserve:** Slots, room constraints, edit queue and conflict handling.
**Direct cases:** UI-T10-06, UI-T10-07
**Case candidates:** UI-T01-01, UI-T02-10, UI-T03-05, UI-T04-04, UI-T05-01, UI-T06-01, UI-T06-03, UI-T06-08, UI-T10-06, UI-T10-07, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-04, UI-T12-07, UI-T12-09.
**Static scene seeds:** A-037-timetable-editor, A-037-rooms-editor
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### AK-080 — `apps/android/app/src/main/java/de/madrasty/app/school/TimetableScreen.kt`
**Allowed region:** `TimetableScreen@57; WeekRows@179`. **Class:** CHANGE/REUSE.
**Placement:** Replace compressed seven-day TextButton row at 184–187 with scrollable accessible strip if needed; shared date controls and grouped lesson times; existing week selection anchor.
**Preserve:** Timetable dates, day and class scope, existing teaching data.
**Direct cases:** UI-T02-07, UI-T08-17, UI-T09-06, UI-T10-01, UI-T10-02, UI-T10-05, UI-T10-06, UI-T11-02
**Case candidates:** UI-T01-01, UI-T02-07, UI-T02-10, UI-T08-17, UI-T09-06, UI-T10-01, UI-T10-02, UI-T10-03, UI-T10-04, UI-T10-05, UI-T10-06, UI-T11-02, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-07, UI-T12-09, UI-T12-11.
**Static scene seeds:** A-037-weekly-timetable
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

## B07-I02
Academics and attendance consumer integration

### WR-014 — `apps/web/src/app/[locale]/school/children/[childId]/attendance/page.tsx`
**Allowed region:** `ChildAttendancePage -> AttendanceHistory`. **Class:** CHANGE/REUSE.
**Placement:** Browse detail under Children tab, retain tabs and header back; correction task if existing hides tabs.
**Preserve:** Child authorization and filters.
**Direct cases:** No direct source case; apply actual scene/profile obligations below.
**Case candidates:** UI-T01-01, UI-T01-06, UI-T02-06, UI-T02-10, UI-T03-02, UI-T04-06, UI-T06-02, UI-T06-11, UI-T10-04, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-07, UI-T12-09.
**Static scene seeds:** W-014-child-attendance-history, W-014-attendance-record
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### WR-015 — `apps/web/src/app/[locale]/school/children/[childId]/excuse/page.tsx`
**Allowed region:** `ChildExcusePage -> FamilyExcuse`. **Class:** CHANGE/REUSE.
**Placement:** Task editor; hide tabs; header cancel/back and existing bottom submit.
**Preserve:** Authorized child and date.
**Direct cases:** No direct source case; apply actual scene/profile obligations below.
**Case candidates:** UI-T01-01, UI-T02-10, UI-T03-05, UI-T04-04, UI-T05-01, UI-T06-01, UI-T06-03, UI-T06-07, UI-T11-07, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-07, UI-T12-09.
**Static scene seeds:** W-015-family-excuse
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### WR-020 — `apps/web/src/app/[locale]/school/more/academics/page.tsx`
**Allowed region:** `AcademicWorkPage -> TeachingActivity`. **Class:** CHANGE/REUSE.
**Placement:** Browse activity list/detail shows tabs; existing edit mode hides tabs; preserve redirect to oversight.
**Preserve:** Role guards and current routing.
**Direct cases:** No direct source case; apply actual scene/profile obligations below.
**Case candidates:** UI-T01-01, UI-T01-06, UI-T02-09, UI-T02-10, UI-T03-02, UI-T03-05, UI-T04-02, UI-T04-04, UI-T04-06, UI-T05-01, UI-T06-01, UI-T06-03, UI-T09-08, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-07, UI-T12-09.
**Static scene seeds:** W-020-teaching-activity, W-020-activity-detail, W-020-activity-editor
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### WR-022 — `apps/web/src/app/[locale]/school/more/attendance/history/page.tsx`
**Allowed region:** `StaffAttendanceHistoryPage -> AttendanceHistory`. **Class:** CHANGE/REUSE.
**Placement:** History browse/detail shows owning tabs; correction editor hides tabs.
**Preserve:** Authorization and date/class filters.
**Direct cases:** No direct source case; apply actual scene/profile obligations below.
**Case candidates:** UI-T01-01, UI-T01-06, UI-T02-06, UI-T02-09, UI-T02-10, UI-T03-02, UI-T03-05, UI-T04-02, UI-T04-04, UI-T04-06, UI-T05-01, UI-T06-01, UI-T06-02, UI-T06-03, UI-T06-11, UI-T09-08, UI-T10-04, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-07, UI-T12-09.
**Static scene seeds:** W-022-attendance-history, W-022-history-detail, W-022-history-correction
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### WR-028 — `apps/web/src/app/[locale]/school/more/curriculum/page.tsx`
**Allowed region:** `CurriculumPage -> Curriculum`. **Class:** CHANGE/REUSE.
**Placement:** Browse subject/lesson shows tabs; actual editor hides tabs; retain admin redirect.
**Preserve:** Authorization and route selection.
**Direct cases:** No direct source case; apply actual scene/profile obligations below.
**Case candidates:** UI-T01-01, UI-T01-06, UI-T02-09, UI-T02-10, UI-T03-02, UI-T03-05, UI-T04-02, UI-T04-04, UI-T04-06, UI-T05-01, UI-T06-01, UI-T06-03, UI-T09-08, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-07, UI-T12-09.
**Static scene seeds:** W-028-curriculum-catalog, W-028-lesson-detail, W-028-subject-lesson-edit
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### WR-030 — `apps/web/src/app/[locale]/school/more/evaluations/page.tsx`
**Allowed region:** `EvaluationsPage -> Evaluations`. **Class:** CHANGE/REUSE.
**Placement:** Browse list/detail shows tabs; draft/publish edit hides tabs; admin redirect unchanged.
**Preserve:** Evaluation access and route args.
**Direct cases:** No direct source case; apply actual scene/profile obligations below.
**Case candidates:** UI-T01-01, UI-T01-06, UI-T02-09, UI-T02-10, UI-T03-02, UI-T03-05, UI-T04-02, UI-T04-04, UI-T04-06, UI-T05-01, UI-T06-01, UI-T06-03, UI-T06-07, UI-T09-04, UI-T09-08, UI-T09-13, UI-T11-07, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-07, UI-T12-09.
**Static scene seeds:** W-030-evaluation-list, W-030-evaluation-detail, W-030-evaluation-draft-review
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### WR-032 — `apps/web/src/app/[locale]/school/more/exams/page.tsx`
**Allowed region:** `ExamPage -> Exams`. **Class:** CHANGE/REUSE.
**Placement:** Browse list/detail shows tabs; exam editor and mark task hide tabs; preserve redirect.
**Preserve:** Exam authorization and target.
**Direct cases:** No direct source case; apply actual scene/profile obligations below.
**Case candidates:** UI-T01-01, UI-T01-06, UI-T02-05, UI-T02-09, UI-T02-10, UI-T03-02, UI-T03-05, UI-T04-02, UI-T04-04, UI-T04-06, UI-T05-01, UI-T06-01, UI-T06-03, UI-T06-08, UI-T09-04, UI-T09-08, UI-T09-13, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-04, UI-T12-07, UI-T12-09.
**Static scene seeds:** W-032-exam-list, W-032-exam-detail, W-032-exam-editor-review, W-032-exam-marks
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### WR-035 — `apps/web/src/app/[locale]/school/more/grading/page.tsx`
**Allowed region:** `GradebookPage -> Gradebook`. **Class:** CHANGE/REUSE.
**Placement:** Inbox browse shows tabs; grade roster and individual editor task hides tabs; preserve admin redirect.
**Preserve:** Assessment/grade scope and existing route.
**Direct cases:** No direct source case; apply actual scene/profile obligations below.
**Case candidates:** UI-T01-01, UI-T01-06, UI-T02-04, UI-T02-08, UI-T02-09, UI-T02-10, UI-T03-02, UI-T03-05, UI-T04-02, UI-T04-04, UI-T04-05, UI-T04-07, UI-T05-01, UI-T05-02, UI-T05-03, UI-T05-04, UI-T05-05, UI-T06-01, UI-T06-02, UI-T06-03, UI-T06-08, UI-T06-10, UI-T07-07, UI-T08-06, UI-T09-04, UI-T09-08, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-04, UI-T12-07, UI-T12-08, UI-T12-09, UI-T12-10, UI-T12-13.
**Static scene seeds:** W-035-grading-inbox, W-035-grade-roster, W-035-individual-grade
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### WR-036 — `apps/web/src/app/[locale]/school/more/homework/page.tsx`
**Allowed region:** `HomeworkPage -> Homework`. **Class:** CHANGE/REUSE.
**Placement:** Browse shows tabs and eligible long-list compact nav; work editor hides tabs; preserve admin redirect.
**Preserve:** Homework access and target.
**Direct cases:** No direct source case; apply actual scene/profile obligations below.
**Case candidates:** UI-T01-01, UI-T01-06, UI-T02-03, UI-T02-09, UI-T02-10, UI-T03-02, UI-T03-05, UI-T04-02, UI-T04-04, UI-T04-06, UI-T05-01, UI-T05-04, UI-T06-01, UI-T06-03, UI-T06-07, UI-T08-08, UI-T09-04, UI-T09-08, UI-T09-13, UI-T11-07, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-07, UI-T12-09.
**Static scene seeds:** W-036-homework-list, W-036-homework-detail, W-036-homework-editor
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### WR-042 — `apps/web/src/app/[locale]/school/more/oversight/page.tsx`
**Allowed region:** `OversightPage -> AdminClassMonitor`. **Class:** CHANGE/REUSE.
**Placement:** Class/student browse shows tabs; any current correction task hides tabs.
**Preserve:** Existing monitoring rights and filters.
**Direct cases:** UI-T03-09
**Case candidates:** UI-T01-01, UI-T01-06, UI-T02-09, UI-T02-10, UI-T03-02, UI-T03-09, UI-T04-02, UI-T04-06, UI-T06-04, UI-T09-03, UI-T09-08, UI-T09-13, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-07, UI-T12-09.
**Static scene seeds:** W-042-class-monitor, W-042-class-detail, W-042-student-detail
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### WR-045 — `apps/web/src/app/[locale]/school/more/reports/page.tsx`
**Allowed region:** `AcademicReportPage -> AcademicReport`. **Class:** CHANGE/REUSE.
**Placement:** Read-only academic report retains owning tabs; header back; scope filters in content.
**Preserve:** Report permissions and admin redirect.
**Direct cases:** No direct source case; apply actual scene/profile obligations below.
**Case candidates:** UI-T01-01, UI-T01-06, UI-T02-10, UI-T03-02, UI-T04-06, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-06, UI-T12-07, UI-T12-09, UI-T12-13.
**Static scene seeds:** W-045-academic-report
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### WF-001 — `apps/web/src/features/academics/AcademicReport.tsx`
**Allowed region:** `AcademicReport@47; GuardianYearReport@93; GuardianYearChoice@97; PupilSearch@113; ReportPanel@141; ReportBody@172; SourceRow@243`. **Class:** CHANGE/REUSE.
**Placement:** Filter/scope in header; report metrics and grouped sources, clear score alignment, source link row; actual report skeleton; no fabricated series.
**Preserve:** Existing report calculations, year/pupil/child scope and source links.
**Direct cases:** UI-T12-06, UI-T12-13
**Case candidates:** UI-T01-01, UI-T01-06, UI-T02-10, UI-T03-02, UI-T04-06, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-06, UI-T12-07, UI-T12-09, UI-T12-13.
**Static scene seeds:** W-045-academic-report
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### WF-002 — `apps/web/src/features/academics/AssessmentScope.tsx`
**Allowed region:** `AssessmentScope@15`. **Class:** CHANGE/REUSE.
**Placement:** Shared selection controls for existing class/subject/assessment; label and selected check; no new choices.
**Preserve:** Scope options, callbacks and validity.
**Direct cases:** UI-T01-04, UI-T06-05, UI-T07-02
**Case candidates:** UI-T01-01, UI-T01-04, UI-T01-08, UI-T01-12, UI-T02-10, UI-T03-01, UI-T03-02, UI-T03-03, UI-T03-04, UI-T03-05, UI-T03-06, UI-T03-07, UI-T03-08, UI-T03-09, UI-T03-10, UI-T04-01, UI-T04-02, UI-T04-03, UI-T04-04, UI-T04-05, UI-T04-06, UI-T04-07, UI-T04-08, UI-T04-09, UI-T04-10, UI-T05-05, UI-T05-06, UI-T06-05, UI-T06-08, UI-T07-02, UI-T07-03, UI-T07-04, UI-T07-06, UI-T07-07, UI-T07-08, UI-T08-01, UI-T08-02, UI-T08-03, UI-T08-04, UI-T08-05, UI-T08-09, UI-T08-10, UI-T08-12, UI-T08-14, UI-T08-16, UI-T08-17, UI-T09-07, UI-T09-11, UI-T11-04, UI-T11-06, UI-T11-07, UI-T11-10, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-07, UI-T12-08, UI-T12-09, UI-T12-10, UI-T12-11, UI-T12-12, UI-T12-14.
**Static scene seeds:** W-NEST-scope-sheet
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### WF-003 — `apps/web/src/features/academics/Curriculum.tsx`
**Allowed region:** `Curriculum@56; CurriculumCatalog@77; SubjectEditor@170; LessonEditor@202; LessonBody@252; LessonDetails@261`. **Class:** CHANGE/REUSE.
**Placement:** Subject/lesson grouped disclosure, real detail; editor field groups and action area, contextual loading.
**Preserve:** Existing curriculum access, catalog hierarchy and edits.
**Direct cases:** No direct source case; apply actual scene/profile obligations below.
**Case candidates:** UI-T01-01, UI-T01-06, UI-T02-09, UI-T02-10, UI-T03-02, UI-T03-05, UI-T04-02, UI-T04-04, UI-T04-06, UI-T05-01, UI-T06-01, UI-T06-03, UI-T09-08, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-07, UI-T12-09.
**Static scene seeds:** W-028-curriculum-catalog, W-028-lesson-detail, W-028-subject-lesson-edit
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### WF-004 — `apps/web/src/features/academics/Evaluations.tsx`
**Allowed region:** `Evaluations@38; EvaluationList@48; FieldsEditor@79; DraftForm@94; Values@134; EvaluationDetails@144; PublishReview@182`. **Class:** CHANGE/REUSE.
**Placement:** Assessment list/detail, editor fields and dense value rows; publish review shared confirmation; success only after response.
**Preserve:** Evaluation fields, draft/publish logic, scope and scores.
**Direct cases:** UI-T06-07, UI-T09-04, UI-T09-13, UI-T11-07
**Case candidates:** UI-T01-01, UI-T01-06, UI-T02-09, UI-T02-10, UI-T03-02, UI-T03-05, UI-T04-02, UI-T04-04, UI-T04-06, UI-T05-01, UI-T06-01, UI-T06-03, UI-T06-07, UI-T09-04, UI-T09-08, UI-T09-13, UI-T11-07, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-07, UI-T12-09.
**Static scene seeds:** W-030-evaluation-list, W-030-evaluation-detail, W-030-evaluation-draft-review
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### WF-005 — `apps/web/src/features/academics/ExamMarks.tsx`
**Allowed region:** `ExamMarks@18; ExamMark@84`. **Class:** CHANGE/REUSE.
**Placement:** Score roster and individual editor, numeric input and full-row selection; stable edit identity; actual marks roster loading.
**Preserve:** Marks parsing, validations, revision/correction rules.
**Direct cases:** UI-T02-05
**Case candidates:** UI-T01-01, UI-T02-05, UI-T02-10, UI-T03-05, UI-T04-04, UI-T06-08, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-04, UI-T12-07, UI-T12-09.
**Static scene seeds:** W-032-exam-marks
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### WF-006 — `apps/web/src/features/academics/Exams.tsx`
**Allowed region:** `ExamRoomPicker@20; ParentExamGroup@25; Exams@33; ExamList@47; ExamDetails@75; ExamForm@111; ScheduleReview@147`. **Class:** CHANGE/REUSE.
**Placement:** Exam group rows with date/time and state; room selection shared; exam form date fields; schedule review dialog; publish feedback.
**Preserve:** Exam scheduling, room availability, result access and existing review.
**Direct cases:** UI-T09-04, UI-T09-13
**Case candidates:** UI-T01-01, UI-T01-06, UI-T02-09, UI-T02-10, UI-T03-02, UI-T03-05, UI-T04-02, UI-T04-04, UI-T04-06, UI-T05-01, UI-T06-01, UI-T06-03, UI-T09-04, UI-T09-08, UI-T09-13, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-07, UI-T12-09.
**Static scene seeds:** W-032-exam-list, W-032-exam-detail, W-032-exam-editor-review
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### WF-007 — `apps/web/src/features/academics/Gradebook.tsx`
**Allowed region:** `Gradebook@34; GradeSheet@107; IndividualGrade@198`. **Class:** CHANGE/REUSE.
**Placement:** At roster: identity column + score field, stable keys, 48 min controls; no rolling values in edits; individual grade editor, existing save actions; roster loading only when existing async.
**Preserve:** Grade validation, draft, source and update requests.
**Direct cases:** UI-T02-04, UI-T02-08, UI-T02-10, UI-T04-04, UI-T04-05, UI-T04-07, UI-T05-01, UI-T05-02, UI-T05-03, UI-T05-04, UI-T05-05, UI-T06-01, UI-T06-02, UI-T06-03, UI-T06-08, UI-T06-10, UI-T07-07, UI-T08-06, UI-T09-04, UI-T12-01, UI-T12-04, UI-T12-08, UI-T12-10, UI-T12-13
**Case candidates:** UI-T01-01, UI-T01-06, UI-T02-04, UI-T02-08, UI-T02-09, UI-T02-10, UI-T03-02, UI-T03-05, UI-T04-02, UI-T04-04, UI-T04-05, UI-T04-07, UI-T05-01, UI-T05-02, UI-T05-03, UI-T05-04, UI-T05-05, UI-T06-01, UI-T06-02, UI-T06-03, UI-T06-08, UI-T06-10, UI-T07-07, UI-T08-06, UI-T09-04, UI-T09-08, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-04, UI-T12-07, UI-T12-08, UI-T12-09, UI-T12-10, UI-T12-13.
**Static scene seeds:** W-035-grading-inbox, W-035-grade-roster, W-035-individual-grade
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### WF-008 — `apps/web/src/features/academics/Homework.tsx`
**Allowed region:** `Homework@36; StaffHomework@57; WorkList@81; HomeworkDetails@120; HomeworkForm@153`. **Class:** CHANGE/REUSE.
**Placement:** Grouped subject/work rows with disclosure; detail content card; actual editor form and publishing controls; eligible clean list compact nav.
**Preserve:** Work IDs, scope, assignment publication and current results.
**Direct cases:** UI-T02-03, UI-T05-04, UI-T06-07, UI-T08-08, UI-T09-04, UI-T09-08, UI-T09-13, UI-T11-07
**Case candidates:** UI-T01-01, UI-T01-06, UI-T02-03, UI-T02-09, UI-T02-10, UI-T03-02, UI-T03-05, UI-T04-02, UI-T04-04, UI-T04-06, UI-T05-01, UI-T05-04, UI-T06-01, UI-T06-03, UI-T06-07, UI-T08-08, UI-T09-04, UI-T09-08, UI-T09-13, UI-T11-07, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-07, UI-T12-09.
**Static scene seeds:** W-036-homework-list, W-036-homework-detail, W-036-homework-editor
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### WF-009 — `apps/web/src/features/academics/TeachingActivity.tsx`
**Allowed region:** `TeachingActivity@38; StaffWork@57; TeachingPanel@86; TeachingForm@107; ActivitiesPanel@159; NewActivity@194; ActivityRoster@217; ActivityMark@230`. **Class:** CHANGE/REUSE.
**Placement:** Teaching/activity groups, existing editor and roster controls; dense marks and actual confirmation; use scope picker and loading variants.
**Preserve:** Activity type, teaching log, mark and publication rules.
**Direct cases:** No direct source case; apply actual scene/profile obligations below.
**Case candidates:** UI-T01-01, UI-T01-06, UI-T02-09, UI-T02-10, UI-T03-02, UI-T03-05, UI-T04-02, UI-T04-04, UI-T04-06, UI-T05-01, UI-T06-01, UI-T06-03, UI-T09-08, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-07, UI-T12-09.
**Static scene seeds:** W-020-teaching-activity, W-020-activity-detail, W-020-activity-editor
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### WF-010 — `apps/web/src/features/academics/shared.tsx`
**Allowed region:** `AcademicReadError@73; AcademicPageItems@77; AcademicOfferingScope@94; AcademicScopeValue@103`. **Class:** CHANGE/REUSE.
**Placement:** Shared academic error/empty and scoped row presentation; re-use controls in callers.
**Preserve:** Existing scope parsing, error mapping, pagination/data.
**Direct cases:** No direct source case; apply actual scene/profile obligations below.
**Case candidates:** UI-T12-07, UI-T12-09.
**Static scene seeds:** Bind actual consuming scenes in B00; no fabricated screen.
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### WF-011 — `apps/web/src/features/attendance/AttendanceHistory.tsx`
**Allowed region:** `AttendanceDateField@48; AttendanceHistory@78; HistoryRows@176; AttendanceSummary@244; RecordHistory@266`. **Class:** CHANGE/REUSE.
**Placement:** Date filters use Shared DateField, history grouped by existing date, summary metrics, details/correction editor and retry; retain date/query context.
**Preserve:** History scope, corrections, attendance values, existing reason choices.
**Direct cases:** UI-T06-02, UI-T10-04
**Case candidates:** UI-T01-01, UI-T01-06, UI-T02-06, UI-T02-09, UI-T02-10, UI-T03-02, UI-T03-05, UI-T04-02, UI-T04-04, UI-T04-06, UI-T05-01, UI-T06-01, UI-T06-02, UI-T06-03, UI-T06-11, UI-T09-08, UI-T10-04, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-07, UI-T12-09.
**Static scene seeds:** W-014-child-attendance-history, W-014-attendance-record, W-022-attendance-history, W-022-history-detail, W-022-history-correction
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### WF-012 — `apps/web/src/features/attendance/CachedAttendance.tsx`
**Allowed region:** `CachedAttendance@15`. **Class:** CHANGE/REUSE.
**Placement:** Cached roster and stale/unsent indicators from actual cache; editor control style identical to live roster; visible recovery and lock.
**Preserve:** Offline cache/draft behavior, timestamps, encryption and retry.
**Direct cases:** UI-T09-10
**Case candidates:** UI-T01-01, UI-T02-10, UI-T09-09, UI-T09-10, UI-T09-11, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-05, UI-T12-07, UI-T12-09.
**Static scene seeds:** W-NEST-cached-attendance
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### WF-013 — `apps/web/src/features/attendance/DailySheet.tsx`
**Allowed region:** `DailyAttendance@54; Pending@134; Sheet@182`. **Class:** CHANGE/REUSE.
**Placement:** Class/date scope at top, student roster rows with existing attendance statuses; cold roster skeleton, pending/offline state near roster, action area and full-row confirmation; disable refresh during dirty editing.
**Preserve:** Draft controller, save/approval/reconciliation, offline behavior and actual status choices.
**Direct cases:** UI-T02-04, UI-T02-10, UI-T03-06, UI-T04-04, UI-T04-05, UI-T04-07, UI-T05-01, UI-T05-02, UI-T05-03, UI-T05-04, UI-T05-05, UI-T06-08, UI-T06-10, UI-T08-15, UI-T09-04, UI-T09-07, UI-T11-06, UI-T12-10
**Case candidates:** UI-T01-01, UI-T02-04, UI-T02-10, UI-T03-01, UI-T03-04, UI-T03-05, UI-T03-06, UI-T04-01, UI-T04-04, UI-T04-05, UI-T04-07, UI-T05-01, UI-T05-02, UI-T05-03, UI-T05-04, UI-T05-05, UI-T06-08, UI-T06-10, UI-T08-07, UI-T08-15, UI-T09-03, UI-T09-04, UI-T09-07, UI-T11-06, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-04, UI-T12-07, UI-T12-09, UI-T12-10.
**Static scene seeds:** W-ROOT-attendance, W-NEST-daily-attendance-editor
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### WF-014 — `apps/web/src/features/attendance/FamilyExcuse.tsx`
**Allowed region:** `FamilyExcuse@22`. **Class:** CHANGE/REUSE.
**Placement:** Existing child/date context header, reason field and attachment if present, primary submit, inline errors and pending status.
**Preserve:** Excuse request, authorization, dates and status.
**Direct cases:** UI-T06-07, UI-T11-07
**Case candidates:** UI-T01-01, UI-T02-10, UI-T03-05, UI-T04-04, UI-T05-01, UI-T06-01, UI-T06-03, UI-T06-07, UI-T11-07, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-07, UI-T12-09.
**Static scene seeds:** W-015-family-excuse
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### WF-015 — `apps/web/src/features/attendance/RowDetails.tsx`
**Allowed region:** `RowDetails@20`. **Class:** CHANGE/REUSE.
**Placement:** Read-only record details in grouped rows with existing correction action; editor only when existing correction opened.
**Preserve:** Authorization, row details and correction behavior.
**Direct cases:** UI-T02-06, UI-T06-11
**Case candidates:** UI-T01-01, UI-T01-06, UI-T02-06, UI-T02-10, UI-T03-02, UI-T03-05, UI-T04-04, UI-T04-06, UI-T05-01, UI-T06-01, UI-T06-02, UI-T06-03, UI-T06-11, UI-T10-04, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-07, UI-T12-09.
**Static scene seeds:** W-014-attendance-record, W-022-history-detail, W-022-history-correction, W-NEST-attendance-row-details
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### AK-002 — `apps/android/app/src/main/java/de/madrasty/app/academics/AcademicReportScreen.kt`
**Allowed region:** `AcademicReportScreen@65; ReportFilters@84; GuardianYearReport@104; LinkedReportChild@127; ReportPupilSearch@143; FilteredReport@167`. **Class:** CHANGE/REUSE.
**Placement:** Shared header, scope/year/filter rows, report skeleton and grouped result; no duplicated back button.
**Preserve:** Existing child/year/pupil filters, report data and source routing.
**Direct cases:** No direct source case; apply actual scene/profile obligations below.
**Case candidates:** UI-T01-01, UI-T01-06, UI-T02-10, UI-T03-02, UI-T04-06, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-06, UI-T12-07, UI-T12-09.
**Static scene seeds:** A-034-academic-report
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### AK-003 — `apps/android/app/src/main/java/de/madrasty/app/academics/ActivityWork.kt`
**Allowed region:** `ActivityWork@37; NewActivityForm@78; ActivityRoster@96; ActivityMarkEditor@117; ActivityCorrections@157; ScoreField@170`. **Class:** CHANGE/REUSE.
**Placement:** Activity editor and roster controls, stable identity, shared numeric field and confirmation; no new score rules.
**Preserve:** Activity marks, drafts, corrections and validations.
**Direct cases:** No direct source case; apply actual scene/profile obligations below.
**Case candidates:** UI-T01-01, UI-T01-06, UI-T02-09, UI-T02-10, UI-T03-02, UI-T03-05, UI-T04-02, UI-T04-04, UI-T05-01, UI-T06-01, UI-T06-03, UI-T06-08, UI-T09-08, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-04, UI-T12-07, UI-T12-09.
**Static scene seeds:** A-033-teaching-activity, A-033-activity-roster, A-033-activity-editor
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### AK-004 — `apps/android/app/src/main/java/de/madrasty/app/academics/AdminClassMonitorScreen.kt`
**Allowed region:** `AdminClassMonitorScreen@70; MonitorSections@163; MonitorScore@181; MonitorRows@186`. **Class:** CHANGE/REUSE.
**Placement:** Class/student list and read detail, grouped academic/attendance data, search/filter; existing editor only when provided.
**Preserve:** Monitor rights, current year/class/student, marks and attendance data.
**Direct cases:** UI-T09-03, UI-T09-13
**Case candidates:** UI-T01-01, UI-T01-06, UI-T02-09, UI-T02-10, UI-T03-02, UI-T04-02, UI-T04-06, UI-T09-03, UI-T09-08, UI-T09-13, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-07, UI-T12-09.
**Static scene seeds:** A-029-class-monitor, A-029-class-monitor-detail
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### AK-005 — `apps/android/app/src/main/java/de/madrasty/app/academics/AssessmentScope.kt`
**Allowed region:** `AssessmentScope@35`. **Class:** CHANGE/REUSE.
**Placement:** Shared native scope selector, selected indicator and full row hit area.
**Preserve:** Scope options, validity and selection callbacks.
**Direct cases:** UI-T01-04, UI-T06-05, UI-T07-02
**Case candidates:** UI-T01-04, UI-T06-05, UI-T07-02, UI-T12-07, UI-T12-09.
**Static scene seeds:** Bind actual consuming scenes in B00; no fabricated screen.
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### AK-006 — `apps/android/app/src/main/java/de/madrasty/app/academics/CurriculumScreen.kt`
**Allowed region:** `CurriculumScreen@62; CurriculumCatalog@91; OfferingLessons@200; SubjectForm@229; LessonForm@276; CurriculumLessonDetail@307; LanguageOptions@357; AcademicLessonBody@363; AcademicLongField@371`. **Class:** CHANGE/REUSE.
**Placement:** Subject/lesson grouped rows and disclosure, detail content, shared editors/locale inputs and actions.
**Preserve:** Catalog relationships, subject/lesson permissions and publication.
**Direct cases:** No direct source case; apply actual scene/profile obligations below.
**Case candidates:** UI-T01-01, UI-T01-06, UI-T02-09, UI-T02-10, UI-T03-02, UI-T03-05, UI-T04-02, UI-T04-04, UI-T04-06, UI-T05-01, UI-T06-01, UI-T06-03, UI-T09-08, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-07, UI-T12-09.
**Static scene seeds:** A-030-curriculum-catalog, A-030-lesson-detail, A-030-subject-lesson-editor
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### AK-007 — `apps/android/app/src/main/java/de/madrasty/app/academics/EvaluationScreen.kt`
**Allowed region:** `EvaluationScreen@55; EvaluationList@79; EvaluationDraftForm@150; EvaluationFieldsEditor@192; EvaluationScale@202; EvaluationValues@216; EvaluationDetails@235; EvaluationReview@280; PublicationHistory@322`. **Class:** CHANGE/REUSE.
**Placement:** Evaluation grouped list, edit/review task modes, score rows and publication history; use actual async state and confirmed result.
**Preserve:** Evaluation scale, scores, drafts, publish/review rules.
**Direct cases:** UI-T09-04, UI-T09-13
**Case candidates:** UI-T01-01, UI-T01-06, UI-T02-09, UI-T02-10, UI-T03-02, UI-T03-05, UI-T04-02, UI-T04-04, UI-T04-06, UI-T05-01, UI-T06-01, UI-T06-03, UI-T09-04, UI-T09-08, UI-T09-13, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-07, UI-T12-09.
**Static scene seeds:** A-035-evaluation-list, A-035-evaluation-detail, A-035-evaluation-draft-review
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### AK-008 — `apps/android/app/src/main/java/de/madrasty/app/academics/ExamMarksScreen.kt`
**Allowed region:** `ExamMarksScreen@33; ExamMarkRow@98; ExamMarkForm@127; ExamHistory@174`. **Class:** CHANGE/REUSE.
**Placement:** Roster identity plus numeric fields and individual editor; mark history grouped; keep focus and existing draft data.
**Preserve:** Score limits, existing revisions, save and correction.
**Direct cases:** No direct source case; apply actual scene/profile obligations below.
**Case candidates:** UI-T01-01, UI-T02-10, UI-T03-05, UI-T04-04, UI-T06-08, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-04, UI-T12-07, UI-T12-09.
**Static scene seeds:** A-036-exam-marks
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### AK-009 — `apps/android/app/src/main/java/de/madrasty/app/academics/ExamScreen.kt`
**Allowed region:** `ExamScreen@56; ExamList@81; ExamDetails@153; FamilyExamResult@193; ExamDraftForm@213; ExamScheduleReview@246; ExamRoomPicker@287`. **Class:** CHANGE/REUSE.
**Placement:** Date/result list, detail facts, native room/date selection and editor/review action area.
**Preserve:** Exam dates, room selection, results and publish constraints.
**Direct cases:** UI-T09-04, UI-T09-13
**Case candidates:** UI-T01-01, UI-T01-06, UI-T02-09, UI-T02-10, UI-T03-02, UI-T03-05, UI-T04-02, UI-T04-04, UI-T04-06, UI-T05-01, UI-T06-01, UI-T06-03, UI-T09-04, UI-T09-08, UI-T09-13, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-07, UI-T12-09.
**Static scene seeds:** A-036-exam-list, A-036-exam-detail, A-036-exam-editor
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### AK-010 — `apps/android/app/src/main/java/de/madrasty/app/academics/GradebookScreen.kt`
**Allowed region:** `GradebookScreen@54; GradingInbox@92; GradeRoster@124; TeacherGradeIdentity@227; GradeIndividually@243; GradeHistory@296; GradedCount@334`. **Class:** CHANGE/REUSE.
**Placement:** Inbox group, roster identity/score controls, individual grade task, history and confirmed count; stable keys/focus, no animated editor numbers.
**Preserve:** Gradebook drafts, validation, score and save behavior.
**Direct cases:** UI-T04-04, UI-T05-03, UI-T06-08, UI-T09-04, UI-T12-01, UI-T12-04, UI-T12-08
**Case candidates:** UI-T01-01, UI-T01-06, UI-T02-09, UI-T02-10, UI-T03-02, UI-T03-05, UI-T04-02, UI-T04-04, UI-T05-01, UI-T05-03, UI-T06-01, UI-T06-03, UI-T06-08, UI-T09-04, UI-T09-08, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-04, UI-T12-07, UI-T12-08, UI-T12-09.
**Static scene seeds:** A-032-grading-inbox, A-032-grade-roster, A-032-individual-grade
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### AK-011 — `apps/android/app/src/main/java/de/madrasty/app/academics/HomeworkScreen.kt`
**Allowed region:** `HomeworkScreen@58; FamilyHomework@83; StaffHomework@99; HomeworkList@126; HomeworkDetails@187; FamilyHomeworkResult@218; HomeworkForm@233`. **Class:** CHANGE/REUSE.
**Placement:** Grouped subject/work rows, detail card and existing edit mode; actual skeleton, confirmation and shared scope.
**Preserve:** Homework content, grade/results, publication rights and existing links.
**Direct cases:** UI-T05-04, UI-T08-08, UI-T09-04, UI-T09-08, UI-T09-13
**Case candidates:** UI-T01-01, UI-T01-06, UI-T02-09, UI-T02-10, UI-T03-02, UI-T03-05, UI-T04-02, UI-T04-04, UI-T04-06, UI-T05-01, UI-T05-04, UI-T06-01, UI-T06-03, UI-T08-08, UI-T09-04, UI-T09-08, UI-T09-13, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-07, UI-T12-09.
**Static scene seeds:** A-031-homework-list, A-031-homework-detail, A-031-homework-editor
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### AK-012 — `apps/android/app/src/main/java/de/madrasty/app/academics/ReportBody.kt`
**Allowed region:** `ReportBody@48; ReportAttendance@75; SubjectSummary@84; SummaryPoints@106; ReportSourceRow@113; GuardianReportBody@142; ReportValue@187`. **Class:** CHANGE/REUSE.
**Placement:** Confirmed metrics and score rows, tabular alignment, grouped subject/source rows, preserve exact readable values.
**Preserve:** Report calculations and source references.
**Direct cases:** UI-T12-06
**Case candidates:** UI-T01-01, UI-T01-06, UI-T02-10, UI-T03-02, UI-T04-06, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-06, UI-T12-07, UI-T12-09.
**Static scene seeds:** A-034-academic-report
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### AK-013 — `apps/android/app/src/main/java/de/madrasty/app/academics/TeachingActivityScreen.kt`
**Allowed region:** `TeachingActivityScreen@45; FamilyActivities@66; StaffActivityWork@85; TeachingLog@119; TeachingForm@148; TeachingPlanOptions@185`. **Class:** CHANGE/REUSE.
**Placement:** Grouped activity/log rows, editor and native scope/plan controls; preserve role-specific content.
**Preserve:** Teaching/activity records, options and existing writes.
**Direct cases:** No direct source case; apply actual scene/profile obligations below.
**Case candidates:** UI-T01-01, UI-T01-06, UI-T02-09, UI-T02-10, UI-T03-02, UI-T03-05, UI-T04-02, UI-T04-04, UI-T05-01, UI-T06-01, UI-T06-03, UI-T09-08, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-07, UI-T12-09.
**Static scene seeds:** A-033-teaching-activity, A-033-activity-editor
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### AK-017 — `apps/android/app/src/main/java/de/madrasty/app/attendance/AttendanceHistoryScreen.kt`
**Allowed region:** `SupervisorAttendanceScreen@93; AttendanceHistoryScreen@140; HistoryChildren@169; AttendanceHistoryList@187; FamilyAttendanceSummary@274; AttendanceRecordHistory@316; HistoryCorrectionEditor@345`. **Class:** CHANGE/REUSE.
**Placement:** Date/child filters, grouped history and confirmed summary; record detail and existing correction form; local scoped loading/retry.
**Preserve:** Permissions, dates, child/class query and corrections.
**Direct cases:** No direct source case; apply actual scene/profile obligations below.
**Case candidates:** UI-T01-01, UI-T01-06, UI-T02-09, UI-T02-10, UI-T03-02, UI-T03-05, UI-T04-02, UI-T04-04, UI-T04-06, UI-T05-01, UI-T06-01, UI-T06-03, UI-T06-11, UI-T09-08, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-07, UI-T12-09.
**Static scene seeds:** A-025-attendance-review, A-025-attendance-correction, A-026-attendance-history, A-026-attendance-record, A-026-history-correction
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### AK-018 — `apps/android/app/src/main/java/de/madrasty/app/attendance/AttendanceRowDetails.kt`
**Allowed region:** `AttendanceRowDetails@35; WatchAttendance@84`. **Class:** CHANGE/REUSE.
**Placement:** Record detail facts and actual correction controls; keep data observation independent of UI.
**Preserve:** Existing read/watch and correction behavior.
**Direct cases:** UI-T06-11
**Case candidates:** UI-T01-01, UI-T01-06, UI-T02-10, UI-T03-02, UI-T04-06, UI-T06-11, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-07, UI-T12-09.
**Static scene seeds:** A-NEST-attendance-row-details, A-026-attendance-record
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### AK-019 — `apps/android/app/src/main/java/de/madrasty/app/attendance/DailySheetScreen.kt`
**Allowed region:** `DailySheetScreen@72; ActiveSheet@157; AttendanceStatus@397; AttendanceConfirmationDialog@410`. **Class:** CHANGE/REUSE.
**Placement:** Class/date scope, lazy roster only if G5, full target status control, actual cold and offline/pending presentation; shared confirmation and fixed identity keys; no refresh while dirty.
**Preserve:** Draft persistence and attendance approval, reconciliation and status semantics.
**Direct cases:** UI-T03-06, UI-T04-04, UI-T05-03, UI-T06-08, UI-T09-04
**Case candidates:** UI-T01-01, UI-T02-10, UI-T03-01, UI-T03-04, UI-T03-05, UI-T03-06, UI-T04-01, UI-T04-04, UI-T05-03, UI-T06-08, UI-T08-07, UI-T09-03, UI-T09-04, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-04, UI-T12-07, UI-T12-09.
**Static scene seeds:** A-ROOT-attendance, A-NEST-daily-attendance-editor
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### AK-020 — `apps/android/app/src/main/java/de/madrasty/app/attendance/FamilyExcuseScreen.kt`
**Allowed region:** `FamilyExcuseScreen@59`. **Class:** CHANGE/REUSE.
**Placement:** Shared task frame, reason/date fields and confirmation feedback; IME-safe submit.
**Preserve:** Child/date scope, request and validation.
**Direct cases:** UI-T06-07
**Case candidates:** UI-T01-01, UI-T02-10, UI-T03-05, UI-T04-04, UI-T05-01, UI-T06-01, UI-T06-03, UI-T06-07, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-07, UI-T12-09.
**Static scene seeds:** A-028-family-excuse
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### AK-021 — `apps/android/app/src/main/java/de/madrasty/app/attendance/OfflineAttendanceScreen.kt`
**Allowed region:** `OfflineAttendanceScreen@53; CachedAttendanceEditor@148`. **Class:** CHANGE/REUSE.
**Placement:** Offline banner with actual timestamp and unsent count, cached roster and recovery action; use live roster visual contract.
**Preserve:** Existing offline store, encryption, retry, draft retention and lock.
**Direct cases:** UI-T09-09, UI-T09-10, UI-T09-11, UI-T11-09
**Case candidates:** UI-T01-01, UI-T02-10, UI-T03-05, UI-T04-04, UI-T05-01, UI-T06-01, UI-T06-03, UI-T09-09, UI-T09-10, UI-T09-11, UI-T11-09, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-05, UI-T12-07, UI-T12-09.
**Static scene seeds:** A-027-offline-recovery, A-027-cached-attendance-edit
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

## B07-I03
Finance consumer integration

### CS-006 — `apps/web/src/features/finance/FinanceWorkspace.module.css`
**Allowed region:** `.balance; .metrics; .entries; .panel; .switchRow; .feeTabs; .financeNav; [data-finance-audience=guardian]`. **Class:** CHANGE/REUSE.
**Placement:** Shared metric/group styles and semantic colors; switch row target full; feeTabs 8 related; unify finance tabs and selected state; remove audience-specific appearance only after shared replacement.
**Preserve:** Data hierarchy, existing finance filter/read-only/task layout and actual permissions.
**Direct cases:** UI-T01-01, UI-T01-03, UI-T01-05, UI-T01-11, UI-T01-12, UI-T02-07, UI-T03-03, UI-T06-03, UI-T06-11, UI-T08-08, UI-T09-09, UI-T12-11, UI-T12-12
**Case candidates:** UI-T01-01, UI-T01-03, UI-T01-05, UI-T01-11, UI-T01-12, UI-T02-07, UI-T03-03, UI-T06-03, UI-T06-11, UI-T08-08, UI-T09-09, UI-T12-07, UI-T12-09, UI-T12-11, UI-T12-12.
**Static scene seeds:** Bind actual consuming scenes in B00; no fabricated screen.
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### WR-024 — `apps/web/src/app/[locale]/school/more/bank/page.tsx`
**Allowed region:** `SchoolBankPage -> FinanceNavigation; BankSettings`. **Class:** CHANGE/REUSE.
**Placement:** Bank settings task; no main or redundant secondary finance navigation during editing; existing bank fields and back.
**Preserve:** Bank rights and current settings flow.
**Direct cases:** No direct source case; apply actual scene/profile obligations below.
**Case candidates:** UI-T01-01, UI-T01-04, UI-T02-07, UI-T02-10, UI-T03-05, UI-T03-09, UI-T04-04, UI-T05-01, UI-T06-01, UI-T06-03, UI-T06-09, UI-T08-08, UI-T08-17, UI-T09-13, UI-T09-14, UI-T10-05, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-06, UI-T12-07, UI-T12-09.
**Static scene seeds:** W-024-bank-settings
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### WR-029 — `apps/web/src/app/[locale]/school/more/enrollment-stops/page.tsx`
**Allowed region:** `EnrollmentStopsPage -> StopQueue`. **Class:** CHANGE/REUSE.
**Placement:** Queue/detail browse shows tabs; request/decision editor hides tabs.
**Preserve:** Existing stop rights and selected context.
**Direct cases:** No direct source case; apply actual scene/profile obligations below.
**Case candidates:** UI-T01-01, UI-T01-06, UI-T02-09, UI-T02-10, UI-T03-02, UI-T03-05, UI-T04-02, UI-T04-04, UI-T04-06, UI-T05-01, UI-T06-01, UI-T06-03, UI-T09-08, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-06, UI-T12-07, UI-T12-09.
**Static scene seeds:** W-029-stop-queue, W-029-stop-detail, W-029-stop-request-decision
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### WR-033 — `apps/web/src/app/[locale]/school/more/fee-settings/page.tsx`
**Allowed region:** `FeeSettingsPage -> FinanceNavigation; FeeSettings`. **Class:** CHANGE/REUSE.
**Placement:** Settings browse shows owning tabs; tariff/payer/billing active editor hides tabs and secondary nav; no duplicate heading.
**Preserve:** Fee/bank rights and query parameters.
**Direct cases:** No direct source case; apply actual scene/profile obligations below.
**Case candidates:** UI-T01-01, UI-T01-04, UI-T01-06, UI-T02-06, UI-T02-07, UI-T02-09, UI-T02-10, UI-T03-02, UI-T03-05, UI-T03-09, UI-T04-02, UI-T04-04, UI-T05-01, UI-T06-01, UI-T06-02, UI-T06-03, UI-T06-11, UI-T08-08, UI-T08-15, UI-T08-16, UI-T08-17, UI-T09-08, UI-T09-13, UI-T09-14, UI-T10-05, UI-T11-07, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-06, UI-T12-07, UI-T12-09.
**Static scene seeds:** W-033-fee-settings, W-033-tariff-payer-edit, W-033-automatic-billing
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### WR-034 — `apps/web/src/app/[locale]/school/more/finance-reports/page.tsx`
**Allowed region:** `FinanceReportsPage -> FinanceNavigation; FinanceReports`. **Class:** CHANGE/REUSE.
**Placement:** Browse report and filters, retain owning tabs; filter sheet leaves base nav behind modal; title collapse on overview only; bottom nav remains expanded.
**Preserve:** Finance access, period/student filters.
**Direct cases:** No direct source case; apply actual scene/profile obligations below.
**Case candidates:** UI-T01-01, UI-T01-04, UI-T01-05, UI-T01-06, UI-T02-08, UI-T02-10, UI-T03-02, UI-T03-09, UI-T04-06, UI-T06-02, UI-T07-01, UI-T07-02, UI-T07-03, UI-T07-05, UI-T07-06, UI-T07-07, UI-T08-05, UI-T08-06, UI-T08-11, UI-T09-05, UI-T09-09, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-04, UI-T12-06, UI-T12-07, UI-T12-09, UI-T12-13.
**Static scene seeds:** W-034-finance-report, W-034-finance-filter
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### WR-037 — `apps/web/src/app/[locale]/school/more/invoices/page.tsx`
**Allowed region:** `InvoicesPage -> FinanceNavigation; FamilyFinance; InvoiceDetails`. **Class:** CHANGE/REUSE.
**Placement:** Invoice list and read-only document detail retain owning tabs; corrections/payment tasks hide tabs; filter sheet overlays base.
**Preserve:** Invoice authorization, selection and existing actions.
**Direct cases:** No direct source case; apply actual scene/profile obligations below.
**Case candidates:** UI-T01-01, UI-T01-04, UI-T01-05, UI-T01-06, UI-T02-03, UI-T02-08, UI-T02-09, UI-T02-10, UI-T03-02, UI-T03-05, UI-T03-07, UI-T04-02, UI-T04-04, UI-T04-06, UI-T05-01, UI-T06-01, UI-T06-03, UI-T06-04, UI-T07-01, UI-T07-02, UI-T07-03, UI-T07-05, UI-T07-06, UI-T07-07, UI-T08-05, UI-T08-06, UI-T08-08, UI-T08-11, UI-T09-05, UI-T09-08, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-06, UI-T12-07, UI-T12-09, UI-T12-11, UI-T12-12, UI-T12-13.
**Static scene seeds:** W-037-invoice-list, W-037-invoice-document, W-037-invoice-correction, W-037-invoice-filter
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### WR-038 — `apps/web/src/app/[locale]/school/more/issue-invoices/page.tsx`
**Allowed region:** `IssueInvoicesPage -> FinanceNavigation; IssueInvoices`. **Class:** CHANGE/REUSE.
**Placement:** Issue task/wizard; hide main and secondary finance tabs; header back, existing form/review submit.
**Preserve:** Issuance rights, query and current stages.
**Direct cases:** No direct source case; apply actual scene/profile obligations below.
**Case candidates:** UI-T01-01, UI-T02-10, UI-T03-05, UI-T04-04, UI-T05-01, UI-T05-02, UI-T05-03, UI-T05-04, UI-T06-01, UI-T06-03, UI-T06-06, UI-T06-10, UI-T09-12, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-06, UI-T12-07, UI-T12-09.
**Static scene seeds:** W-038-invoice-issue, W-038-inline-payer
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### WR-043 — `apps/web/src/app/[locale]/school/more/receipts/page.tsx`
**Allowed region:** `ReceiptsPage -> ReceiptDetails; FinanceNavigation; Cashbook; Reconciliation`. **Class:** CHANGE/REUSE.
**Placement:** Cashbook, reconciliation and receipt browse/detail show tabs; allocation/refund/correction editor hides tabs; keep existing view selection.
**Preserve:** Receipt/cashbook rights, query and current view links.
**Direct cases:** No direct source case; apply actual scene/profile obligations below.
**Case candidates:** UI-T01-01, UI-T01-06, UI-T02-10, UI-T03-02, UI-T03-05, UI-T03-09, UI-T04-04, UI-T04-06, UI-T05-01, UI-T06-01, UI-T06-02, UI-T06-03, UI-T06-10, UI-T09-05, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-06, UI-T12-07, UI-T12-09.
**Static scene seeds:** W-043-cashbook, W-043-reconciliation, W-043-receipt-list-document, W-043-cash-correction, W-043-receipt-refund-allocation
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### WR-044 — `apps/web/src/app/[locale]/school/more/record-payment/page.tsx`
**Allowed region:** `PaymentPage -> FinanceNavigation; RecordPayment`. **Class:** CHANGE/REUSE.
**Placement:** Payment task hides main and finance tabs; header back; bottom existing confirm; confirmed receipt result.
**Preserve:** Posting authorization, invoice/advanced redirect and idempotency.
**Direct cases:** No direct source case; apply actual scene/profile obligations below.
**Case candidates:** UI-T01-01, UI-T02-08, UI-T02-10, UI-T03-02, UI-T03-05, UI-T04-04, UI-T04-05, UI-T04-07, UI-T05-01, UI-T05-02, UI-T05-03, UI-T05-04, UI-T05-05, UI-T06-01, UI-T06-02, UI-T06-03, UI-T06-08, UI-T06-09, UI-T06-10, UI-T07-06, UI-T07-07, UI-T08-04, UI-T09-02, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-06, UI-T12-07, UI-T12-09, UI-T12-10, UI-T12-13, UI-T12-14.
**Static scene seeds:** W-044-record-payment
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### WR-046 — `apps/web/src/app/[locale]/school/more/stop-reviews/page.tsx`
**Allowed region:** `StopReviewsPage -> FinanceNavigation; StopReview`. **Class:** CHANGE/REUSE.
**Placement:** Review list/detail shows tabs; refund/resolution task hides tabs.
**Preserve:** Review permissions and scope.
**Direct cases:** No direct source case; apply actual scene/profile obligations below.
**Case candidates:** UI-T01-01, UI-T01-06, UI-T02-09, UI-T02-10, UI-T03-02, UI-T03-05, UI-T04-02, UI-T04-04, UI-T04-06, UI-T05-01, UI-T06-01, UI-T06-03, UI-T06-11, UI-T09-08, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-06, UI-T12-07, UI-T12-09.
**Static scene seeds:** W-046-stop-review-queue, W-046-stop-review-document, W-046-stop-refund-resolution
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### WF-028 — `apps/web/src/features/finance/AutomaticBilling.tsx`
**Allowed region:** `AutomaticBilling@12; BillingForm@17`. **Class:** CHANGE/REUSE.
**Placement:** Existing scheduling form shared SwitchRow and time picker, full label hit area, pending and confirmed feedback.
**Preserve:** Billing schedule and enable/disable API, no new job behavior.
**Direct cases:** UI-T02-06, UI-T06-11, UI-T08-15, UI-T08-16, UI-T09-13, UI-T09-14, UI-T11-07
**Case candidates:** UI-T01-01, UI-T02-06, UI-T02-10, UI-T03-05, UI-T04-04, UI-T05-01, UI-T06-01, UI-T06-03, UI-T06-11, UI-T08-15, UI-T08-16, UI-T09-13, UI-T09-14, UI-T11-07, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-06, UI-T12-07, UI-T12-09.
**Static scene seeds:** W-033-automatic-billing
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### WF-029 — `apps/web/src/features/finance/BankSettings.tsx`
**Allowed region:** `BankSettings@34; BankEditor@47`. **Class:** CHANGE/REUSE.
**Placement:** Bank details grouped and editor fields (IBAN LTR), confirmation/feedback; no tabs in active edit.
**Preserve:** Existing bank validation, access and account data.
**Direct cases:** UI-T06-09, UI-T09-13, UI-T09-14
**Case candidates:** UI-T01-01, UI-T01-04, UI-T02-07, UI-T02-10, UI-T03-05, UI-T03-09, UI-T04-04, UI-T05-01, UI-T06-01, UI-T06-03, UI-T06-09, UI-T08-08, UI-T08-17, UI-T09-13, UI-T09-14, UI-T10-05, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-06, UI-T12-07, UI-T12-09.
**Static scene seeds:** W-024-bank-settings
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### WF-030 — `apps/web/src/features/finance/Cashbook.tsx`
**Allowed region:** `Cashbook@19; CashbookContents@30; CashMovement@52; CashCorrection@88`. **Class:** CHANGE/REUSE.
**Placement:** Balance metric + transaction groups and date/filter controls; movement/correction editors use task frame and confirmed success.
**Preserve:** Cashbook calculation, corrections and permissions.
**Direct cases:** UI-T03-09, UI-T06-02
**Case candidates:** UI-T01-01, UI-T01-06, UI-T02-10, UI-T03-02, UI-T03-05, UI-T03-09, UI-T04-04, UI-T04-06, UI-T05-01, UI-T06-01, UI-T06-02, UI-T06-03, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-06, UI-T12-07, UI-T12-09.
**Static scene seeds:** W-043-cashbook, W-043-cash-correction
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### WF-031 — `apps/web/src/features/finance/FamilyFinance.tsx`
**Allowed region:** `Balances@15; FamilyFinance@24`. **Class:** CHANGE/REUSE.
**Placement:** Balance and invoice group, selected period/student filter sheet; preserve family scope; no repeated cards; list skeleton.
**Preserve:** Existing family/student selection, currency, invoice statuses and links.
**Direct cases:** UI-T06-04, UI-T09-08
**Case candidates:** UI-T01-01, UI-T01-05, UI-T01-06, UI-T02-08, UI-T02-09, UI-T02-10, UI-T03-02, UI-T04-02, UI-T06-04, UI-T08-06, UI-T09-05, UI-T09-08, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-06, UI-T12-07, UI-T12-09, UI-T12-13.
**Static scene seeds:** W-037-invoice-list
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### WF-032 — `apps/web/src/features/finance/FeeSettings.tsx`
**Allowed region:** `FeeSettings@20; SettingsForm@26; PayerForm@88`. **Class:** CHANGE/REUSE.
**Placement:** Shared segmented tabs (8 related gap), settings grouped, payer editor full control rows and save feedback.
**Preserve:** Fee/tariff rules, payer and billing logic.
**Direct cases:** UI-T02-07, UI-T03-09, UI-T06-02, UI-T06-11, UI-T08-08, UI-T09-13, UI-T09-14
**Case candidates:** UI-T01-01, UI-T01-04, UI-T01-06, UI-T02-07, UI-T02-09, UI-T02-10, UI-T03-02, UI-T03-05, UI-T03-09, UI-T04-02, UI-T04-04, UI-T05-01, UI-T06-01, UI-T06-02, UI-T06-03, UI-T06-11, UI-T08-08, UI-T08-17, UI-T09-08, UI-T09-13, UI-T09-14, UI-T10-05, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-06, UI-T12-07, UI-T12-09.
**Static scene seeds:** W-033-fee-settings, W-033-tariff-payer-edit
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### WF-033 — `apps/web/src/features/finance/FinanceDateField.tsx`
**Allowed region:** `FinanceDateField@22`. **Class:** CHANGE/REUSE.
**Placement:** Use shared DateField/MonthField visual and keyboard contract; retain native picker where supported.
**Preserve:** Existing serialized date/period and locale behavior.
**Direct cases:** UI-T03-09, UI-T06-02, UI-T10-04
**Case candidates:** UI-T03-09, UI-T06-02, UI-T10-04, UI-T12-07, UI-T12-09.
**Static scene seeds:** Bind actual consuming scenes in B00; no fabricated screen.
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### WF-034 — `apps/web/src/features/finance/FinanceNavigation.tsx`
**Allowed region:** `FinanceNavigation@7; ParentFinanceTabs@20`. **Class:** CHANGE/REUSE.
**Placement:** One shared segmented selector within browse content only; hide secondary finance nav in task editors; preserve links and selection.
**Preserve:** Existing destination URLs, permitted finance tabs.
**Direct cases:** UI-T01-04, UI-T02-07, UI-T03-09, UI-T08-08, UI-T08-17, UI-T10-05
**Case candidates:** UI-T01-01, UI-T01-04, UI-T01-06, UI-T02-07, UI-T02-09, UI-T02-10, UI-T03-02, UI-T03-05, UI-T03-09, UI-T04-02, UI-T04-04, UI-T05-01, UI-T06-01, UI-T06-02, UI-T06-03, UI-T06-09, UI-T06-11, UI-T08-08, UI-T08-17, UI-T09-08, UI-T09-13, UI-T09-14, UI-T10-05, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-06, UI-T12-07, UI-T12-09.
**Static scene seeds:** W-024-bank-settings, W-033-fee-settings
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### WF-035 — `apps/web/src/features/finance/FinanceOverview.tsx`
**Allowed region:** `FinanceOverview@10`. **Class:** CHANGE/REUSE.
**Placement:** Balance card, metric groups, existing chart values with static reduced-motion final; loading matches actual region; no new series.
**Preserve:** Existing metric calculations and links.
**Direct cases:** UI-T01-05, UI-T02-08, UI-T08-06, UI-T09-05, UI-T12-06, UI-T12-13
**Case candidates:** UI-T01-01, UI-T01-05, UI-T01-06, UI-T02-08, UI-T02-09, UI-T02-10, UI-T03-02, UI-T03-09, UI-T04-02, UI-T04-06, UI-T06-02, UI-T06-04, UI-T08-06, UI-T09-05, UI-T09-08, UI-T09-09, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-04, UI-T12-06, UI-T12-07, UI-T12-09, UI-T12-13.
**Static scene seeds:** W-034-finance-report, W-037-invoice-list
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### WF-036 — `apps/web/src/features/finance/FinanceReports.tsx`
**Allowed region:** `FinanceReports@54; ReportBody@109; StatementLine@190`. **Class:** CHANGE/REUSE.
**Placement:** Filter rows/sheet, primary KPI + actual report chart/statement rows; preserve accessible exact values and export; confirmed-only animation.
**Preserve:** Existing period/filter, amounts, report/export math.
**Direct cases:** UI-T03-09, UI-T06-02, UI-T08-06, UI-T09-05, UI-T09-09, UI-T12-04, UI-T12-06, UI-T12-13
**Case candidates:** UI-T01-01, UI-T01-05, UI-T01-06, UI-T02-08, UI-T02-10, UI-T03-02, UI-T03-09, UI-T04-06, UI-T06-02, UI-T08-06, UI-T09-05, UI-T09-09, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-04, UI-T12-06, UI-T12-07, UI-T12-09, UI-T12-13.
**Static scene seeds:** W-034-finance-report
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### WF-037 — `apps/web/src/features/finance/InvoiceDetails.tsx`
**Allowed region:** `InvoiceDetails@25; GuardianInvoiceDocument@123; InvoiceCorrection@164`. **Class:** CHANGE/REUSE.
**Placement:** Balance then grouped facts and line items; existing corrective action enters task mode; documents keep full identifiers; actual detail skeleton.
**Preserve:** Invoice permissions, amounts, corrections, document export and lifecycle.
**Direct cases:** UI-T02-03, UI-T03-07, UI-T08-08, UI-T09-05, UI-T12-11, UI-T12-12, UI-T12-13
**Case candidates:** UI-T01-01, UI-T01-06, UI-T02-03, UI-T02-10, UI-T03-02, UI-T03-05, UI-T03-07, UI-T04-04, UI-T04-06, UI-T05-01, UI-T06-01, UI-T06-03, UI-T08-08, UI-T09-05, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-06, UI-T12-07, UI-T12-09, UI-T12-11, UI-T12-12, UI-T12-13.
**Static scene seeds:** W-037-invoice-document, W-037-invoice-correction
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### WF-038 — `apps/web/src/features/finance/IssueInvoices.tsx`
**Allowed region:** `IssueInvoices@22; InvoiceIssuer@30; InlinePayerEditor@143; PayerFields@147`. **Class:** CHANGE/REUSE.
**Placement:** Existing preview/review sequence uses form groups/stepper only for actual stages; inline payer fields and fee editor; stable submit, no nav during task.
**Preserve:** Invoice calculation, idempotency, payer, batch issuance and review.
**Direct cases:** UI-T05-01, UI-T05-02, UI-T05-03, UI-T05-04, UI-T06-06, UI-T06-10
**Case candidates:** UI-T01-01, UI-T02-10, UI-T03-05, UI-T04-04, UI-T05-01, UI-T05-02, UI-T05-03, UI-T05-04, UI-T06-01, UI-T06-03, UI-T06-06, UI-T06-10, UI-T09-12, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-06, UI-T12-07, UI-T12-09.
**Static scene seeds:** W-038-invoice-issue, W-038-inline-payer
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### WF-039 — `apps/web/src/features/finance/ParentFinanceFilters.tsx`
**Allowed region:** `ParentFinanceFilters@18`. **Class:** CHANGE/REUSE.
**Placement:** Convert existing filter popover/sheet to common selection sheet; trigger at current filter position; focus restore, selected value and dismiss.
**Preserve:** Filter params, student and period selection.
**Direct cases:** UI-T01-04, UI-T07-01, UI-T07-02, UI-T07-03, UI-T07-05, UI-T07-06, UI-T08-05, UI-T08-11
**Case candidates:** UI-T01-01, UI-T01-04, UI-T02-10, UI-T07-01, UI-T07-02, UI-T07-03, UI-T07-05, UI-T07-06, UI-T07-07, UI-T08-05, UI-T08-11, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-06, UI-T12-07, UI-T12-09.
**Static scene seeds:** W-034-finance-filter, W-037-invoice-filter
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### WF-040 — `apps/web/src/features/finance/ReceiptDetails.tsx`
**Allowed region:** `ReceiptDetails@16; ReceiptActions@66; RefundSection@157; RefundForm@165`. **Class:** CHANGE/REUSE.
**Placement:** Receipt facts group; copy values; action group and refund task confirmation; no optimistic receipt state.
**Preserve:** Payment receipt, allocation/refund lifecycle, existing actions and access.
**Direct cases:** UI-T06-10, UI-T09-05
**Case candidates:** UI-T01-01, UI-T01-06, UI-T02-10, UI-T03-02, UI-T03-05, UI-T04-04, UI-T04-06, UI-T05-01, UI-T06-01, UI-T06-03, UI-T06-10, UI-T09-05, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-06, UI-T12-07, UI-T12-09.
**Static scene seeds:** W-043-receipt-list-document, W-043-receipt-refund-allocation
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### WF-041 — `apps/web/src/features/finance/Reconciliation.tsx`
**Allowed region:** `Reconciliation@13`. **Class:** CHANGE/REUSE.
**Placement:** Existing reconciliation records grouped; amount/status alignment, review action spacing and actual feedback; editor mode no tabs.
**Preserve:** Matching and reconciliation rules, no financial calculation changes.
**Direct cases:** No direct source case; apply actual scene/profile obligations below.
**Case candidates:** UI-T01-01, UI-T01-06, UI-T02-10, UI-T03-02, UI-T04-06, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-06, UI-T12-07, UI-T12-09.
**Static scene seeds:** W-043-reconciliation
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### WF-042 — `apps/web/src/features/finance/RecordPayment.tsx`
**Allowed region:** `RecordPayment@17; SimpleInvoicePayment@31; PaymentForm@92`. **Class:** CHANGE/REUSE.
**Placement:** Invoice summary above existing amount/method fields; 50/48 primary, stable busy state, receipt success only on confirmation; bottom CTA above IME.
**Preserve:** Minor-unit parsing, idempotency, payment method and receipt creation.
**Direct cases:** UI-T02-08, UI-T03-02, UI-T03-05, UI-T04-04, UI-T04-05, UI-T04-07, UI-T05-01, UI-T05-02, UI-T05-03, UI-T05-04, UI-T05-05, UI-T06-01, UI-T06-02, UI-T06-03, UI-T06-08, UI-T06-09, UI-T06-10, UI-T07-06, UI-T07-07, UI-T08-04, UI-T09-02, UI-T12-01, UI-T12-03, UI-T12-10, UI-T12-13, UI-T12-14
**Case candidates:** UI-T01-01, UI-T02-08, UI-T02-10, UI-T03-02, UI-T03-05, UI-T04-04, UI-T04-05, UI-T04-07, UI-T05-01, UI-T05-02, UI-T05-03, UI-T05-04, UI-T05-05, UI-T06-01, UI-T06-02, UI-T06-03, UI-T06-08, UI-T06-09, UI-T06-10, UI-T07-06, UI-T07-07, UI-T08-04, UI-T09-02, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-06, UI-T12-07, UI-T12-09, UI-T12-10, UI-T12-13, UI-T12-14.
**Static scene seeds:** W-044-record-payment
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### WF-043 — `apps/web/src/features/finance/StopQueue.tsx`
**Allowed region:** `StopQueue@17; Decision@45`. **Class:** CHANGE/REUSE.
**Placement:** Queue list and state chips; existing decision editor with confirmation and 12 independent action gap.
**Preserve:** Stop enrollment authorization and lifecycle.
**Direct cases:** No direct source case; apply actual scene/profile obligations below.
**Case candidates:** UI-T01-01, UI-T01-06, UI-T02-09, UI-T02-10, UI-T03-02, UI-T03-05, UI-T04-02, UI-T04-04, UI-T04-06, UI-T05-01, UI-T06-01, UI-T06-03, UI-T09-08, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-06, UI-T12-07, UI-T12-09.
**Static scene seeds:** W-029-stop-queue, W-029-stop-detail, W-029-stop-request-decision
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### WF-044 — `apps/web/src/features/finance/StopRequest.tsx`
**Allowed region:** `StopRequest@12; RequestForm@19`. **Class:** CHANGE/REUSE.
**Placement:** Existing stop request form, month rows, warning and confirm; no change in available months.
**Preserve:** Request lifecycle and amount calculations.
**Direct cases:** No direct source case; apply actual scene/profile obligations below.
**Case candidates:** UI-T01-01, UI-T02-10, UI-T03-05, UI-T04-04, UI-T05-01, UI-T06-01, UI-T06-03, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-06, UI-T12-07, UI-T12-09.
**Static scene seeds:** W-029-stop-request-decision
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### WF-045 — `apps/web/src/features/finance/StopReview.tsx`
**Allowed region:** `StopReview@19; ReviewDocument@42; RefundForm@78; ResolutionForm@112`. **Class:** CHANGE/REUSE.
**Placement:** Review detail group, refund/resolution task mode and confirmations; persistent actual outcome.
**Preserve:** Review rights, refund and resolution semantics.
**Direct cases:** UI-T06-11
**Case candidates:** UI-T01-01, UI-T01-06, UI-T02-09, UI-T02-10, UI-T03-02, UI-T03-05, UI-T04-02, UI-T04-04, UI-T04-06, UI-T05-01, UI-T06-01, UI-T06-03, UI-T06-11, UI-T09-08, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-06, UI-T12-07, UI-T12-09.
**Static scene seeds:** W-046-stop-review-queue, W-046-stop-review-document, W-046-stop-refund-resolution
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### WF-046 — `apps/web/src/features/finance/TransferDetails.tsx`
**Allowed region:** `TransferDetails@25`. **Class:** CHANGE/REUSE.
**Placement:** Grouped transfer facts with copy row, exact amount and state; detail loading.
**Preserve:** Transfer data/permissions and reference values.
**Direct cases:** No direct source case; apply actual scene/profile obligations below.
**Case candidates:** UI-T01-01, UI-T01-06, UI-T02-10, UI-T03-02, UI-T04-06, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-06, UI-T12-07, UI-T12-09.
**Static scene seeds:** W-NEST-finance-transfer-detail
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### WF-047 — `apps/web/src/features/finance/invoice-ui.tsx`
**Allowed region:** `FeeLinesEditor@77; FeeLines@95; InvoiceSummaryRow@102`. **Class:** CHANGE/REUSE.
**Placement:** Fee line editor uses dense numeric controls and shared record rows; sum and amount remain textual.
**Preserve:** Existing fee computations and minor units.
**Direct cases:** No direct source case; apply actual scene/profile obligations below.
**Case candidates:** UI-T01-01, UI-T02-03, UI-T02-10, UI-T03-05, UI-T03-07, UI-T04-04, UI-T05-01, UI-T05-02, UI-T05-03, UI-T05-04, UI-T06-01, UI-T06-03, UI-T06-06, UI-T06-10, UI-T08-08, UI-T09-05, UI-T09-12, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-06, UI-T12-07, UI-T12-09, UI-T12-11, UI-T12-12, UI-T12-13.
**Static scene seeds:** W-037-invoice-correction, W-038-invoice-issue
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### WF-048 — `apps/web/src/features/finance/receipt-ui.tsx`
**Allowed region:** `InvoicePicker@41`. **Class:** CHANGE/REUSE.
**Placement:** Shared invoice selection row/sheet, clear invoice value and status; full-size selection.
**Preserve:** Existing eligible invoice search and picker callbacks.
**Direct cases:** No direct source case; apply actual scene/profile obligations below.
**Case candidates:** UI-T01-01, UI-T02-10, UI-T03-05, UI-T04-04, UI-T05-01, UI-T06-01, UI-T06-03, UI-T06-10, UI-T09-05, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-06, UI-T12-07, UI-T12-09.
**Static scene seeds:** W-043-receipt-refund-allocation
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### WF-049 — `apps/web/src/features/finance/stop-ui.tsx`
**Allowed region:** `StopMonths@50; StopFacts@66`. **Class:** CHANGE/REUSE.
**Placement:** Grouped month/fact rows, localized currency and status; no extra fields.
**Preserve:** Existing stop facts and month data.
**Direct cases:** No direct source case; apply actual scene/profile obligations below.
**Case candidates:** UI-T01-01, UI-T01-06, UI-T02-10, UI-T03-02, UI-T04-06, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-06, UI-T12-07, UI-T12-09.
**Static scene seeds:** W-029-stop-detail
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### AK-037 — `apps/android/app/src/main/java/de/madrasty/app/finance/BankSettings.kt`
**Allowed region:** `BankSettings@46; BankEditor@65`. **Class:** CHANGE/REUSE.
**Placement:** Grouped bank facts and task editor, IBAN LTR, shared save/error states.
**Preserve:** Existing bank validation, rights and data.
**Direct cases:** UI-T06-09
**Case candidates:** UI-T01-01, UI-T02-10, UI-T03-05, UI-T04-04, UI-T05-01, UI-T06-01, UI-T06-03, UI-T06-09, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-06, UI-T12-07, UI-T12-09.
**Static scene seeds:** A-010-bank-settings
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### AK-038 — `apps/android/app/src/main/java/de/madrasty/app/finance/FamilyFinanceNavigation.kt`
**Allowed region:** `FamilyFinanceFilters@18`. **Class:** CHANGE/REUSE.
**Placement:** Current filter entry uses native selection sheet/rows, selected value and focus.
**Preserve:** Family and student scope/period.
**Direct cases:** UI-T07-02
**Case candidates:** UI-T01-01, UI-T02-10, UI-T07-02, UI-T07-03, UI-T07-06, UI-T07-07, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-06, UI-T12-07, UI-T12-09.
**Static scene seeds:** A-013-finance-filter, A-016-finance-filter
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### AK-039 — `apps/android/app/src/main/java/de/madrasty/app/finance/FamilyFinanceScreen.kt`
**Allowed region:** `FamilyFinanceScreen@24; FamilyFinanceTotals@96`. **Class:** CHANGE/REUSE.
**Placement:** Balance metrics and invoice group, selected period/student filter, confirmed numbers and loading.
**Preserve:** Currency, invoice amounts, authorized family and links.
**Direct cases:** No direct source case; apply actual scene/profile obligations below.
**Case candidates:** UI-T01-01, UI-T01-06, UI-T02-09, UI-T02-10, UI-T03-02, UI-T03-07, UI-T04-02, UI-T09-05, UI-T09-08, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-06, UI-T12-07, UI-T12-09.
**Static scene seeds:** A-013-invoice-list
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### AK-040 — `apps/android/app/src/main/java/de/madrasty/app/finance/FeeSettings.kt`
**Allowed region:** `FeeSettings@31; TariffEditor@66; PayerEditor@95`. **Class:** CHANGE/REUSE.
**Placement:** Native settings tabs/sections; fee and payer editor fields, shared SwitchRow and action areas.
**Preserve:** Tariff/billing/payer validation and persistence.
**Direct cases:** No direct source case; apply actual scene/profile obligations below.
**Case candidates:** UI-T01-01, UI-T01-06, UI-T02-09, UI-T02-10, UI-T03-02, UI-T03-05, UI-T04-02, UI-T04-04, UI-T05-01, UI-T06-01, UI-T06-03, UI-T09-08, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-06, UI-T12-07, UI-T12-09.
**Static scene seeds:** A-011-fee-settings, A-011-tariff-payer-editor
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### AK-041 — `apps/android/app/src/main/java/de/madrasty/app/finance/FinanceExtras.kt`
**Allowed region:** `FinancePdfButton@41; AutomaticIssueTimePicker@67; AutomaticBillingPanel@88; CashbookPanel@146; CashMovementCorrection@199`. **Class:** CHANGE/REUSE.
**Placement:** PDF action shared secondary; native time picker/switch; balance/transaction groups and correction task.
**Preserve:** Existing export, automatic billing, cashbook rules and corrections.
**Direct cases:** UI-T02-06, UI-T06-11
**Case candidates:** UI-T01-01, UI-T01-06, UI-T02-06, UI-T02-10, UI-T03-02, UI-T03-05, UI-T04-04, UI-T04-06, UI-T05-01, UI-T06-01, UI-T06-03, UI-T06-11, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-06, UI-T12-07, UI-T12-09.
**Static scene seeds:** A-011-automatic-billing, A-015-cashbook, A-015-cash-correction
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### AK-042 — `apps/android/app/src/main/java/de/madrasty/app/finance/FinancePresentation.kt`
**Allowed region:** `FinanceBalanceCard@56; FinanceRecordRow@66; FinanceRecordAmount@86; FinancePayerSummary@94; ParentFinanceTabs@124; ParentInvoiceRow@132; FinanceMonthPicker@154; FinanceScopePicker@193`. **Class:** CHANGE/REUSE.
**Placement:** Central finance presentation owners use semantic metrics/records, native segmented/month/scope controls; no parent-specific style values.
**Preserve:** Existing role-specific data, invoice navigation, month/scope callbacks.
**Direct cases:** UI-T01-04, UI-T01-05, UI-T03-09, UI-T06-02
**Case candidates:** UI-T01-01, UI-T01-04, UI-T01-05, UI-T01-06, UI-T02-10, UI-T03-02, UI-T03-09, UI-T04-06, UI-T06-02, UI-T08-06, UI-T09-05, UI-T09-09, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-06, UI-T12-07, UI-T12-09, UI-T12-13.
**Static scene seeds:** A-016-finance-report
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### AK-043 — `apps/android/app/src/main/java/de/madrasty/app/finance/FinanceReports.kt`
**Allowed region:** `FinanceReports@57; ReportForm@131; ReportResults@160; ReportTotals@186; ReportLine@210; ExportStatement@243`. **Class:** CHANGE/REUSE.
**Placement:** Filter form, summary/chart only from existing data, grouped statement rows; export action; loading and actual result.
**Preserve:** Calculations, periods, currency and export behavior.
**Direct cases:** UI-T08-06, UI-T09-05, UI-T09-09, UI-T12-06, UI-T12-13
**Case candidates:** UI-T01-01, UI-T01-04, UI-T01-05, UI-T01-06, UI-T02-10, UI-T03-02, UI-T03-09, UI-T04-06, UI-T06-02, UI-T08-06, UI-T09-05, UI-T09-09, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-06, UI-T12-07, UI-T12-09, UI-T12-13.
**Static scene seeds:** A-016-finance-report
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### AK-044 — `apps/android/app/src/main/java/de/madrasty/app/finance/InvoiceDetails.kt`
**Allowed region:** `InvoiceDetails@54; InvoiceList@77; InvoiceDocument@129; InvoiceSectionHeading@214; InvoiceValueRow@219; InvoiceIdentityRow@227; InvoiceCorrectionPanel@240`. **Class:** CHANGE/REUSE.
**Placement:** Invoice browse list and grouped document, balance and facts; correction editor separate task presentation.
**Preserve:** Existing amounts, correction and document permissions.
**Direct cases:** UI-T03-07, UI-T09-05
**Case candidates:** UI-T01-01, UI-T01-06, UI-T02-09, UI-T02-10, UI-T03-02, UI-T03-05, UI-T03-07, UI-T03-09, UI-T04-02, UI-T04-04, UI-T04-06, UI-T05-01, UI-T06-01, UI-T06-03, UI-T09-05, UI-T09-08, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-06, UI-T12-07, UI-T12-09.
**Static scene seeds:** A-013-invoice-list, A-013-invoice-document, A-013-invoice-correction
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### AK-045 — `apps/android/app/src/main/java/de/madrasty/app/finance/InvoiceUi.kt`
**Allowed region:** `FinancePage@46; FinanceDocumentGroup@66; FeeLineFields@117; FeeLineSummary@134; PupilFinancePicker@142`. **Class:** CHANGE/REUSE.
**Placement:** FinancePage delegates shared frame; document facts grouped; dense fee line input and native pupil selector.
**Preserve:** Existing minor-unit and payer scope handling.
**Direct cases:** UI-T03-09
**Case candidates:** UI-T01-01, UI-T02-10, UI-T03-05, UI-T03-07, UI-T03-09, UI-T04-04, UI-T05-01, UI-T06-01, UI-T06-03, UI-T06-06, UI-T06-10, UI-T09-05, UI-T09-12, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-06, UI-T12-07, UI-T12-09.
**Static scene seeds:** A-012-invoice-issue, A-013-invoice-correction
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### AK-046 — `apps/android/app/src/main/java/de/madrasty/app/finance/IssueInvoices.kt`
**Allowed region:** `IssueInvoices@34; InvoiceIssueForm@49; InvoiceClassFilter@174; InvoiceIssueReview@188; InlineIssuePayer@218`. **Class:** CHANGE/REUSE.
**Placement:** Current issue form and review step with shared fields and scope filters; action stable during busy, no extra steps.
**Preserve:** Invoice issuance, idempotency, amounts, payer and validation.
**Direct cases:** UI-T06-06, UI-T06-10
**Case candidates:** UI-T01-01, UI-T02-10, UI-T03-05, UI-T03-09, UI-T04-04, UI-T05-01, UI-T06-01, UI-T06-03, UI-T06-06, UI-T06-10, UI-T09-12, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-06, UI-T12-07, UI-T12-09.
**Static scene seeds:** A-012-invoice-issue, A-012-inline-payer
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### AK-047 — `apps/android/app/src/main/java/de/madrasty/app/finance/ReceiptDetails.kt`
**Allowed region:** `ReceiptDetails@35; ReceiptDocument@55; MoneyFact@120; ReceiptActions@135; AllocationEditor@185; ReversalEditor@217; ReceiptRefundPanel@244`. **Class:** CHANGE/REUSE.
**Placement:** Grouped receipt facts and existing actions; allocation/reversal/refund task frames and confirmation; true confirmed status.
**Preserve:** Receipt lifecycle, allocation/refund/reversal rules and permissions.
**Direct cases:** UI-T06-10
**Case candidates:** UI-T01-01, UI-T01-06, UI-T02-10, UI-T03-02, UI-T03-05, UI-T04-04, UI-T04-06, UI-T05-01, UI-T06-01, UI-T06-03, UI-T06-10, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-06, UI-T12-07, UI-T12-09.
**Static scene seeds:** A-015-receipt-document, A-015-receipt-allocation-reversal-refund
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### AK-048 — `apps/android/app/src/main/java/de/madrasty/app/finance/Reconciliation.kt`
**Allowed region:** `Reconciliation@20`. **Class:** CHANGE/REUSE.
**Placement:** Grouped reconciliation records with exact amounts and state; existing matching decision controls and feedback.
**Preserve:** Reconciliation matching and calculations.
**Direct cases:** No direct source case; apply actual scene/profile obligations below.
**Case candidates:** UI-T01-01, UI-T01-06, UI-T02-10, UI-T03-02, UI-T04-06, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-06, UI-T12-07, UI-T12-09.
**Static scene seeds:** A-015-reconciliation
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### AK-049 — `apps/android/app/src/main/java/de/madrasty/app/finance/RecordPayment.kt`
**Allowed region:** `RecordPayment@38; SimpleInvoicePayment@60; PaymentForm@121; ReceiptInvoicePicker@193`. **Class:** CHANGE/REUSE.
**Placement:** Invoice summary above amount/method inputs; native selector; IME-safe primary, actual pending/receipt outcome; no tabs.
**Preserve:** Existing payment requests, minor units, idempotency and receipt route.
**Direct cases:** UI-T02-08, UI-T03-05, UI-T04-05, UI-T05-01, UI-T05-02, UI-T05-03, UI-T05-04, UI-T05-05, UI-T06-01, UI-T06-02, UI-T06-03, UI-T06-10, UI-T07-06, UI-T12-01, UI-T12-03
**Case candidates:** UI-T01-01, UI-T02-08, UI-T02-10, UI-T03-05, UI-T04-04, UI-T04-05, UI-T05-01, UI-T05-02, UI-T05-03, UI-T05-04, UI-T05-05, UI-T06-01, UI-T06-02, UI-T06-03, UI-T06-10, UI-T07-06, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-06, UI-T12-07, UI-T12-09.
**Static scene seeds:** A-014-record-payment
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### AK-050 — `apps/android/app/src/main/java/de/madrasty/app/finance/StopQueue.kt`
**Allowed region:** `StopQueue@32; StopRows@53; StopDetail@71; StopDecision@81`. **Class:** CHANGE/REUSE.
**Placement:** Queue and detail grouped records; decision task confirmation and clear status.
**Preserve:** Stop lifecycle and authorization.
**Direct cases:** No direct source case; apply actual scene/profile obligations below.
**Case candidates:** UI-T01-01, UI-T01-06, UI-T02-09, UI-T02-10, UI-T03-02, UI-T03-05, UI-T04-02, UI-T04-04, UI-T04-06, UI-T05-01, UI-T06-01, UI-T06-03, UI-T09-08, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-06, UI-T12-07, UI-T12-09.
**Static scene seeds:** A-017-stop-queue, A-017-stop-detail, A-017-stop-request-decision
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### AK-051 — `apps/android/app/src/main/java/de/madrasty/app/finance/StopRequest.kt`
**Allowed region:** `StopRequest@25; RequestForm@34; StopMonths@74`. **Class:** CHANGE/REUSE.
**Placement:** Task form with month/fact rows, localized warning and actual submit feedback.
**Preserve:** Existing enrollment-stop request and month rules.
**Direct cases:** No direct source case; apply actual scene/profile obligations below.
**Case candidates:** UI-T01-01, UI-T02-10, UI-T03-05, UI-T04-04, UI-T05-01, UI-T06-01, UI-T06-03, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-06, UI-T12-07, UI-T12-09.
**Static scene seeds:** A-017-stop-request-decision
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### AK-052 — `apps/android/app/src/main/java/de/madrasty/app/finance/StopReview.kt`
**Allowed region:** `StopReview@34; ReviewQueue@55; ReviewDocument@73; RefundEditor@114; ResolutionEditor@153; ReviewMoney@217`. **Class:** CHANGE/REUSE.
**Placement:** Queue and grouped review detail; refund/resolution tasks with confirmed status; exact values.
**Preserve:** Existing review/refund/resolution rights and lifecycle.
**Direct cases:** No direct source case; apply actual scene/profile obligations below.
**Case candidates:** UI-T01-01, UI-T01-06, UI-T02-09, UI-T02-10, UI-T03-02, UI-T03-05, UI-T04-02, UI-T04-04, UI-T04-06, UI-T05-01, UI-T06-01, UI-T06-03, UI-T09-08, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-06, UI-T12-07, UI-T12-09.
**Static scene seeds:** A-018-stop-review-queue, A-018-stop-review-document, A-018-stop-refund-resolution
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### AK-053 — `apps/android/app/src/main/java/de/madrasty/app/finance/TransferDetails.kt`
**Allowed region:** `TransferDetails@16`. **Class:** CHANGE/REUSE.
**Placement:** Grouped transfer facts with shared copy and exact amount; real loading/error.
**Preserve:** Transfer data and access.
**Direct cases:** No direct source case; apply actual scene/profile obligations below.
**Case candidates:** UI-T01-01, UI-T01-06, UI-T02-10, UI-T03-02, UI-T04-06, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-06, UI-T12-07, UI-T12-09.
**Static scene seeds:** A-NEST-finance-transfer-detail
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

## B08-I01
Communication consumer integration

### WR-025 — `apps/web/src/app/[locale]/school/more/broadcasts/page.tsx`
**Allowed region:** `BroadcastPage -> BroadcastHub`. **Class:** CHANGE/REUSE.
**Placement:** Broadcast history browse shows tabs; composer task hides tabs; preserve guardian/thread redirects.
**Preserve:** Role guard and announcement/thread target.
**Direct cases:** No direct source case; apply actual scene/profile obligations below.
**Case candidates:** UI-T01-01, UI-T01-06, UI-T02-09, UI-T02-10, UI-T03-02, UI-T03-05, UI-T04-02, UI-T04-04, UI-T05-01, UI-T06-01, UI-T06-03, UI-T06-07, UI-T09-08, UI-T11-07, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-07, UI-T12-09.
**Static scene seeds:** W-025-broadcast-history, W-025-broadcast-composer
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### WR-039 — `apps/web/src/app/[locale]/school/more/message-reports/page.tsx`
**Allowed region:** `MessageReportsPage -> ReportQueue`. **Class:** CHANGE/REUSE.
**Placement:** Moderation browse/detail shows tabs; existing decision editor task hides tabs.
**Preserve:** Moderation rights and source access.
**Direct cases:** No direct source case; apply actual scene/profile obligations below.
**Case candidates:** UI-T01-01, UI-T01-06, UI-T02-09, UI-T02-10, UI-T03-02, UI-T03-05, UI-T04-02, UI-T04-04, UI-T04-06, UI-T05-01, UI-T06-01, UI-T06-03, UI-T09-08, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-07, UI-T12-09.
**Static scene seeds:** W-039-message-reports, W-039-reported-message-detail, W-039-moderation-decision
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### WR-040 — `apps/web/src/app/[locale]/school/more/news/page.tsx`
**Allowed region:** `PublishingPage -> SchoolPublishing`. **Class:** CHANGE/REUSE.
**Placement:** News browse/detail shows tabs; actual editor hides tabs.
**Preserve:** Publishing rights and existing query.
**Direct cases:** No direct source case; apply actual scene/profile obligations below.
**Case candidates:** UI-T01-01, UI-T01-05, UI-T01-06, UI-T02-08, UI-T02-09, UI-T02-10, UI-T03-02, UI-T03-05, UI-T04-02, UI-T04-04, UI-T04-06, UI-T05-01, UI-T05-02, UI-T05-03, UI-T05-04, UI-T05-05, UI-T06-01, UI-T06-03, UI-T07-07, UI-T09-06, UI-T09-08, UI-T10-02, UI-T10-03, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-07, UI-T12-09.
**Static scene seeds:** W-040-news-list, W-040-news-detail, W-040-news-editor
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### WR-041 — `apps/web/src/app/[locale]/school/more/notifications/page.tsx`
**Allowed region:** `NotificationsPage -> NotificationCenter`. **Class:** CHANGE/REUSE.
**Placement:** Notification list/detail retains owning tab only when launched in tab context; standalone/account caller hides tabs; header back to recorded caller. No new role rule.
**Preserve:** Notice target and return context.
**Direct cases:** No direct source case; apply actual scene/profile obligations below.
**Case candidates:** UI-T01-01, UI-T01-06, UI-T02-09, UI-T02-10, UI-T03-02, UI-T03-10, UI-T04-02, UI-T04-06, UI-T04-10, UI-T06-11, UI-T09-08, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-05, UI-T12-07, UI-T12-09.
**Static scene seeds:** W-041-notification-list, W-041-notice-detail, W-041-notification-onboarding
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### WR-048 — `apps/web/src/app/[locale]/school/more/updates/page.tsx`
**Allowed region:** `UpdatesPage -> CommunicationFeed`. **Class:** CHANGE/REUSE.
**Placement:** Messages-owned browse shows tabs; eligible clean feed minimization; open current detail/editor according to mode.
**Preserve:** Existing feed permissions and routing.
**Direct cases:** No direct source case; apply actual scene/profile obligations below.
**Case candidates:** UI-T01-01, UI-T01-06, UI-T02-09, UI-T02-10, UI-T03-02, UI-T03-07, UI-T04-02, UI-T09-08, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-07, UI-T12-09, UI-T12-12.
**Static scene seeds:** W-048-communication-feed
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### WF-016 — `apps/web/src/features/comms/BroadcastComposer.tsx`
**Allowed region:** `BroadcastHub@39; BroadcastComposer@92; BroadcastText@178`. **Class:** CHANGE/REUSE.
**Placement:** Existing broadcast history grouped, editor mode shared fields and action area, dirty confirmation and confirmed publish feedback.
**Preserve:** Draft, target scope, broadcast publishing and existing message links.
**Direct cases:** UI-T06-07, UI-T11-07
**Case candidates:** UI-T01-01, UI-T01-06, UI-T02-09, UI-T02-10, UI-T03-02, UI-T03-05, UI-T04-02, UI-T04-04, UI-T05-01, UI-T06-01, UI-T06-03, UI-T06-07, UI-T09-08, UI-T11-07, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-07, UI-T12-09.
**Static scene seeds:** W-025-broadcast-history, W-025-broadcast-composer
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### WF-017 — `apps/web/src/features/comms/CommunicationHub.tsx`
**Allowed region:** `CommunicationHub@12; CommunicationFeed@20`. **Class:** CHANGE/REUSE.
**Placement:** Shared segmented filters, root inbox/feed frame and grouped or independent feed items; no nav when existing thread/editor active.
**Preserve:** Existing section, routing and messages/feed permissions.
**Direct cases:** UI-T03-07, UI-T12-12
**Case candidates:** UI-T01-01, UI-T01-06, UI-T01-07, UI-T01-08, UI-T02-09, UI-T02-10, UI-T03-01, UI-T03-02, UI-T03-04, UI-T03-07, UI-T04-01, UI-T04-02, UI-T04-07, UI-T04-08, UI-T06-04, UI-T07-05, UI-T08-01, UI-T08-07, UI-T08-08, UI-T08-09, UI-T08-10, UI-T08-11, UI-T08-12, UI-T08-14, UI-T08-15, UI-T08-16, UI-T08-17, UI-T09-03, UI-T09-06, UI-T09-07, UI-T09-08, UI-T10-05, UI-T11-01, UI-T11-02, UI-T11-03, UI-T11-04, UI-T11-06, UI-T11-07, UI-T11-08, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-07, UI-T12-09, UI-T12-12.
**Static scene seeds:** W-048-communication-feed, W-ROOT-messages
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### WF-018 — `apps/web/src/features/comms/Conversation.tsx`
**Allowed region:** `Conversation@44; Timeline@211`. **Class:** CHANGE/REUSE.
**Placement:** Contact header, timeline scroll owner, group-aware bubbles and actual delivery/reply/reaction states; pointer swipe reply and anchored menu; composer and scroll anchor above keyboard; bubble-shaped loading.
**Preserve:** Message drafts, optimistic state already supported, delivery states, send/retry/media permissions and follow-tail logic.
**Direct cases:** UI-T03-02, UI-T03-05, UI-T03-06, UI-T04-02, UI-T04-05, UI-T04-08, UI-T06-07, UI-T07-05, UI-T08-09, UI-T08-11, UI-T08-14, UI-T08-15, UI-T08-16, UI-T09-06, UI-T09-07, UI-T10-05, UI-T11-02, UI-T11-03, UI-T11-04, UI-T11-05, UI-T11-06, UI-T11-07, UI-T11-08, UI-T11-09, UI-T12-01, UI-T12-02, UI-T12-08, UI-T12-10, UI-T12-11, UI-T12-14
**Case candidates:** UI-T01-01, UI-T01-07, UI-T01-08, UI-T02-09, UI-T02-10, UI-T03-01, UI-T03-02, UI-T03-05, UI-T03-06, UI-T03-07, UI-T04-02, UI-T04-05, UI-T04-07, UI-T04-08, UI-T06-04, UI-T06-07, UI-T07-03, UI-T07-05, UI-T07-06, UI-T07-07, UI-T08-01, UI-T08-08, UI-T08-09, UI-T08-10, UI-T08-11, UI-T08-12, UI-T08-14, UI-T08-15, UI-T08-16, UI-T08-17, UI-T09-06, UI-T09-07, UI-T10-05, UI-T11-01, UI-T11-02, UI-T11-03, UI-T11-04, UI-T11-05, UI-T11-06, UI-T11-07, UI-T11-08, UI-T11-09, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-07, UI-T12-08, UI-T12-09, UI-T12-10, UI-T12-11, UI-T12-14.
**Static scene seeds:** W-NEST-chat-thread, W-NEST-chat-context-menu
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### WF-019 — `apps/web/src/features/comms/HomeUpdates.tsx`
**Allowed region:** `HomeUpdates@6`. **Class:** CHANGE/REUSE.
**Placement:** Home update cards/rows align with shared group and status; reuse actual pending state.
**Preserve:** Existing update data and navigation.
**Direct cases:** No direct source case; apply actual scene/profile obligations below.
**Case candidates:** UI-T12-07, UI-T12-09.
**Static scene seeds:** Bind actual consuming scenes in B00; no fabricated screen.
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### WF-020 — `apps/web/src/features/comms/MediaComposer.tsx`
**Allowed region:** `MediaComposer@54`. **Class:** CHANGE/REUSE.
**Placement:** Existing attachment menu becomes shared action sheet; recording states morph mic/stop/review; actual upload progress and permission errors.
**Preserve:** Existing camera/file/recording pipeline, formats, limits, cancel and retry.
**Direct cases:** UI-T04-05, UI-T06-07, UI-T07-04, UI-T08-01, UI-T08-03, UI-T08-15, UI-T08-16, UI-T09-09, UI-T09-10, UI-T09-11, UI-T09-12, UI-T11-07, UI-T11-08, UI-T11-09, UI-T11-10
**Case candidates:** UI-T01-01, UI-T02-10, UI-T03-05, UI-T04-05, UI-T04-07, UI-T06-07, UI-T07-03, UI-T07-04, UI-T07-06, UI-T07-07, UI-T07-08, UI-T08-01, UI-T08-03, UI-T08-05, UI-T08-15, UI-T08-16, UI-T09-09, UI-T09-10, UI-T09-11, UI-T09-12, UI-T11-05, UI-T11-06, UI-T11-07, UI-T11-08, UI-T11-09, UI-T11-10, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-07, UI-T12-09, UI-T12-11.
**Static scene seeds:** W-NEST-chat-media, W-NEST-chat-voice-review, W-NEST-chat-attachment-picker
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### WF-021 — `apps/web/src/features/comms/NotificationCenter.tsx`
**Allowed region:** `NotificationCenter@101; ScopedNotificationCenter@105; NoticeDetail@184; NotificationOnboarding@225; PushPreferences@242; ScopedPushPreferences@246`. **Class:** CHANGE/REUSE.
**Placement:** Notification list grouped with badge and timestamp, detail rows, settings switch rows and permission recovery; keep all existing links.
**Preserve:** Notification target authorization, push binding, read state and permission flow.
**Direct cases:** UI-T06-11
**Case candidates:** UI-T01-01, UI-T01-06, UI-T02-09, UI-T02-10, UI-T03-02, UI-T03-10, UI-T04-02, UI-T04-06, UI-T04-10, UI-T06-11, UI-T09-08, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-05, UI-T12-07, UI-T12-09.
**Static scene seeds:** W-041-notification-list, W-041-notice-detail, W-041-notification-onboarding
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### WF-022 — `apps/web/src/features/comms/ReportQueue.tsx`
**Allowed region:** `ReportQueue@68; ReportMessage@36; PrivateChatMedia@26`. **Class:** CHANGE/REUSE.
**Placement:** Moderation record rows and detail grouped evidence; private media view and existing resolution action; no new moderation behavior.
**Preserve:** Report authorization, source access and existing decisions.
**Direct cases:** No direct source case; apply actual scene/profile obligations below.
**Case candidates:** UI-T01-01, UI-T01-06, UI-T02-09, UI-T02-10, UI-T03-02, UI-T03-05, UI-T04-02, UI-T04-04, UI-T04-06, UI-T05-01, UI-T06-01, UI-T06-03, UI-T09-08, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-07, UI-T12-09.
**Static scene seeds:** W-039-message-reports, W-039-reported-message-detail, W-039-moderation-decision
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### WF-023 — `apps/web/src/features/comms/SchoolPublishing.tsx`
**Allowed region:** `SchoolPublishing@77; CalendarPublishing@83; PublishingWithOptions@103; PublishingPanel@108; MonthPicker@203; ContentCard@238; EventDate@249; PublishingEditor@256`. **Class:** CHANGE/REUSE.
**Placement:** Existing feed cards, event/date shared grid and editor fields; publication editor uses task frame, actual state and confirmation.
**Preserve:** News/event permissions, schedule/locale fields, publication lifecycle.
**Direct cases:** UI-T01-05, UI-T02-08, UI-T05-01, UI-T05-02, UI-T05-03, UI-T05-04, UI-T05-05, UI-T07-07, UI-T09-06, UI-T10-02, UI-T10-03
**Case candidates:** UI-T01-01, UI-T01-05, UI-T01-06, UI-T02-08, UI-T02-09, UI-T02-10, UI-T03-02, UI-T03-05, UI-T04-02, UI-T04-04, UI-T04-06, UI-T05-01, UI-T05-02, UI-T05-03, UI-T05-04, UI-T05-05, UI-T06-01, UI-T06-03, UI-T07-07, UI-T09-06, UI-T09-08, UI-T10-01, UI-T10-02, UI-T10-03, UI-T10-04, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-07, UI-T12-09, UI-T12-11.
**Static scene seeds:** W-040-news-list, W-040-news-detail, W-040-news-editor, W-ROOT-calendar, W-NEST-calendar-event-detail, W-NEST-calendar-event-editor
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### WF-024 — `apps/web/src/features/comms/SharedChatMedia.tsx`
**Allowed region:** `SharedChatMedia@12`. **Class:** CHANGE/REUSE.
**Placement:** Media grid placeholders and full-screen viewer chrome; back and focus restore; no private snapshot transition.
**Preserve:** Existing private media access and preview URL lifecycle.
**Direct cases:** UI-T04-07, UI-T07-08, UI-T08-05, UI-T11-05, UI-T11-10, UI-T12-11
**Case candidates:** UI-T01-01, UI-T02-10, UI-T04-05, UI-T04-07, UI-T06-07, UI-T07-04, UI-T07-08, UI-T08-01, UI-T08-03, UI-T08-05, UI-T08-15, UI-T08-16, UI-T09-09, UI-T09-10, UI-T09-11, UI-T09-12, UI-T11-05, UI-T11-07, UI-T11-08, UI-T11-09, UI-T11-10, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-07, UI-T12-09, UI-T12-11.
**Static scene seeds:** W-NEST-chat-media
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### WF-025 — `apps/web/src/features/comms/StartConversation.tsx`
**Allowed region:** `StartConversation@16; HomeworkConversation@43`. **Class:** CHANGE/REUSE.
**Placement:** Existing first-contact form/compose region uses chat composer and no main nav; contact action rows and actual loading.
**Preserve:** Existing contact access, message start and draft lifecycle.
**Direct cases:** UI-T09-13, UI-T09-14
**Case candidates:** UI-T01-01, UI-T02-10, UI-T03-05, UI-T04-05, UI-T09-13, UI-T09-14, UI-T11-06, UI-T11-07, UI-T11-08, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-07, UI-T12-09.
**Static scene seeds:** W-006-first-contact
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### WF-026 — `apps/web/src/features/comms/ThreadInbox.tsx`
**Allowed region:** `ThreadInbox@32; ThreadRow@116; ContactProfile@141`. **Class:** CHANGE/REUSE.
**Placement:** Search/filter above grouped rows, 76px minimum and 48 avatar; direct-manipulation swipe reveals existing actions only, one open, long-press and visible accessible action menu; list skeleton.
**Preserve:** Inbox search/filter/archive, pin/mute, thread IDs, unread and existing requests.
**Direct cases:** UI-T01-07, UI-T01-08, UI-T02-09, UI-T03-01, UI-T03-07, UI-T04-07, UI-T04-08, UI-T06-04, UI-T07-05, UI-T08-01, UI-T08-08, UI-T08-09, UI-T08-10, UI-T08-11, UI-T08-12, UI-T08-14, UI-T08-15, UI-T08-16, UI-T08-17, UI-T09-06, UI-T09-07, UI-T10-05, UI-T11-01, UI-T11-02, UI-T11-03, UI-T11-04, UI-T11-06, UI-T11-07, UI-T11-08, UI-T12-01, UI-T12-02, UI-T12-03
**Case candidates:** UI-T01-01, UI-T01-07, UI-T01-08, UI-T02-09, UI-T02-10, UI-T03-01, UI-T03-02, UI-T03-04, UI-T03-05, UI-T03-06, UI-T03-07, UI-T04-01, UI-T04-02, UI-T04-05, UI-T04-07, UI-T04-08, UI-T06-04, UI-T06-07, UI-T07-03, UI-T07-05, UI-T07-06, UI-T07-07, UI-T08-01, UI-T08-07, UI-T08-08, UI-T08-09, UI-T08-10, UI-T08-11, UI-T08-12, UI-T08-14, UI-T08-15, UI-T08-16, UI-T08-17, UI-T09-03, UI-T09-06, UI-T09-07, UI-T10-05, UI-T11-01, UI-T11-02, UI-T11-03, UI-T11-04, UI-T11-05, UI-T11-06, UI-T11-07, UI-T11-08, UI-T11-09, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-07, UI-T12-08, UI-T12-09, UI-T12-10, UI-T12-11, UI-T12-12, UI-T12-14.
**Static scene seeds:** W-ROOT-messages, W-NEST-chat-context-menu
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### WF-027 — `apps/web/src/features/comms/VoiceDraftPreview.tsx`
**Allowed region:** `VoiceDraftPreview@7`. **Class:** CHANGE/REUSE.
**Placement:** Existing waveform, elapsed position/play/pause, send/delete controls; real audio position, accessible duration.
**Preserve:** Audio resource ownership, callbacks and draft.
**Direct cases:** UI-T11-09
**Case candidates:** UI-T01-01, UI-T02-10, UI-T03-05, UI-T04-05, UI-T06-07, UI-T07-04, UI-T08-01, UI-T08-03, UI-T08-15, UI-T08-16, UI-T09-09, UI-T09-10, UI-T09-11, UI-T09-12, UI-T11-06, UI-T11-07, UI-T11-08, UI-T11-09, UI-T11-10, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-07, UI-T12-09.
**Static scene seeds:** W-NEST-chat-voice-review
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### AK-023 — `apps/android/app/src/main/java/de/madrasty/app/comms/BroadcastComposer.kt`
**Allowed region:** `BroadcastHub@100; BroadcastThreadLink@139; BroadcastComposer@160; BroadcastFields@264; BroadcastHistory@274; BroadcastCard@309`. **Class:** CHANGE/REUSE.
**Placement:** Grouped broadcast history and existing compose task; scope and localized text, dirty exit and confirmed publish feedback.
**Preserve:** Existing broadcast drafts, targets, publishing and message links.
**Direct cases:** No direct source case; apply actual scene/profile obligations below.
**Case candidates:** UI-T01-01, UI-T01-06, UI-T02-09, UI-T02-10, UI-T03-02, UI-T03-05, UI-T04-02, UI-T04-04, UI-T05-01, UI-T06-01, UI-T06-03, UI-T09-08, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-07, UI-T12-09.
**Static scene seeds:** A-019-broadcast-history, A-019-broadcast-composer
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### AK-024 — `apps/android/app/src/main/java/de/madrasty/app/comms/CommunicationFeed.kt`
**Allowed region:** `CommunicationFeed@47`. **Class:** CHANGE/REUSE.
**Placement:** Feed filters and existing publication content cards, grouped where related; actual loading and eligible long-list motion.
**Preserve:** Existing feed section, role rights and actions.
**Direct cases:** No direct source case; apply actual scene/profile obligations below.
**Case candidates:** UI-T01-01, UI-T01-06, UI-T02-09, UI-T02-10, UI-T03-02, UI-T04-02, UI-T09-08, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-07, UI-T12-09.
**Static scene seeds:** A-007-communication-feed
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### AK-025 — `apps/android/app/src/main/java/de/madrasty/app/comms/Conversation.kt`
**Allowed region:** `Conversation@111; ChatSendAction@300; MessageTimeline@310; ChatMessageItem@442; CommunicationBubble@518; ChatReactions@531; SharedChatMediaDialog@585`. **Class:** CHANGE/REUSE.
**Placement:** Timeline owns scroll/IME anchor; existing message item grouping, reply gesture, anchored actions and actual delivery/reaction state; shared viewer, bubble skeleton; only visible new-item motion.
**Preserve:** Existing drafts, media, sends, retries, message read/follow-tail and authorization.
**Direct cases:** UI-T03-05, UI-T03-06, UI-T04-02, UI-T04-05, UI-T07-05, UI-T07-08, UI-T08-05, UI-T08-09, UI-T08-13, UI-T08-14, UI-T08-15, UI-T09-06, UI-T09-07, UI-T10-05, UI-T11-02, UI-T11-03, UI-T11-04, UI-T11-05, UI-T11-06, UI-T11-07, UI-T11-08, UI-T11-09, UI-T11-10, UI-T12-08, UI-T12-11, UI-T12-14
**Case candidates:** UI-T01-01, UI-T01-07, UI-T01-08, UI-T02-09, UI-T02-10, UI-T03-01, UI-T03-05, UI-T03-06, UI-T03-07, UI-T04-02, UI-T04-05, UI-T06-07, UI-T07-03, UI-T07-04, UI-T07-05, UI-T07-06, UI-T07-07, UI-T07-08, UI-T08-05, UI-T08-09, UI-T08-10, UI-T08-13, UI-T08-14, UI-T08-15, UI-T08-16, UI-T08-17, UI-T09-06, UI-T09-07, UI-T09-12, UI-T10-05, UI-T11-01, UI-T11-02, UI-T11-03, UI-T11-04, UI-T11-05, UI-T11-06, UI-T11-07, UI-T11-08, UI-T11-09, UI-T11-10, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-07, UI-T12-08, UI-T12-09, UI-T12-11, UI-T12-14.
**Static scene seeds:** A-008-conversation, A-008-message-context-menu, A-008-shared-media, A-008-voice-record-review
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### AK-027 — `apps/android/app/src/main/java/de/madrasty/app/comms/MediaComposer.kt`
**Allowed region:** `MediaComposer@91; PrivateChatMedia@277; ChatMediaPreview@304; VoicePreview@327`. **Class:** CHANGE/REUSE.
**Placement:** Native existing attachment sheet, permission state, mic/record/review UI; actual playback progress and upload; privacy-safe viewer.
**Preserve:** Media capture/transfer and permissions, recording data and draft lifecycle.
**Direct cases:** UI-T04-05, UI-T06-07, UI-T07-04, UI-T08-16, UI-T09-12, UI-T11-07, UI-T11-08, UI-T11-09, UI-T11-10
**Case candidates:** UI-T01-01, UI-T02-10, UI-T03-05, UI-T03-06, UI-T04-02, UI-T04-05, UI-T06-07, UI-T07-03, UI-T07-04, UI-T07-05, UI-T07-06, UI-T07-07, UI-T07-08, UI-T08-05, UI-T08-09, UI-T08-13, UI-T08-14, UI-T08-15, UI-T08-16, UI-T09-06, UI-T09-07, UI-T09-12, UI-T10-05, UI-T11-02, UI-T11-03, UI-T11-04, UI-T11-05, UI-T11-06, UI-T11-07, UI-T11-08, UI-T11-09, UI-T11-10, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-07, UI-T12-08, UI-T12-09, UI-T12-11, UI-T12-14.
**Static scene seeds:** A-NEST-chat-attachments, A-008-shared-media, A-008-voice-record-review
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### AK-029 — `apps/android/app/src/main/java/de/madrasty/app/comms/NotificationCenter.kt`
**Allowed region:** `NotificationCenter@141; NoticeDetail@221; NotificationOnboarding@278; DeviceNotificationSettings@306; NotificationAction@89`. **Class:** CHANGE/REUSE.
**Placement:** Notification group rows with true counts/time, detail link, native preference rows and permission recovery.
**Preserve:** Push binding, authorization, read/notification state and system permission behavior.
**Direct cases:** No direct source case; apply actual scene/profile obligations below.
**Case candidates:** UI-T01-01, UI-T01-06, UI-T02-09, UI-T02-10, UI-T03-02, UI-T03-10, UI-T04-02, UI-T04-06, UI-T04-10, UI-T09-08, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-05, UI-T12-07, UI-T12-09.
**Static scene seeds:** A-020-notification-list, A-020-notice-detail, A-020-notification-onboarding
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### AK-031 — `apps/android/app/src/main/java/de/madrasty/app/comms/ReportQueue.kt`
**Allowed region:** `ReportChatMessage@47; ReportQueue@90; MessageReportDetail@168`. **Class:** CHANGE/REUSE.
**Placement:** Moderation group rows and detail evidence, native media viewer, action group and confirmation if existing.
**Preserve:** Report source rights and decision logic.
**Direct cases:** No direct source case; apply actual scene/profile obligations below.
**Case candidates:** UI-T01-01, UI-T01-06, UI-T02-09, UI-T02-10, UI-T03-02, UI-T03-05, UI-T04-02, UI-T04-04, UI-T04-06, UI-T05-01, UI-T06-01, UI-T06-03, UI-T09-08, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-07, UI-T12-09.
**Static scene seeds:** A-009-message-reports, A-009-report-detail, A-009-moderation-decision
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### AK-033 — `apps/android/app/src/main/java/de/madrasty/app/comms/SchoolPublishing.kt`
**Allowed region:** `SchoolPublicationScreen@92; PublicationFeed@148; MonthGrid@233; PublicationCard@280; EventTimingLine@294; PublicationEditor@326; LocalizedFields@503; PickDate@512; PickTime@521`. **Class:** CHANGE/REUSE.
**Placement:** Calendar/agenda and independent publication cards; native date/time controls, task editor and state feedback.
**Preserve:** Existing publication data, permissions, dates and draft/publish lifecycle.
**Direct cases:** UI-T10-02, UI-T10-03
**Case candidates:** UI-T01-01, UI-T01-06, UI-T02-09, UI-T02-10, UI-T03-02, UI-T03-05, UI-T04-02, UI-T04-04, UI-T04-06, UI-T05-01, UI-T06-01, UI-T06-03, UI-T09-08, UI-T10-01, UI-T10-02, UI-T10-03, UI-T10-04, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-07, UI-T12-09, UI-T12-11.
**Static scene seeds:** A-ROOT-calendar, A-NEST-calendar-event-detail, A-NEST-calendar-event-editor, A-022-publication-feed, A-022-publication-detail, A-022-publication-editor
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### AK-034 — `apps/android/app/src/main/java/de/madrasty/app/comms/StartConversation.kt`
**Allowed region:** `StartConversation@22; HomeworkConversation@37`. **Class:** CHANGE/REUSE.
**Placement:** Contact selection and existing first-message composer, no main nav while composing.
**Preserve:** Current contact permissions and message startup.
**Direct cases:** No direct source case; apply actual scene/profile obligations below.
**Case candidates:** UI-T01-01, UI-T02-10, UI-T03-05, UI-T04-05, UI-T11-06, UI-T11-07, UI-T11-08, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-07, UI-T12-09.
**Static scene seeds:** A-006-first-contact
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### AK-035 — `apps/android/app/src/main/java/de/madrasty/app/comms/ThreadInbox.kt`
**Allowed region:** `ThreadInbox@99; ThreadRows@168; ThreadBack@208; ThreadScreen@214; ContactProfileDialog@242; ThreadAvatar@284`. **Class:** CHANGE/REUSE.
**Placement:** Existing LazyColumn retains stable keys and scroll; 80dp row/48 avatar, native action menu and direct swipe, one open; ThreadScreen hides tabs and uses chat frame; contact dialog uses native shared modal.
**Preserve:** Inbox filters, thread data, actions and unread state.
**Direct cases:** UI-T01-07, UI-T01-08, UI-T02-09, UI-T03-01, UI-T03-07, UI-T07-05, UI-T08-09, UI-T08-10, UI-T08-13, UI-T08-14, UI-T08-15, UI-T08-17, UI-T09-07, UI-T10-05, UI-T11-01, UI-T11-02, UI-T11-03, UI-T11-04, UI-T11-08, UI-T12-01, UI-T12-03
**Case candidates:** UI-T01-01, UI-T01-07, UI-T01-08, UI-T02-09, UI-T02-10, UI-T03-01, UI-T03-04, UI-T03-05, UI-T03-06, UI-T03-07, UI-T04-01, UI-T04-02, UI-T04-05, UI-T07-05, UI-T07-08, UI-T08-05, UI-T08-07, UI-T08-09, UI-T08-10, UI-T08-13, UI-T08-14, UI-T08-15, UI-T08-17, UI-T09-03, UI-T09-06, UI-T09-07, UI-T10-05, UI-T11-01, UI-T11-02, UI-T11-03, UI-T11-04, UI-T11-05, UI-T11-06, UI-T11-07, UI-T11-08, UI-T11-09, UI-T11-10, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-07, UI-T12-08, UI-T12-09, UI-T12-11, UI-T12-14.
**Static scene seeds:** A-ROOT-messages, A-008-conversation
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

## B09-I01
Shared shell, UI owners, CSS and routing reconciliation

### WU-001 — `apps/web/src/ui/AccountIcon.tsx`
**Allowed region:** `AccountIcon@2`. **Class:** CHANGE/REUSE.
**Placement:** Use same semantic icon sizing/color, not a second style system.
**Preserve:** Existing account icon meaning.
**Direct cases:** UI-T01-01, UI-T01-09
**Case candidates:** UI-T01-01, UI-T01-09, UI-T12-07, UI-T12-09.
**Static scene seeds:** Bind actual consuming scenes in B00; no fabricated screen.
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### WU-003 — `apps/web/src/ui/AppSettingsSheet.tsx`
**Allowed region:** `AppSettingsSheet@7`. **Class:** CHANGE/REUSE.
**Placement:** Use shared dialog/sheet wrapper for existing settings trigger and rows; focus and restore; medium/full according to content.
**Preserve:** All current settings actions and language/theme callbacks.
**Direct cases:** UI-T01-03, UI-T03-01, UI-T04-05, UI-T05-05, UI-T05-06, UI-T07-01, UI-T07-02, UI-T07-03, UI-T07-04, UI-T07-05, UI-T07-06, UI-T07-08, UI-T08-01, UI-T08-05, UI-T08-11, UI-T09-11, UI-T12-03, UI-T12-14
**Case candidates:** UI-T01-01, UI-T01-03, UI-T01-04, UI-T01-08, UI-T01-12, UI-T02-10, UI-T03-01, UI-T03-02, UI-T03-03, UI-T03-04, UI-T03-05, UI-T03-06, UI-T03-07, UI-T03-08, UI-T03-09, UI-T03-10, UI-T04-01, UI-T04-02, UI-T04-03, UI-T04-04, UI-T04-05, UI-T04-06, UI-T04-07, UI-T04-08, UI-T04-09, UI-T04-10, UI-T05-05, UI-T05-06, UI-T06-08, UI-T07-01, UI-T07-02, UI-T07-03, UI-T07-04, UI-T07-05, UI-T07-06, UI-T07-07, UI-T07-08, UI-T08-01, UI-T08-02, UI-T08-03, UI-T08-04, UI-T08-05, UI-T08-09, UI-T08-10, UI-T08-11, UI-T08-12, UI-T08-14, UI-T08-16, UI-T08-17, UI-T09-07, UI-T09-11, UI-T11-04, UI-T11-06, UI-T11-07, UI-T11-10, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-07, UI-T12-08, UI-T12-09, UI-T12-10, UI-T12-11, UI-T12-12, UI-T12-14.
**Static scene seeds:** W-NEST-account-menu
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### WU-004 — `apps/web/src/ui/AsyncSurface.tsx`
**Allowed region:** `AsyncSurface@20; ColdLoad@52; DelayedStatus@75; Forbidden@84; Retry@94`. **Class:** CHANGE/REUSE.
**Placement:** Replace generic two-bar ColdLoad with registered variants; preserve displayed data during refresh; overlay/inline feedback stable; use localized empty/error/forbidden states and real retry.
**Preserve:** Existing state discriminator, retry callback, authorization, no extra requests.
**Direct cases:** UI-T04-02, UI-T05-01, UI-T05-02, UI-T05-03, UI-T05-04, UI-T05-05, UI-T05-06, UI-T06-03, UI-T06-10, UI-T07-03, UI-T08-04, UI-T08-10, UI-T09-01, UI-T09-02, UI-T09-03, UI-T09-04, UI-T09-05, UI-T09-06, UI-T09-07, UI-T09-08, UI-T09-09, UI-T09-10, UI-T09-11, UI-T09-12, UI-T09-13, UI-T09-14, UI-T11-06, UI-T11-09, UI-T12-03, UI-T12-07
**Case candidates:** UI-T04-02, UI-T05-01, UI-T05-02, UI-T05-03, UI-T05-04, UI-T05-05, UI-T05-06, UI-T06-03, UI-T06-10, UI-T07-03, UI-T08-04, UI-T08-10, UI-T09-01, UI-T09-02, UI-T09-03, UI-T09-04, UI-T09-05, UI-T09-06, UI-T09-07, UI-T09-08, UI-T09-09, UI-T09-10, UI-T09-11, UI-T09-12, UI-T09-13, UI-T09-14, UI-T11-06, UI-T11-09, UI-T12-03, UI-T12-07, UI-T12-09.
**Static scene seeds:** Bind actual consuming scenes in B00; no fabricated screen.
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### WU-005 — `apps/web/src/ui/Icon.tsx`
**Allowed region:** `Icon@44`. **Class:** CHANGE/REUSE.
**Placement:** Map existing names to semantic registry; standard 24, compact 20, chevron 16; decorative vs labeled icons; direction only for directional glyphs.
**Preserve:** Existing meaning, no icon dependency.
**Direct cases:** UI-T01-01, UI-T01-06, UI-T01-09, UI-T11-01, UI-T11-08, UI-T12-02
**Case candidates:** UI-T01-01, UI-T01-06, UI-T01-09, UI-T11-01, UI-T11-08, UI-T12-02, UI-T12-07, UI-T12-09.
**Static scene seeds:** Bind actual consuming scenes in B00; no fabricated screen.
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### WU-006 — `apps/web/src/ui/MoreBackLink.tsx`
**Allowed region:** `MoreBackLink@10; ApplicationMoreBackLink@35`. **Class:** CHANGE/REUSE.
**Placement:** Move presentation to compact header leading action; remove duplicate in content only after header coverage.
**Preserve:** Existing contextual return href and label.
**Direct cases:** UI-T03-02, UI-T04-06
**Case candidates:** UI-T03-02, UI-T04-06, UI-T12-07, UI-T12-09.
**Static scene seeds:** Bind actual consuming scenes in B00; no fabricated screen.
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### WU-007 — `apps/web/src/ui/MoreGroup.tsx`
**Allowed region:** `MoreGroup@3`. **Class:** CHANGE/REUSE.
**Placement:** Render group heading outside borderless grouped surface and row chevrons only on actual links; shared icon and spacing.
**Preserve:** Existing link destinations and visibility.
**Direct cases:** UI-T01-06, UI-T02-03, UI-T03-01, UI-T07-08, UI-T08-01, UI-T08-08
**Case candidates:** UI-T01-01, UI-T01-06, UI-T02-03, UI-T02-10, UI-T03-01, UI-T03-04, UI-T04-01, UI-T07-08, UI-T08-01, UI-T08-07, UI-T08-08, UI-T09-03, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-07, UI-T12-09.
**Static scene seeds:** W-ROOT-more
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### WU-008 — `apps/web/src/ui/PresentationLanguage.tsx`
**Allowed region:** `PresentationDocument@18; LanguageSettings@25`. **Class:** CHANGE/REUSE.
**Placement:** Apply existing locale direction and shared row/select styling; preserve document language and system fallback; no new font.
**Preserve:** Locale cookie, language update, RTL rules.
**Direct cases:** UI-T01-10, UI-T04-09, UI-T04-10, UI-T08-05, UI-T08-12, UI-T12-02, UI-T12-11, UI-T12-14
**Case candidates:** UI-T01-10, UI-T04-09, UI-T04-10, UI-T08-05, UI-T08-12, UI-T12-02, UI-T12-07, UI-T12-09, UI-T12-11, UI-T12-14.
**Static scene seeds:** Bind actual consuming scenes in B00; no fabricated screen.
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### WU-009 — `apps/web/src/ui/PullToRefresh.tsx`
**Allowed region:** `usePullToRefresh@12; PullRefreshIndicator@60; PullToRefresh@68`. **Class:** CHANGE/REUSE.
**Placement:** Keep hook owner; implement transform-based indicator without changing scroll layout; enable via explicit screen eligibility; guard axis, dirty, in-flight, pointer cancel.
**Preserve:** Existing refresh callbacks and scope; no double refresh.
**Direct cases:** UI-T04-07, UI-T04-08, UI-T08-08, UI-T08-09, UI-T08-10, UI-T08-11, UI-T08-12, UI-T08-14, UI-T09-07, UI-T11-02
**Case candidates:** UI-T04-07, UI-T04-08, UI-T08-08, UI-T08-09, UI-T08-10, UI-T08-11, UI-T08-12, UI-T08-14, UI-T09-07, UI-T11-02, UI-T12-07, UI-T12-09.
**Static scene seeds:** Bind actual consuming scenes in B00; no fabricated screen.
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### WU-010 — `apps/web/src/ui/RecordValues.tsx`
**Allowed region:** `ConfirmedAt@17; CopyValue@22`. **Class:** CHANGE/REUSE.
**Placement:** Shared value row and copy action: Bidi isolation, tabular figures, localized confirmation, 44 hit target.
**Preserve:** Value formatting and clipboard failure handling.
**Direct cases:** UI-T01-06, UI-T05-05, UI-T12-02
**Case candidates:** UI-T01-06, UI-T05-05, UI-T12-02, UI-T12-07, UI-T12-09.
**Static scene seeds:** Bind actual consuming scenes in B00; no fabricated screen.
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### WU-011 — `apps/web/src/ui/RoleHero.tsx`
**Allowed region:** `RoleHero@6`. **Class:** CHANGE/REUSE.
**Placement:** Remove persona-specific appearance; render HeroCard radius 24, 20 padding and shared action; metric/hero content supplied by caller.
**Preserve:** Role-specific text and permitted actions, no data change.
**Direct cases:** UI-T01-01, UI-T01-02, UI-T01-09, UI-T02-08, UI-T12-13
**Case candidates:** UI-T01-01, UI-T01-02, UI-T01-09, UI-T02-08, UI-T12-07, UI-T12-09, UI-T12-13.
**Static scene seeds:** Bind actual consuming scenes in B00; no fabricated screen.
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### WU-012 — `apps/web/src/ui/SchoolLink.tsx`
**Allowed region:** `SchoolLink@6; PendingIndicator@15`. **Class:** CHANGE/REUSE.
**Placement:** Use for internal navigation only; show stable pending indicator without delaying link; connect guarded internal exit paths; cosmetic actions are not links.
**Preserve:** Next Link semantics, href, prefetch and browser Back/Forward.
**Direct cases:** UI-T04-06, UI-T04-08, UI-T05-01, UI-T08-04, UI-T09-02, UI-T12-08
**Case candidates:** UI-T04-06, UI-T04-08, UI-T05-01, UI-T08-04, UI-T09-02, UI-T12-07, UI-T12-08, UI-T12-09.
**Static scene seeds:** Bind actual consuming scenes in B00; no fabricated screen.
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### WU-013 — `apps/web/src/ui/Shell.tsx`
**Allowed region:** `SchoolHeader@32; SchoolShell@55; ScopedShell@75; ScopeSheet@382`. **Class:** CHANGE/REUSE.
**Placement:** SchoolHeader: existing notification then account trigger as two actions; settings and role switch become account overlay entries, only where authorized. ScopedShell: own safe areas, scroll, title, screen-kind bottom area, tab history, eligible iOS compact nav and exit guard; ScopeSheet uses shared modal.
**Preserve:** Existing destinations/order, guardian no More, account/session/persona partition, scope validation, deep links, focus/scroll memory, role switch and permissions.
**Direct cases:** UI-T01-04, UI-T01-08, UI-T01-12, UI-T02-10, UI-T03-01, UI-T03-02, UI-T03-03, UI-T03-04, UI-T03-05, UI-T03-06, UI-T03-07, UI-T03-08, UI-T03-09, UI-T03-10, UI-T04-01, UI-T04-02, UI-T04-03, UI-T04-04, UI-T04-05, UI-T04-06, UI-T04-07, UI-T04-08, UI-T04-09, UI-T04-10, UI-T05-05, UI-T05-06, UI-T06-08, UI-T07-03, UI-T07-04, UI-T07-06, UI-T07-08, UI-T08-01, UI-T08-02, UI-T08-03, UI-T08-04, UI-T08-05, UI-T08-09, UI-T08-10, UI-T08-12, UI-T08-14, UI-T08-16, UI-T08-17, UI-T09-07, UI-T09-11, UI-T11-04, UI-T11-06, UI-T11-07, UI-T11-10, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-07, UI-T12-08, UI-T12-09, UI-T12-10, UI-T12-11, UI-T12-12, UI-T12-14
**Case candidates:** UI-T01-01, UI-T01-03, UI-T01-04, UI-T01-08, UI-T01-12, UI-T02-10, UI-T03-01, UI-T03-02, UI-T03-03, UI-T03-04, UI-T03-05, UI-T03-06, UI-T03-07, UI-T03-08, UI-T03-09, UI-T03-10, UI-T04-01, UI-T04-02, UI-T04-03, UI-T04-04, UI-T04-05, UI-T04-06, UI-T04-07, UI-T04-08, UI-T04-09, UI-T04-10, UI-T05-05, UI-T05-06, UI-T06-05, UI-T06-08, UI-T07-01, UI-T07-02, UI-T07-03, UI-T07-04, UI-T07-05, UI-T07-06, UI-T07-07, UI-T07-08, UI-T08-01, UI-T08-02, UI-T08-03, UI-T08-04, UI-T08-05, UI-T08-09, UI-T08-10, UI-T08-11, UI-T08-12, UI-T08-14, UI-T08-16, UI-T08-17, UI-T09-07, UI-T09-11, UI-T11-04, UI-T11-06, UI-T11-07, UI-T11-10, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-07, UI-T12-08, UI-T12-09, UI-T12-10, UI-T12-11, UI-T12-12, UI-T12-14.
**Static scene seeds:** W-NEST-account-menu, W-NEST-scope-sheet
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### CS-001 — `apps/web/src/app/mobile-account-polish.css`
**Allowed region:** `.profile-data-row; .profile-security-links; profile header actions around line75`. **Class:** CHANGE/REUSE.
**Placement:** Shared profile fact rows and full min hit targets; remove min-inline-size:0 on interactive target unless separate hit wrapper guarantees size; action spacing 8/12.
**Preserve:** Existing account/profile/child layout and action visibility.
**Direct cases:** UI-T02-04, UI-T12-01
**Case candidates:** UI-T02-04, UI-T12-01, UI-T12-07, UI-T12-09.
**Static scene seeds:** Bind actual consuming scenes in B00; no fabricated screen.
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### CS-002 — `apps/web/src/app/native-polish.css`
**Allowed region:** `[data-platform=ios/android]; [data-reference-*]; .school-nav; .comms-hub; .comms-message; .final-new-chat`. **Class:** CHANGE/REUSE.
**Placement:** Retain platform adapter; unify persona reference styles into shared semantic variants; iOS pill stable clearance and fallback; new-chat white -> onPrimary; group-aware chat bubbles/timestamps; preserve hit geometry and visible menu access.
**Preserve:** Platform detection fallback, safe areas, existing reference behavior where not intentionally replaced.
**Direct cases:** UI-T01-01, UI-T01-03, UI-T01-11, UI-T01-12, UI-T02-10, UI-T03-01, UI-T03-02, UI-T03-07, UI-T07-05, UI-T08-01, UI-T08-02, UI-T08-03, UI-T11-01, UI-T11-03, UI-T11-05, UI-T12-01, UI-T12-02, UI-T12-09, UI-T12-11, UI-T12-12
**Case candidates:** UI-T01-01, UI-T01-03, UI-T01-11, UI-T01-12, UI-T02-10, UI-T03-01, UI-T03-02, UI-T03-07, UI-T07-05, UI-T08-01, UI-T08-02, UI-T08-03, UI-T11-01, UI-T11-03, UI-T11-05, UI-T12-01, UI-T12-02, UI-T12-07, UI-T12-09, UI-T12-11, UI-T12-12.
**Static scene seeds:** Bind actual consuming scenes in B00; no fabricated screen.
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### CS-003 — `apps/web/src/app/school.css`
**Allowed region:** `shared variables; .plain-button/.primary-button/.hero-action; .auth-card/.auth-form; .group-row; .school-content; .class-settings-toggle; .comms-*; .family-*`. **Class:** CHANGE/REUSE.
**Placement:** Semantic token variables and shared base classes; preserve 44/48 minimum; class summary line298 -> full row, checkbox line225 full label, family actions 620–621 -> 12 independent; split decorative separator/outline; remove local duplicates only after consumers migrated.
**Preserve:** CSS order, RTL, focus, reduced-motion and existing layout contracts.
**Direct cases:** UI-T01-01, UI-T01-03, UI-T01-05, UI-T01-10, UI-T01-11, UI-T01-12, UI-T02-03, UI-T02-04, UI-T02-05, UI-T02-07, UI-T02-08, UI-T02-10, UI-T03-01, UI-T03-02, UI-T03-03, UI-T03-07, UI-T05-01, UI-T06-08, UI-T07-01, UI-T08-04, UI-T08-12, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-11, UI-T12-12
**Case candidates:** UI-T01-01, UI-T01-03, UI-T01-05, UI-T01-10, UI-T01-11, UI-T01-12, UI-T02-03, UI-T02-04, UI-T02-05, UI-T02-07, UI-T02-08, UI-T02-10, UI-T03-01, UI-T03-02, UI-T03-03, UI-T03-07, UI-T05-01, UI-T06-08, UI-T07-01, UI-T08-04, UI-T08-12, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-07, UI-T12-09, UI-T12-11, UI-T12-12.
**Static scene seeds:** Bind actual consuming scenes in B00; no fabricated screen.
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### CS-004 — `apps/web/src/app/teacher-academic.css`
**Allowed region:** `.teacher-academic-work; .teacher-gradebook > .header-actions; .group-list button.group-row`. **Class:** CHANGE/REUSE.
**Placement:** Replace local row/form/action geometry with shared tokens, preserve dense grade layout; remove duplicated persona presentation.
**Preserve:** Academic editor layout and semantic classes.
**Direct cases:** UI-T01-10, UI-T02-04, UI-T02-10, UI-T06-08
**Case candidates:** UI-T01-10, UI-T02-04, UI-T02-10, UI-T06-08, UI-T12-07, UI-T12-09.
**Static scene seeds:** Bind actual consuming scenes in B00; no fabricated screen.
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### CS-005 — `apps/web/src/app/teacher-polish.css`
**Allowed region:** `.teacher-attendance-controls; .teacher-attendance-links; .attendance-approval-actions`. **Class:** CHANGE/REUSE.
**Placement:** Move dimensions/shape/color to shared controls; 8 related and 12 independent action gaps; retain only attendance-specific structure, not persona styling.
**Preserve:** Roster, approval flow and specific layout structure.
**Direct cases:** UI-T01-11, UI-T02-04, UI-T02-10, UI-T06-08
**Case candidates:** UI-T01-11, UI-T02-04, UI-T02-10, UI-T06-08, UI-T12-07, UI-T12-09.
**Static scene seeds:** Bind actual consuming scenes in B00; no fabricated screen.
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### CS-007 — `apps/web/src/features/school/AdminClassMonitor.module.css`
**Allowed region:** `.root; .toolbar; .chips; .status`. **Class:** CHANGE/REUSE.
**Placement:** Shared section and filter spacing, group surfaces, status semantic tokens; chips passive vs interactive clearly distinguished.
**Preserve:** Class/student view layout and filters.
**Direct cases:** No direct source case; apply actual scene/profile obligations below.
**Case candidates:** UI-T12-07, UI-T12-09.
**Static scene seeds:** Bind actual consuming scenes in B00; no fabricated screen.
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### CS-008 — `apps/web/src/features/school/AdminTeachingOverview.module.css`
**Allowed region:** `local report/list styles`. **Class:** CHANGE/REUSE.
**Placement:** Use shared class row/section, existing report columns adapt by D15; no local palette.
**Preserve:** Existing report layout and content.
**Direct cases:** No direct source case; apply actual scene/profile obligations below.
**Case candidates:** UI-T12-07, UI-T12-09.
**Static scene seeds:** Bind actual consuming scenes in B00; no fabricated screen.
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### CS-010 — `apps/web/src/features/school/StaffWorkspace.module.css`
**Allowed region:** `.smallButton; .primary/.secondary; .toolbar; .card; .input/.select`. **Class:** CHANGE/REUSE.
**Placement:** Remove 38px action override; shared 48 secondary, 50 primary, field tokens, grouped rows; replace hardcoded palette.
**Preserve:** Existing staff grid, responsive workspace and forms.
**Direct cases:** UI-T01-01, UI-T01-03, UI-T02-02, UI-T02-04, UI-T02-07, UI-T02-10, UI-T03-07, UI-T06-03, UI-T09-09, UI-T12-01, UI-T12-11, UI-T12-12
**Case candidates:** UI-T01-01, UI-T01-03, UI-T02-02, UI-T02-04, UI-T02-07, UI-T02-10, UI-T03-07, UI-T06-03, UI-T09-09, UI-T12-01, UI-T12-07, UI-T12-09, UI-T12-11, UI-T12-12.
**Static scene seeds:** Bind actual consuming scenes in B00; no fabricated screen.
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### WR-009 — `apps/web/src/app/[locale]/layout.tsx`
**Allowed region:** `LocaleLayout; viewport; metadata`. **Class:** CHANGE/REUSE.
**Placement:** Root language/direction, CSS token import and actual theme chrome. Do not set user-scalable=no.
**Preserve:** Locale validation, metadata, manifest, current language resolver.
**Direct cases:** No direct source case; apply actual scene/profile obligations below.
**Case candidates:** UI-T02-10, UI-T12-07, UI-T12-09.
**Static scene seeds:** Bind actual consuming scenes in B00; no fabricated screen.
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### WR-011 — `apps/web/src/app/[locale]/open/[kind]/[id]/page.tsx`
**Allowed region:** `SchoolResourceLanding`. **Class:** CHANGE/REUSE.
**Placement:** Keep authorized redirect branches; any current unavailable text uses recovery surface without new actions.
**Preserve:** Resource validation, session next target and authorization.
**Direct cases:** No direct source case; apply actual scene/profile obligations below.
**Case candidates:** UI-T01-01, UI-T02-10, UI-T09-09, UI-T09-10, UI-T09-11, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-05, UI-T12-07, UI-T12-09.
**Static scene seeds:** W-011-resource-unavailable-if-rendered
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### WR-013 — `apps/web/src/app/[locale]/school/[tab]/page.tsx`
**Allowed region:** `SchoolPage; tabs; HomeGreeting; SchoolHome; Families; Children; DailyAttendance; CommunicationHub; SchoolPublishing; MoreGroup`. **Class:** CHANGE/REUSE.
**Placement:** Use explicit seven-tab mode table; dynamic editor/thread states hide tabs; eliminate duplicated h1 only if accessible shell heading exists.
**Preserve:** Tab authorization, dynamic search params, role menu capabilities, all legacy aliases and destination links.
**Direct cases:** No direct source case; apply actual scene/profile obligations below.
**Case candidates:** UI-T01-01, UI-T01-06, UI-T02-03, UI-T02-10, UI-T03-01, UI-T03-04, UI-T04-01, UI-T07-08, UI-T08-01, UI-T08-07, UI-T08-08, UI-T09-03, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-07, UI-T12-09.
**Static scene seeds:** W-ROOT-more
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### WR-018 — `apps/web/src/app/[locale]/school/layout.tsx`
**Allowed region:** `SchoolLayout@10`. **Class:** CHANGE/REUSE.
**Placement:** Pass actual route context and shared screen-kind registration; do not read extra school data for presentation.
**Preserve:** Session, initial scope/theme, server layout boundary.
**Direct cases:** No direct source case; apply actual scene/profile obligations below.
**Case candidates:** UI-T02-10, UI-T12-07, UI-T12-09.
**Static scene seeds:** Bind actual consuming scenes in B00; no fabricated screen.
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### AK-081 — `apps/android/app/src/main/java/de/madrasty/app/ui/AsyncSurface.kt`
**Allowed region:** `AsyncSurface@53; ColdLoad@98; SkeletonBar@131; DelayedRefresh@137; Notice@145`. **Class:** CHANGE/REUSE.
**Placement:** Register V2 skeleton shapes at existing AsyncState render branches; retain content on refresh, state-specific text, real retry and focus; no artificial delay.
**Preserve:** Existing AsyncState contracts and error/retry semantics.
**Direct cases:** UI-T05-02, UI-T05-05, UI-T05-06, UI-T07-03, UI-T08-04, UI-T08-10, UI-T09-01, UI-T09-02, UI-T09-03, UI-T09-04, UI-T09-05, UI-T09-06, UI-T09-07, UI-T09-08, UI-T09-09, UI-T09-10, UI-T09-11, UI-T09-13, UI-T09-14, UI-T11-09, UI-T12-03, UI-T12-07
**Case candidates:** UI-T05-02, UI-T05-05, UI-T05-06, UI-T07-03, UI-T08-04, UI-T08-10, UI-T09-01, UI-T09-02, UI-T09-03, UI-T09-04, UI-T09-05, UI-T09-06, UI-T09-07, UI-T09-08, UI-T09-09, UI-T09-10, UI-T09-11, UI-T09-13, UI-T09-14, UI-T11-09, UI-T12-03, UI-T12-07, UI-T12-09.
**Static scene seeds:** Bind actual consuming scenes in B00; no fabricated screen.
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### AK-082 — `apps/android/app/src/main/java/de/madrasty/app/ui/GuardianChildPicker.kt`
**Allowed region:** `GuardianChildPicker@30`. **Class:** CHANGE/REUSE.
**Placement:** Existing trigger uses shared selected row and Material modal/menu where appropriate, selected check and full-width touch.
**Preserve:** Existing child choice, authorization, scope.
**Direct cases:** UI-T06-05, UI-T07-02
**Case candidates:** UI-T01-01, UI-T02-10, UI-T06-05, UI-T07-02, UI-T07-03, UI-T07-06, UI-T07-07, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-07, UI-T12-09.
**Static scene seeds:** A-NEST-child-picker
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### AK-083 — `apps/android/app/src/main/java/de/madrasty/app/ui/InterfaceLanguage.kt`
**Allowed region:** `InterfaceLanguageProvider@54; InterfaceSettingsAction@77; InterfaceLanguageWorkspace@116`. **Class:** CHANGE/REUSE.
**Placement:** Settings action is same account/overflow entry; existing language and notifications in grouped native sheet; preserve keyboard hide/focus and selection.
**Preserve:** Language provider, existing preferences, locale and RTL.
**Direct cases:** UI-T01-10, UI-T04-10, UI-T12-02, UI-T12-11
**Case candidates:** UI-T01-01, UI-T01-10, UI-T02-06, UI-T02-10, UI-T03-01, UI-T04-10, UI-T06-11, UI-T07-03, UI-T07-06, UI-T07-07, UI-T07-08, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-07, UI-T12-09, UI-T12-11.
**Static scene seeds:** A-NEST-account-menu
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### AK-084 — `apps/android/app/src/main/java/de/madrasty/app/ui/NativePolish.kt`
**Allowed region:** `PolishDetailHeader@42; PolishGroup@56; PolishEditor@68; PolishRow@75; PolishScopeSelector@99; PolishScopeSheet@110`. **Class:** CHANGE/REUSE.
**Placement:** DetailHeader presentation goes to shared top bar; Group radius 16 default, Editor selected by screen kind rather than polished boolean/role, Row min56/72/88 with sibling actions, scope sheet with native ModalBottomSheet and selected state.
**Preserve:** Existing callbacks, scope authorization, native selection semantics.
**Direct cases:** UI-T01-01, UI-T01-03, UI-T01-04, UI-T01-05, UI-T01-06, UI-T01-09, UI-T01-11, UI-T02-03, UI-T02-04, UI-T02-07, UI-T02-08, UI-T02-10, UI-T03-02, UI-T03-03, UI-T04-06, UI-T05-01, UI-T05-05, UI-T05-06, UI-T06-03, UI-T06-05, UI-T07-01, UI-T07-02, UI-T07-03, UI-T07-05, UI-T07-06, UI-T07-07, UI-T08-04, UI-T08-05, UI-T08-08, UI-T08-11, UI-T08-12, UI-T08-13, UI-T08-14, UI-T09-09, UI-T10-02, UI-T12-01, UI-T12-03, UI-T12-12, UI-T12-14
**Case candidates:** UI-T01-01, UI-T01-03, UI-T01-04, UI-T01-05, UI-T01-06, UI-T01-09, UI-T01-11, UI-T02-03, UI-T02-04, UI-T02-07, UI-T02-08, UI-T02-10, UI-T03-02, UI-T03-03, UI-T04-06, UI-T05-01, UI-T05-05, UI-T05-06, UI-T06-03, UI-T06-05, UI-T07-01, UI-T07-02, UI-T07-03, UI-T07-05, UI-T07-06, UI-T07-07, UI-T08-04, UI-T08-05, UI-T08-08, UI-T08-11, UI-T08-12, UI-T08-13, UI-T08-14, UI-T09-09, UI-T10-02, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-07, UI-T12-09, UI-T12-12, UI-T12-14.
**Static scene seeds:** A-NEST-scope-sheet
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### AK-085 — `apps/android/app/src/main/java/de/madrasty/app/ui/PolishDateField.kt`
**Allowed region:** `PolishDateField@37`. **Class:** CHANGE/REUSE.
**Placement:** Central date input/picker visual contract, native DatePicker, full 48dp target; localize label/error.
**Preserve:** Current accepted dates, callbacks, parsing.
**Direct cases:** UI-T06-02, UI-T10-04
**Case candidates:** UI-T06-02, UI-T10-04, UI-T12-07, UI-T12-09.
**Static scene seeds:** Bind actual consuming scenes in B00; no fabricated screen.
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### AK-086 — `apps/android/app/src/main/java/de/madrasty/app/ui/RecordValues.kt`
**Allowed region:** `ConfirmedAt@56; CopyValue@65`. **Class:** CHANGE/REUSE.
**Placement:** Shared record facts with tabular values, bidi isolation and 48dp copy action; feedback at existing action.
**Preserve:** Value/time formatting and clipboard behavior.
**Direct cases:** UI-T01-06, UI-T05-05, UI-T12-02
**Case candidates:** UI-T01-06, UI-T05-05, UI-T12-02, UI-T12-07, UI-T12-09.
**Static scene seeds:** Bind actual consuming scenes in B00; no fabricated screen.
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### AK-087 — `apps/android/app/src/main/java/de/madrasty/app/ui/RoleHero.kt`
**Allowed region:** `RoleHero@30; AdminRoleHero@34; GuardianRoleHero@38; RoleHeroContent@45`. **Class:** CHANGE/REUSE.
**Placement:** All hero presentations delegate to one shared 24dp shape and 20 padding; only content/action props vary; no per-role palette.
**Preserve:** Existing content and actions.
**Direct cases:** UI-T01-02
**Case candidates:** UI-T01-02, UI-T12-07, UI-T12-09.
**Static scene seeds:** Bind actual consuming scenes in B00; no fabricated screen.
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### AK-088 — `apps/android/app/src/main/java/de/madrasty/app/ui/SchoolShell.kt`
**Allowed region:** `SchoolShell@78; SchoolIcon@172; SchoolNavigationBar@177`. **Class:** CHANGE/REUSE.
**Placement:** Scaffold with one inset/scroll owner, native compact/medium app bar, native bottom NavigationBar or rail when fits; root actions notifications/account; register current screen kind and clean refresh eligibility.
**Preserve:** Permitted tabs, selected tab, state restoration, current native ripple and edge-to-edge.
**Direct cases:** UI-T01-04, UI-T01-08, UI-T01-09, UI-T02-10, UI-T03-01, UI-T03-02, UI-T03-03, UI-T03-04, UI-T03-05, UI-T03-06, UI-T03-07, UI-T03-08, UI-T03-09, UI-T03-10, UI-T04-01, UI-T04-06, UI-T04-08, UI-T04-09, UI-T07-06, UI-T07-08, UI-T08-01, UI-T08-02, UI-T08-03, UI-T08-04, UI-T08-08, UI-T08-10, UI-T08-11, UI-T08-12, UI-T08-13, UI-T08-15, UI-T08-16, UI-T09-07, UI-T11-06, UI-T11-07, UI-T12-01, UI-T12-02, UI-T12-08, UI-T12-09, UI-T12-12, UI-T12-14
**Case candidates:** UI-T01-04, UI-T01-08, UI-T01-09, UI-T02-10, UI-T03-01, UI-T03-02, UI-T03-03, UI-T03-04, UI-T03-05, UI-T03-06, UI-T03-07, UI-T03-08, UI-T03-09, UI-T03-10, UI-T04-01, UI-T04-06, UI-T04-08, UI-T04-09, UI-T07-06, UI-T07-08, UI-T08-01, UI-T08-02, UI-T08-03, UI-T08-04, UI-T08-08, UI-T08-10, UI-T08-11, UI-T08-12, UI-T08-13, UI-T08-15, UI-T08-16, UI-T09-07, UI-T11-06, UI-T11-07, UI-T12-01, UI-T12-02, UI-T12-07, UI-T12-08, UI-T12-09, UI-T12-12, UI-T12-14.
**Static scene seeds:** Bind actual consuming scenes in B00; no fabricated screen.
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### AK-089 — `apps/android/app/src/main/java/de/madrasty/app/ui/SchoolTheme.kt`
**Allowed region:** `SchoolTheme@45; SchoolWorkspaceTheme@54`. **Class:** CHANGE/REUSE.
**Placement:** Map semantic tokens into MaterialTheme colorScheme/Typography/shapes; remove duplicate scoped visual overrides only after parity; keep system/user theme priority and native behavior.
**Preserve:** Current dark-mode selection, Material default semantics and contrast.
**Direct cases:** UI-T01-01, UI-T01-03, UI-T01-10, UI-T01-11, UI-T01-12, UI-T04-09, UI-T08-05, UI-T08-12, UI-T12-03, UI-T12-09, UI-T12-11, UI-T12-14
**Case candidates:** UI-T01-01, UI-T01-03, UI-T01-10, UI-T01-11, UI-T01-12, UI-T04-09, UI-T08-05, UI-T08-12, UI-T12-03, UI-T12-07, UI-T12-09, UI-T12-11, UI-T12-14.
**Static scene seeds:** Bind actual consuming scenes in B00; no fabricated screen.
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

## B09-I02
School, enrollment, staff, family, tasks and home consumers

### WR-016 — `apps/web/src/app/[locale]/school/home/queues/[key]/page.tsx`
**Allowed region:** `WorkQueuePage -> WorkQueue`. **Class:** CHANGE/REUSE.
**Placement:** Home-owned list, show tabs and back; actual queue actions open existing destination.
**Preserve:** Queue key validation and permissions.
**Direct cases:** No direct source case; apply actual scene/profile obligations below.
**Case candidates:** UI-T01-01, UI-T01-06, UI-T02-09, UI-T02-10, UI-T03-02, UI-T04-02, UI-T08-06, UI-T09-03, UI-T09-08, UI-T09-13, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-07, UI-T12-09, UI-T12-13.
**Static scene seeds:** W-016-work-queue
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### WR-017 — `apps/web/src/app/[locale]/school/home/tasks/page.tsx`
**Allowed region:** `TasksPage -> AdminWork`. **Class:** CHANGE/REUSE.
**Placement:** Home-owned task list, show tabs; header back; no new task destinations.
**Preserve:** Admin authorization and date.
**Direct cases:** No direct source case; apply actual scene/profile obligations below.
**Case candidates:** UI-T01-01, UI-T01-06, UI-T02-09, UI-T02-10, UI-T03-02, UI-T04-02, UI-T08-06, UI-T09-03, UI-T09-08, UI-T09-13, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-07, UI-T12-09, UI-T12-13.
**Static scene seeds:** W-017-admin-tasks
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### WR-019 — `apps/web/src/app/[locale]/school/loading.tsx`
**Allowed region:** `LoadingSchoolRoute@2`. **Class:** CHANGE/REUSE.
**Placement:** Generic route fallback has stable shell and appropriate neutral reserved area; leaf async region owns precise skeleton. No double skeleton or new fetch.
**Preserve:** Current Suspense and localized loading labels.
**Direct cases:** UI-T09-01, UI-T09-02, UI-T09-13
**Case candidates:** UI-T09-01, UI-T09-02, UI-T09-13.
**Static scene seeds:** Bind actual consuming scenes in B00; no fabricated screen.
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### WR-021 — `apps/web/src/app/[locale]/school/more/assignments/page.tsx`
**Allowed region:** `AssignmentPage -> StaffProvisionOnly; StaffAssignments; StaffWorkspace`. **Class:** CHANGE/REUSE.
**Placement:** Staff browse/detail shows tabs; provisioning, assignment and staff editors hide tabs; keep class-target redirect.
**Preserve:** Role/capability branches and existing class redirect.
**Direct cases:** No direct source case; apply actual scene/profile obligations below.
**Case candidates:** UI-T01-01, UI-T01-06, UI-T02-02, UI-T02-05, UI-T02-08, UI-T02-09, UI-T02-10, UI-T03-02, UI-T03-05, UI-T04-02, UI-T04-04, UI-T04-06, UI-T05-01, UI-T06-01, UI-T06-03, UI-T06-04, UI-T06-05, UI-T06-09, UI-T07-02, UI-T07-07, UI-T08-05, UI-T08-16, UI-T09-04, UI-T09-08, UI-T10-02, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-07, UI-T12-09, UI-T12-11.
**Static scene seeds:** W-021-staff-directory, W-021-staff-detail, W-021-staff-provision, W-021-staff-assignment-editor
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### WR-027 — `apps/web/src/app/[locale]/school/more/classes/page.tsx`
**Allowed region:** `ClassesPage -> ClassWorkspace`. **Class:** CHANGE/REUSE.
**Placement:** Class/roster browse and detail show tabs; class creation/transfer/rollover edit hides tabs.
**Preserve:** Class/year/query and access.
**Direct cases:** No direct source case; apply actual scene/profile obligations below.
**Case candidates:** UI-T01-01, UI-T01-06, UI-T02-03, UI-T02-09, UI-T02-10, UI-T03-02, UI-T03-05, UI-T04-02, UI-T04-04, UI-T04-06, UI-T05-01, UI-T06-01, UI-T06-03, UI-T09-08, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-07, UI-T12-09.
**Static scene seeds:** W-027-class-workspace, W-027-class-roster, W-027-class-edit, W-027-transfer-rollover
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### WR-049 — `apps/web/src/app/[locale]/school/students/import/page.tsx`
**Allowed region:** `FamilyImportPage -> FamilyImport`. **Class:** CHANGE/REUSE.
**Placement:** Import wizard hides tabs; header back; existing stage progression and submit.
**Preserve:** Import rights and job/session state.
**Direct cases:** No direct source case; apply actual scene/profile obligations below.
**Case candidates:** UI-T01-01, UI-T02-05, UI-T02-10, UI-T03-05, UI-T04-04, UI-T05-01, UI-T06-06, UI-T06-07, UI-T06-08, UI-T06-10, UI-T09-02, UI-T09-12, UI-T09-13, UI-T09-14, UI-T11-10, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-04, UI-T12-07, UI-T12-09.
**Static scene seeds:** W-049-family-import, W-049-import-review
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### WF-059 — `apps/web/src/features/school/AdminClassMonitor.tsx`
**Allowed region:** `Empty@72; Count@81; Topic@84; PublishedResults@88; ClassDetails@104; StudentDetails@204; AdminClassMonitor@260`. **Class:** CHANGE/REUSE.
**Placement:** Header filters and class list use search/scope controls; class/student detail summaries and result rows, clear empty/retry; any edit subview uses editor frame.
**Preserve:** Existing filters, year/class/student route params, result access.
**Direct cases:** UI-T06-04, UI-T09-03, UI-T09-13
**Case candidates:** UI-T01-01, UI-T01-06, UI-T02-09, UI-T02-10, UI-T03-02, UI-T03-09, UI-T04-02, UI-T04-06, UI-T06-04, UI-T09-03, UI-T09-08, UI-T09-13, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-07, UI-T12-09.
**Static scene seeds:** W-042-class-monitor, W-042-class-detail, W-042-student-detail
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### WF-060 — `apps/web/src/features/school/AdminTeachingOverview.tsx`
**Allowed region:** `AdminTeachingOverview@37`. **Class:** CHANGE/REUSE.
**Placement:** At report-loading branch around line 87 replace plain waiting text with class list skeleton; class summaries grouped and searchable.
**Preserve:** Report query, class links, authorization.
**Direct cases:** UI-T09-03, UI-T09-13
**Case candidates:** UI-T01-01, UI-T01-06, UI-T02-09, UI-T02-10, UI-T03-02, UI-T03-09, UI-T04-02, UI-T06-04, UI-T09-03, UI-T09-08, UI-T09-13, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-07, UI-T12-09.
**Static scene seeds:** W-042-class-monitor
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### WF-062 — `apps/web/src/features/school/ClassTeachersPanel.tsx`
**Allowed region:** `ClassTeachersPanel@33`. **Class:** CHANGE/REUSE.
**Placement:** Teacher rows within class detail; selection and assignment controls shared; existing async teacher list uses skeleton.
**Preserve:** Class/year/teacher scope and role rights.
**Direct cases:** No direct source case; apply actual scene/profile obligations below.
**Case candidates:** UI-T01-01, UI-T01-06, UI-T02-03, UI-T02-05, UI-T02-10, UI-T03-02, UI-T03-05, UI-T04-04, UI-T04-06, UI-T05-01, UI-T06-01, UI-T06-03, UI-T06-05, UI-T07-02, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-07, UI-T12-09.
**Static scene seeds:** W-021-staff-assignment-editor, W-027-class-roster
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### WF-063 — `apps/web/src/features/school/DirectStaffForm.tsx`
**Allowed region:** `DirectStaffForm@44`. **Class:** CHANGE/REUSE.
**Placement:** Use shared field rows; at line 92 cancel switches to secondary 48 min, save stays primary, 12 action gap; localized validation beneath fields.
**Preserve:** Account provisioning and invitation behavior.
**Direct cases:** UI-T02-02, UI-T02-08, UI-T05-01, UI-T06-01, UI-T06-03, UI-T06-09, UI-T07-07
**Case candidates:** UI-T01-01, UI-T02-02, UI-T02-08, UI-T02-10, UI-T03-05, UI-T04-04, UI-T05-01, UI-T06-01, UI-T06-03, UI-T06-09, UI-T07-07, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-07, UI-T12-09.
**Static scene seeds:** W-021-staff-provision
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### WF-064 — `apps/web/src/features/school/Enrollments.tsx`
**Allowed region:** `ClassWorkspace@73; ClassForm@158; Roster@180; Rollover@291; Feedback@360`. **Class:** CHANGE/REUSE.
**Placement:** Class workspace browse groups; class settings summary full-width disclosure >=44; roster rows; transfer/rollover form and confirm overlay, primary action separate.
**Preserve:** Existing class, enrollment, transfer and rollover checks/payloads.
**Direct cases:** UI-T02-03
**Case candidates:** UI-T01-01, UI-T01-06, UI-T02-03, UI-T02-09, UI-T02-10, UI-T03-02, UI-T03-05, UI-T04-02, UI-T04-04, UI-T04-06, UI-T05-01, UI-T06-01, UI-T06-03, UI-T09-08, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-07, UI-T12-09.
**Static scene seeds:** W-027-class-workspace, W-027-class-roster, W-027-class-edit, W-027-transfer-rollover
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### WF-065 — `apps/web/src/features/school/ExistingAdminAccount.tsx`
**Allowed region:** `ExistingAdminAccount@10`. **Class:** CHANGE/REUSE.
**Placement:** Existing admin identity and credential form use shared input/action controls.
**Preserve:** Existing credential/account binding behavior.
**Direct cases:** No direct source case; apply actual scene/profile obligations below.
**Case candidates:** UI-T01-01, UI-T02-02, UI-T02-08, UI-T02-10, UI-T03-05, UI-T04-04, UI-T05-01, UI-T06-01, UI-T06-03, UI-T06-09, UI-T07-07, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-07, UI-T12-09.
**Static scene seeds:** W-021-staff-provision
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### WF-066 — `apps/web/src/features/school/Families.tsx`
**Allowed region:** `Families@88; RecordPicker@138; RecordEditor@163; ProfileForm@201; Relationships@262; Children@327; ChildDetail@349`. **Class:** CHANGE/REUSE.
**Placement:** Search/list avatar rows; relationship and child details grouped, sibling row actions, record editor uses form controls and sticky-safe save/cancel; full-size pickers.
**Preserve:** Relationship links, authorized child, filters, return context, edit persistence.
**Direct cases:** UI-T01-05, UI-T01-07, UI-T02-04, UI-T02-09, UI-T04-07, UI-T06-04, UI-T08-05, UI-T08-15, UI-T08-16, UI-T09-04, UI-T09-14, UI-T11-10
**Case candidates:** UI-T01-01, UI-T01-05, UI-T01-06, UI-T01-07, UI-T02-04, UI-T02-09, UI-T02-10, UI-T03-01, UI-T03-02, UI-T03-04, UI-T03-05, UI-T04-01, UI-T04-04, UI-T04-06, UI-T04-07, UI-T05-01, UI-T06-01, UI-T06-03, UI-T06-04, UI-T06-05, UI-T07-01, UI-T07-02, UI-T07-03, UI-T07-06, UI-T08-05, UI-T08-07, UI-T08-15, UI-T08-16, UI-T09-03, UI-T09-04, UI-T09-14, UI-T11-10, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-05, UI-T12-07, UI-T12-09.
**Static scene seeds:** W-ROOT-students, W-ROOT-children, W-NEST-family-record, W-NEST-family-profile-edit, W-NEST-family-relationships, W-NEST-child-detail
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### WF-067 — `apps/web/src/features/school/FamilyGroups.tsx`
**Allowed region:** `FamilyGroupList@24; FamilyGroupProfile@39; GroupChild@69; GroupGuardian@80`. **Class:** CHANGE/REUSE.
**Placement:** Group list rows; detail person groups; separate trailing actions; edit mode form action area.
**Preserve:** Family/guardian/child IDs, links and permission checks.
**Direct cases:** UI-T02-04, UI-T09-04, UI-T09-14
**Case candidates:** UI-T01-01, UI-T01-05, UI-T01-06, UI-T01-07, UI-T02-04, UI-T02-09, UI-T02-10, UI-T03-01, UI-T03-02, UI-T03-04, UI-T04-01, UI-T04-06, UI-T04-07, UI-T06-04, UI-T08-05, UI-T08-07, UI-T08-15, UI-T08-16, UI-T09-03, UI-T09-04, UI-T09-14, UI-T11-10, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-05, UI-T12-07, UI-T12-09.
**Static scene seeds:** W-ROOT-students, W-NEST-family-group
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### WF-068 — `apps/web/src/features/school/FamilyImport.tsx`
**Allowed region:** `FamilyImport@79; ImportRow@277`. **Class:** CHANGE/REUSE.
**Placement:** Stage indicator at existing stage title; file picker, mapping fields, dense review rows and actual pending progress near existing action; checkbox full row; stable geometry.
**Preserve:** Import stage count, upload, parsing, revision, review/commit, no new API.
**Direct cases:** UI-T02-05, UI-T06-06, UI-T06-07, UI-T06-10, UI-T09-02, UI-T09-12, UI-T09-13, UI-T09-14, UI-T11-10, UI-T12-04
**Case candidates:** UI-T01-01, UI-T02-05, UI-T02-10, UI-T03-05, UI-T04-04, UI-T05-01, UI-T06-06, UI-T06-07, UI-T06-08, UI-T06-10, UI-T09-02, UI-T09-12, UI-T09-13, UI-T09-14, UI-T11-10, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-04, UI-T12-07, UI-T12-09.
**Static scene seeds:** W-049-family-import, W-049-import-review
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### WF-069 — `apps/web/src/features/school/FamilyPeople.tsx`
**Allowed region:** `ExistingPersonPicker@9`. **Class:** CHANGE/REUSE.
**Placement:** Existing person search results become selection rows, full-width hit area and list-shaped loading; selection stays scoped.
**Preserve:** Existing person search and link callbacks.
**Direct cases:** No direct source case; apply actual scene/profile obligations below.
**Case candidates:** UI-T01-01, UI-T02-10, UI-T07-03, UI-T07-06, UI-T07-07, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-07, UI-T12-09.
**Static scene seeds:** W-NEST-existing-person-picker
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### WF-070 — `apps/web/src/features/school/GuardianChildMenu.tsx`
**Allowed region:** `GuardianChildMenu@8`. **Class:** CHANGE/REUSE.
**Placement:** Existing child trigger stays at header context; accessible selection sheet or anchored picker, selected check and focus return; no new child carousel.
**Preserve:** Existing selected ID, authorization, single-child plain label.
**Direct cases:** UI-T06-05, UI-T07-01, UI-T07-02, UI-T07-03, UI-T07-06
**Case candidates:** UI-T01-01, UI-T01-05, UI-T01-07, UI-T02-04, UI-T02-09, UI-T02-10, UI-T03-01, UI-T03-04, UI-T04-01, UI-T04-07, UI-T06-04, UI-T06-05, UI-T07-01, UI-T07-02, UI-T07-03, UI-T07-06, UI-T07-07, UI-T08-05, UI-T08-07, UI-T08-15, UI-T08-16, UI-T09-03, UI-T09-04, UI-T09-14, UI-T11-10, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-07, UI-T12-09.
**Static scene seeds:** W-ROOT-children, W-NEST-guardian-child-picker
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### WF-071 — `apps/web/src/features/school/HomeGreeting.tsx`
**Allowed region:** `HomeGreeting@9`. **Class:** CHANGE/REUSE.
**Placement:** Use heading token and localized greeting; no duplicate large heading after collapse.
**Preserve:** Existing time-based greeting text.
**Direct cases:** No direct source case; apply actual scene/profile obligations below.
**Case candidates:** UI-T01-01, UI-T01-02, UI-T01-05, UI-T02-10, UI-T03-01, UI-T03-04, UI-T04-01, UI-T08-06, UI-T08-07, UI-T09-03, UI-T09-13, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-07, UI-T12-09, UI-T12-13.
**Static scene seeds:** W-ROOT-home
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### WF-072 — `apps/web/src/features/school/NewFamily.tsx`
**Allowed region:** `YearPicker@70; ClassPicker@76; NewFamilyForm@90; AddFamilyChildForm@190`. **Class:** CHANGE/REUSE.
**Placement:** At existing stage form, shared step label, field groups and back/next/save; review rows and whole-label check; don't add stages.
**Preserve:** Existing steps, validation, creation payload and class/guardian associations.
**Direct cases:** UI-T06-05, UI-T06-06, UI-T06-10, UI-T06-11, UI-T07-02
**Case candidates:** UI-T01-01, UI-T02-10, UI-T03-05, UI-T04-04, UI-T05-01, UI-T06-01, UI-T06-03, UI-T06-05, UI-T06-06, UI-T06-10, UI-T06-11, UI-T07-02, UI-T09-12, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-07, UI-T12-09.
**Static scene seeds:** W-NEST-new-family-wizard, W-NEST-add-child
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### WF-073 — `apps/web/src/features/school/SchoolHome.tsx`
**Allowed region:** `SchoolHome@32; TeacherHome@49; GuardianHome@72; TodayLessons@98`. **Class:** CHANGE/REUSE.
**Placement:** At root, shared hero then 24-gap sections, metric rows and grouped shortcuts; actual cold region hero/metrics/lessons skeleton; initial stagger only first load.
**Preserve:** Existing role data, selected child, lesson order and links.
**Direct cases:** UI-T01-02, UI-T01-05, UI-T03-04, UI-T08-07, UI-T09-03, UI-T09-13
**Case candidates:** UI-T01-01, UI-T01-02, UI-T01-05, UI-T02-10, UI-T03-01, UI-T03-04, UI-T04-01, UI-T08-06, UI-T08-07, UI-T09-03, UI-T09-13, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-07, UI-T12-09, UI-T12-13.
**Static scene seeds:** W-ROOT-home
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### WF-074 — `apps/web/src/features/school/StaffAssignments.tsx`
**Allowed region:** `WorkNotice@58; StaffAssignments@63; ProfileForm@174; Capabilities@209; StaffSelect@214; AssignmentForm@220; AssignmentCard@240; TeachingSummary@281`. **Class:** CHANGE/REUSE.
**Placement:** Scope/filter rows then staff assignments grouped; capability checks entire label; assignment editor bottom actions; date ranges and feedback visible.
**Preserve:** Assignment windows, permissions, role/capability values and requests.
**Direct cases:** UI-T02-05, UI-T06-05, UI-T07-02
**Case candidates:** UI-T01-01, UI-T01-06, UI-T02-02, UI-T02-05, UI-T02-09, UI-T02-10, UI-T03-02, UI-T03-05, UI-T04-02, UI-T04-04, UI-T04-06, UI-T05-01, UI-T06-01, UI-T06-03, UI-T06-04, UI-T06-05, UI-T07-02, UI-T08-05, UI-T08-16, UI-T09-04, UI-T09-08, UI-T10-02, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-07, UI-T12-09, UI-T12-11.
**Static scene seeds:** W-021-staff-directory, W-021-staff-detail, W-021-staff-assignment-editor
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### WF-075 — `apps/web/src/features/school/StaffProvisionOnly.tsx`
**Allowed region:** `StaffProvisionOnly@8`. **Class:** CHANGE/REUSE.
**Placement:** Use same Staff form style as DirectStaffForm; no role-specific style.
**Preserve:** Provision-only rights and existing flow.
**Direct cases:** No direct source case; apply actual scene/profile obligations below.
**Case candidates:** UI-T01-01, UI-T02-02, UI-T02-08, UI-T02-10, UI-T03-05, UI-T04-04, UI-T05-01, UI-T06-01, UI-T06-03, UI-T06-09, UI-T07-07, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-07, UI-T12-09.
**Static scene seeds:** W-021-staff-provision
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### WF-076 — `apps/web/src/features/school/StaffWorkspace.tsx`
**Allowed region:** `StaffWorkspace@40`. **Class:** CHANGE/REUSE.
**Placement:** Toolbar search and filters; staff list grouped; replace all smallButton uses including direct staff form caller; profile/detail and editor actions; empty/refresh.
**Preserve:** Staff lifecycle, permissions, queries and existing actions.
**Direct cases:** UI-T02-02, UI-T02-10, UI-T06-04, UI-T08-05, UI-T08-16, UI-T09-04, UI-T10-02, UI-T12-11
**Case candidates:** UI-T01-01, UI-T01-06, UI-T02-02, UI-T02-05, UI-T02-09, UI-T02-10, UI-T03-02, UI-T04-02, UI-T06-04, UI-T06-05, UI-T07-02, UI-T08-05, UI-T08-16, UI-T09-04, UI-T09-08, UI-T10-02, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-07, UI-T12-09, UI-T12-11.
**Static scene seeds:** W-021-staff-directory
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### WF-077 — `apps/web/src/features/school/WorkQueues.tsx`
**Allowed region:** `SchoolUpdates@47; AdminWork@70; WorkQueue@186`. **Class:** CHANGE/REUSE.
**Placement:** SchoolUpdates event rows skeleton instead of waiting text; AdminWork counters use confirmed numeric display; WorkQueue task group with status and actual retry.
**Preserve:** Queue keys, permissions, action links and query dates.
**Direct cases:** UI-T08-06, UI-T09-03, UI-T09-13, UI-T12-13
**Case candidates:** UI-T01-01, UI-T01-02, UI-T01-05, UI-T01-06, UI-T02-09, UI-T02-10, UI-T03-01, UI-T03-02, UI-T03-04, UI-T04-01, UI-T04-02, UI-T08-06, UI-T08-07, UI-T09-03, UI-T09-08, UI-T09-13, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-07, UI-T12-09, UI-T12-13.
**Static scene seeds:** W-016-work-queue, W-017-admin-tasks, W-ROOT-home
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### AK-001 — `apps/android/app/src/main/java/de/madrasty/app/MainActivity.kt`
**Allowed region:** `onCreate@37; onNewIntent@97; acceptIntent@102`. **Class:** CHANGE/REUSE.
**Placement:** Retain edge-to-edge; ensure root owns system bars and IME. If needed adjust only presentation of system bar contrast, not activity routing.
**Preserve:** Existing intent handling, login callbacks, session and deep links.
**Direct cases:** UI-T01-09, UI-T03-03, UI-T03-08
**Case candidates:** UI-T01-09, UI-T03-03, UI-T03-08, UI-T12-07, UI-T12-09.
**Static scene seeds:** Bind actual consuming scenes in B00; no fabricated screen.
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### AK-072 — `apps/android/app/src/main/java/de/madrasty/app/school/EnrollmentScreen.kt`
**Allowed region:** `EnrollmentScreen@42; ClassForm@121; ClassRoster@141; TransferForm@234; RolloverEditor@256`. **Class:** CHANGE/REUSE.
**Placement:** Class and roster grouped rows; full-target disclosure/settings; transfer and rollover task frames with localized validation/confirmation.
**Preserve:** Class/enrollment scope, transfer and rollover behavior.
**Direct cases:** UI-T02-03
**Case candidates:** UI-T01-01, UI-T01-06, UI-T02-03, UI-T02-09, UI-T02-10, UI-T03-02, UI-T03-05, UI-T04-02, UI-T04-04, UI-T04-06, UI-T05-01, UI-T06-01, UI-T06-03, UI-T09-08, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-07, UI-T12-09.
**Static scene seeds:** A-024-class-workspace, A-024-class-roster, A-024-class-editor, A-024-transfer-rollover
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### AK-073 — `apps/android/app/src/main/java/de/madrasty/app/school/FamiliesScreen.kt`
**Allowed region:** `FamiliesScreen@59; RecordPicker@102; FamilyRecord@154; ProfileForm@194; RelationshipEditor@235; ChildrenScreen@321; GuardianChildDirectory@399; ChildActionGroup@406`. **Class:** CHANGE/REUSE.
**Placement:** Family/children list and avatar rows; grouped detail records; separate row actions; editor uses shared field/action groups; scope pickers use native sheets.
**Preserve:** Existing child/family relationships, scope/rights, profile updates and drafts.
**Direct cases:** UI-T01-05, UI-T01-07, UI-T02-04, UI-T02-09, UI-T08-05, UI-T08-15, UI-T09-04, UI-T09-14
**Case candidates:** UI-T01-01, UI-T01-05, UI-T01-06, UI-T01-07, UI-T02-04, UI-T02-09, UI-T02-10, UI-T03-01, UI-T03-02, UI-T03-04, UI-T03-05, UI-T04-01, UI-T04-02, UI-T04-04, UI-T04-06, UI-T05-01, UI-T06-01, UI-T06-03, UI-T08-05, UI-T08-07, UI-T08-15, UI-T09-03, UI-T09-04, UI-T09-08, UI-T09-14, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-07, UI-T12-09.
**Static scene seeds:** A-ROOT-students, A-ROOT-children, A-NEST-child-detail, A-041-family-directory, A-041-family-detail, A-041-family-edit
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### AK-074 — `apps/android/app/src/main/java/de/madrasty/app/school/FamilyGroupScreen.kt`
**Allowed region:** `FamilyGroupScreen@21; NewGroupMember@76`. **Class:** CHANGE/REUSE.
**Placement:** Group detail with guardian/child rows, add member form/task and selected native picker; loading group.
**Preserve:** Existing member association and permissions.
**Direct cases:** No direct source case; apply actual scene/profile obligations below.
**Case candidates:** UI-T01-01, UI-T01-05, UI-T01-06, UI-T01-07, UI-T02-04, UI-T02-09, UI-T02-10, UI-T03-02, UI-T03-05, UI-T04-04, UI-T04-06, UI-T05-01, UI-T06-01, UI-T06-03, UI-T08-05, UI-T08-15, UI-T09-04, UI-T09-14, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-07, UI-T12-09.
**Static scene seeds:** A-041-family-detail, A-041-family-edit
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### AK-075 — `apps/android/app/src/main/java/de/madrasty/app/school/FamilyWizard.kt`
**Allowed region:** `FamilyWizard@40; FamilyChoice@19`. **Class:** CHANGE/REUSE.
**Placement:** Stage label, shared fields and review rows; at line114 make whole checkbox row clickable; existing navigation at 126–128, one action area, no added stages.
**Preserve:** Creation payload, validity, existing relationship choices and review.
**Direct cases:** UI-T02-05, UI-T06-06, UI-T06-10
**Case candidates:** UI-T01-01, UI-T02-05, UI-T02-10, UI-T04-04, UI-T05-01, UI-T06-06, UI-T06-10, UI-T09-12, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-07, UI-T12-09.
**Static scene seeds:** A-041-family-wizard
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### AK-076 — `apps/android/app/src/main/java/de/madrasty/app/school/ImportScreen.kt`
**Allowed region:** `ImportScreen@67; RowDecision@249`. **Class:** CHANGE/REUSE.
**Placement:** File input and mapping stages, dense review rows; line224 whole-row confirm; actual pending progress, existing stage actions sticky-safe.
**Preserve:** File parsing, revision, review/commit, no new persistence.
**Direct cases:** UI-T02-05, UI-T06-06, UI-T06-07, UI-T06-10, UI-T09-02, UI-T09-12, UI-T11-10, UI-T12-04
**Case candidates:** UI-T01-01, UI-T02-05, UI-T02-10, UI-T03-05, UI-T04-04, UI-T05-01, UI-T06-06, UI-T06-07, UI-T06-08, UI-T06-10, UI-T09-02, UI-T09-12, UI-T11-10, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-04, UI-T12-07, UI-T12-09.
**Static scene seeds:** A-039-family-import, A-039-import-review
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### AK-077 — `apps/android/app/src/main/java/de/madrasty/app/school/SchoolHomeScreen.kt`
**Allowed region:** `SchoolHomeScreen@91; AdminHome@136; DashboardPanel@287; DashboardValue@293; AdminTasksScreen@301; TeacherHome@339; GuardianHome@371; HomeSchedule@393; HomeLesson@430; SchoolWorkQueueScreen@446; HomeUpdates@513`. **Class:** CHANGE/REUSE.
**Placement:** Shared hero, metrics, section spacing and grouped rows; confirmed counter only; task/queue screens use browse frame and task row placeholders; collapse only eligible root/clean list.
**Preserve:** Existing role summaries, work targets, selected scope and links.
**Direct cases:** UI-T01-02, UI-T01-05, UI-T03-04, UI-T08-06, UI-T08-07, UI-T09-03, UI-T09-07, UI-T09-13
**Case candidates:** UI-T01-01, UI-T01-02, UI-T01-05, UI-T01-06, UI-T02-09, UI-T02-10, UI-T03-01, UI-T03-02, UI-T03-04, UI-T04-01, UI-T04-02, UI-T08-06, UI-T08-07, UI-T09-03, UI-T09-07, UI-T09-08, UI-T09-13, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-07, UI-T12-09.
**Static scene seeds:** A-ROOT-home, A-042-admin-tasks, A-043-work-queue
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### AK-078 — `apps/android/app/src/main/java/de/madrasty/app/school/StaffAssignmentsScreen.kt`
**Allowed region:** `StaffAssignmentsScreen@56; StaffLifecycleActions@176; DirectStaffAccountForm@245; StaffProfileForm@331; ClassAssignments@374; AssignmentRow@434; DatedAssignmentForm@475; TeachingSummary@514; AssignmentDetails@532`. **Class:** CHANGE/REUSE.
**Placement:** Search/list, grouped identity/assignment detail, 48dp actions, date fields and dense rows; edit modes hide tabs; lifecycle confirmations.
**Preserve:** Staff authorization, access dates, assignments, role rights and requests.
**Direct cases:** UI-T02-02, UI-T06-03
**Case candidates:** UI-T01-01, UI-T01-06, UI-T02-02, UI-T02-09, UI-T02-10, UI-T03-02, UI-T03-05, UI-T04-02, UI-T04-04, UI-T04-06, UI-T05-01, UI-T06-01, UI-T06-03, UI-T09-08, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-07, UI-T12-09.
**Static scene seeds:** A-040-staff-directory, A-040-staff-detail, A-040-staff-provision, A-040-staff-assignment-editor
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

## B09-I03
Identity, public, account, recovery and offline consumers

### WR-001 — `apps/web/src/app/[locale]/account/preferences/page.tsx`
**Allowed region:** `PreferencesPage -> AccountPreferences`. **Class:** CHANGE/REUSE.
**Placement:** Account detail, compact back to existing caller; hide main nav; current preference rows and account actions remain.
**Preserve:** Session guard and return path.
**Direct cases:** No direct source case; apply actual scene/profile obligations below.
**Case candidates:** UI-T01-01, UI-T02-06, UI-T02-10, UI-T03-10, UI-T04-10, UI-T06-11, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-05, UI-T12-07, UI-T12-09.
**Static scene seeds:** W-001-preferences
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### WR-002 — `apps/web/src/app/[locale]/account/profile/page.tsx`
**Allowed region:** `ProfilePage -> ProfileEditor`. **Class:** CHANGE/REUSE.
**Placement:** Account detail; hide tabs; browse facts then existing edit task; header back and current account actions only.
**Preserve:** Profile read and authorization, return context.
**Direct cases:** No direct source case; apply actual scene/profile obligations below.
**Case candidates:** UI-T01-01, UI-T01-07, UI-T02-04, UI-T02-10, UI-T03-05, UI-T03-10, UI-T04-04, UI-T04-05, UI-T04-07, UI-T04-10, UI-T05-01, UI-T05-02, UI-T05-03, UI-T05-04, UI-T05-05, UI-T06-01, UI-T06-02, UI-T06-03, UI-T06-08, UI-T06-09, UI-T07-03, UI-T07-04, UI-T07-07, UI-T09-14, UI-T10-04, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-05, UI-T12-07, UI-T12-09.
**Static scene seeds:** W-002-profile-facts, W-002-profile-edit
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### WR-003 — `apps/web/src/app/[locale]/account/security/[action]/page.tsx`
**Allowed region:** `EmailActionPage -> EmailAction`. **Class:** CHANGE/REUSE.
**Placement:** Public/security task, no tabs; same fields and error/recovery presentation.
**Preserve:** Email token/action validation and routing.
**Direct cases:** No direct source case; apply actual scene/profile obligations below.
**Case candidates:** UI-T01-01, UI-T02-05, UI-T02-10, UI-T03-10, UI-T06-01, UI-T06-03, UI-T06-09, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-05, UI-T12-07, UI-T12-09.
**Static scene seeds:** W-003-email-action
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### WR-004 — `apps/web/src/app/[locale]/account/security/page.tsx`
**Allowed region:** `SecurityPage -> AccountSecurity`. **Class:** CHANGE/REUSE.
**Placement:** Security task, compact back, no main nav; shared public/task surface.
**Preserve:** Session, credential operations and redirect.
**Direct cases:** UI-T03-10
**Case candidates:** UI-T01-01, UI-T02-05, UI-T02-10, UI-T03-10, UI-T06-01, UI-T06-03, UI-T06-09, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-05, UI-T12-07, UI-T12-09.
**Static scene seeds:** W-004-security
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### WR-005 — `apps/web/src/app/[locale]/account/sign-in/page.tsx`
**Allowed region:** `SignIn -> SignInForm; RecoveryLink; OptionalInstallLink`. **Class:** CHANGE/REUSE.
**Placement:** Public screen; brand heading; existing sign-in, recovery and install links, no tabs.
**Preserve:** Authentication and next redirect.
**Direct cases:** No direct source case; apply actual scene/profile obligations below.
**Case candidates:** UI-T01-01, UI-T02-05, UI-T02-10, UI-T03-10, UI-T06-01, UI-T06-03, UI-T06-09, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-05, UI-T12-07, UI-T12-09.
**Static scene seeds:** W-005-sign-in
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### WR-006 — `apps/web/src/app/[locale]/directory/page.tsx`
**Allowed region:** `DirectoryPage -> ContactDirectory`. **Class:** CHANGE/REUSE.
**Placement:** Messages-owned browse list/detail shows tabs; first-contact composer hides tabs; search in content; header back for detail.
**Preserve:** Session and authorized contact destination.
**Direct cases:** No direct source case; apply actual scene/profile obligations below.
**Case candidates:** UI-T01-01, UI-T01-06, UI-T01-07, UI-T02-09, UI-T02-10, UI-T03-02, UI-T03-05, UI-T03-07, UI-T04-02, UI-T04-05, UI-T04-06, UI-T06-04, UI-T08-01, UI-T08-05, UI-T08-16, UI-T09-08, UI-T09-13, UI-T09-14, UI-T11-06, UI-T11-07, UI-T11-08, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-07, UI-T12-09, UI-T12-12.
**Static scene seeds:** W-006-directory-list, W-006-contact-detail, W-006-first-contact
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### WR-007 — `apps/web/src/app/[locale]/install/page.tsx`
**Allowed region:** `InstallSchoolApp`. **Class:** CHANGE/REUSE.
**Placement:** Public install help, actual platform instructions, existing links and back; no imitation OS prompt.
**Preserve:** Install eligibility, existing instructions and destination.
**Direct cases:** No direct source case; apply actual scene/profile obligations below.
**Case candidates:** UI-T01-01, UI-T02-10, UI-T03-10, UI-T06-01, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-05, UI-T12-07, UI-T12-09.
**Static scene seeds:** W-007-install-help
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### WR-008 — `apps/web/src/app/[locale]/invite/page.tsx`
**Allowed region:** `Invite -> InvitationLanding`. **Class:** CHANGE/REUSE.
**Placement:** Public invitation/activation form; no tabs; existing recovery action.
**Preserve:** Token, invitation and activation lifecycle.
**Direct cases:** No direct source case; apply actual scene/profile obligations below.
**Case candidates:** UI-T01-01, UI-T02-10, UI-T03-10, UI-T06-01, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-05, UI-T12-07, UI-T12-09.
**Static scene seeds:** W-008-invitation-landing
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### WF-050 — `apps/web/src/features/identity/AccountPreferences.tsx`
**Allowed region:** `AccountPreferences@32`. **Class:** CHANGE/REUSE.
**Placement:** Grouped language/theme/notification/security/role entry rows, same component irrespective of role; active preference edit uses sheet if already present.
**Preserve:** Existing preferences, capability and role switch semantics.
**Direct cases:** UI-T02-06, UI-T06-11
**Case candidates:** UI-T01-01, UI-T02-06, UI-T02-10, UI-T03-10, UI-T04-10, UI-T06-11, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-05, UI-T12-07, UI-T12-09.
**Static scene seeds:** W-001-preferences
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### WF-051 — `apps/web/src/features/identity/ContactDirectory.tsx`
**Allowed region:** `ContactDirectory@45; DirectoryCard@213`. **Class:** CHANGE/REUSE.
**Placement:** Search/list grouped avatars, selection/details; first-contact compose frame uses no tabs; stable result loading and query.
**Preserve:** Directory filters, contact rights, first-contact send behavior.
**Direct cases:** UI-T01-07, UI-T03-07, UI-T06-04, UI-T08-01, UI-T08-05, UI-T08-16, UI-T09-08, UI-T11-07, UI-T12-12
**Case candidates:** UI-T01-01, UI-T01-06, UI-T01-07, UI-T02-09, UI-T02-10, UI-T03-02, UI-T03-07, UI-T04-02, UI-T04-06, UI-T06-04, UI-T08-01, UI-T08-05, UI-T08-16, UI-T09-08, UI-T11-07, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-07, UI-T12-09, UI-T12-12.
**Static scene seeds:** W-006-directory-list, W-006-contact-detail
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### WF-052 — `apps/web/src/features/identity/GuardianInviteManager.tsx`
**Allowed region:** `GuardianInviteManager@18`. **Class:** CHANGE/REUSE.
**Placement:** Invitation status rows and existing actions, full-size controls, pending feedback.
**Preserve:** Invitation eligibility, issue/revoke behavior.
**Direct cases:** No direct source case; apply actual scene/profile obligations below.
**Case candidates:** UI-T01-01, UI-T01-06, UI-T02-09, UI-T02-10, UI-T03-02, UI-T04-02, UI-T09-08, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-05, UI-T12-07, UI-T12-09.
**Static scene seeds:** W-NEST-invite-workspace
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### WF-053 — `apps/web/src/features/identity/Invitations.tsx`
**Allowed region:** `InvitationLanding@49; InviteWorkspace@117; InviteGuardianButton@215`. **Class:** CHANGE/REUSE.
**Placement:** Landing uses public form, workspace uses grouped invitation rows, existing guardian invite action stable busy/error.
**Preserve:** Token, invitation scope, activation and redirect.
**Direct cases:** UI-T12-05
**Case candidates:** UI-T01-01, UI-T01-05, UI-T01-06, UI-T01-07, UI-T02-04, UI-T02-09, UI-T02-10, UI-T03-01, UI-T03-02, UI-T03-04, UI-T03-10, UI-T04-01, UI-T04-02, UI-T04-07, UI-T06-01, UI-T06-04, UI-T08-05, UI-T08-07, UI-T08-15, UI-T08-16, UI-T09-03, UI-T09-04, UI-T09-08, UI-T09-14, UI-T11-10, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-05, UI-T12-07, UI-T12-09.
**Static scene seeds:** W-008-invitation-landing, W-ROOT-students, W-NEST-invite-workspace
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### WF-054 — `apps/web/src/features/identity/OptionalInstallLink.tsx`
**Allowed region:** `OptionalInstallLink@7`. **Class:** CHANGE/REUSE.
**Placement:** Secondary install action with platform-appropriate localized copy, no fake native prompt.
**Preserve:** Existing install eligibility and link.
**Direct cases:** No direct source case; apply actual scene/profile obligations below.
**Case candidates:** UI-T01-01, UI-T02-05, UI-T02-10, UI-T03-10, UI-T06-01, UI-T06-03, UI-T06-09, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-05, UI-T12-07, UI-T12-09.
**Static scene seeds:** W-005-sign-in, W-007-install-help
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### WF-055 — `apps/web/src/features/identity/PasswordField.tsx`
**Allowed region:** `PasswordField@5`. **Class:** CHANGE/REUSE.
**Placement:** Shared secure field with 44 visual toggle hit target, localized show/hide label, input remains focused; no character truncation.
**Preserve:** Password value/autocomplete and visibility logic.
**Direct cases:** UI-T06-01, UI-T06-02, UI-T08-15, UI-T08-16, UI-T11-07
**Case candidates:** UI-T06-01, UI-T06-02, UI-T08-15, UI-T08-16, UI-T11-07, UI-T12-07, UI-T12-09.
**Static scene seeds:** Bind actual consuming scenes in B00; no fabricated screen.
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### WF-056 — `apps/web/src/features/identity/ProfileEditor.tsx`
**Allowed region:** `ProfileEditor@21`. **Class:** CHANGE/REUSE.
**Placement:** Avatar/record detail groups, existing edits use task action area; replace internal browser confirm with shared confirmation while retaining beforeunload; preserve input on validation.
**Preserve:** Profile reads/saves, child scope, dirty/busy guards, privacy.
**Direct cases:** UI-T01-07, UI-T02-04, UI-T03-05, UI-T03-10, UI-T04-04, UI-T04-05, UI-T04-07, UI-T05-01, UI-T05-02, UI-T05-03, UI-T05-04, UI-T05-05, UI-T06-01, UI-T06-02, UI-T06-03, UI-T06-08, UI-T06-09, UI-T07-03, UI-T07-04, UI-T07-07, UI-T09-14, UI-T10-04, UI-T12-01
**Case candidates:** UI-T01-01, UI-T01-07, UI-T02-04, UI-T02-10, UI-T03-05, UI-T03-10, UI-T04-04, UI-T04-05, UI-T04-07, UI-T04-10, UI-T05-01, UI-T05-02, UI-T05-03, UI-T05-04, UI-T05-05, UI-T06-01, UI-T06-02, UI-T06-03, UI-T06-08, UI-T06-09, UI-T07-03, UI-T07-04, UI-T07-07, UI-T09-14, UI-T10-04, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-05, UI-T12-07, UI-T12-09.
**Static scene seeds:** W-002-profile-facts, W-002-profile-edit
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### WF-057 — `apps/web/src/features/identity/SecurityForms.tsx`
**Allowed region:** `RecoveryLink@42; EmailAction@46; AccountSecurity@118`. **Class:** CHANGE/REUSE.
**Placement:** Public/security task header, shared password/email fields and grouped security actions; preserve recovery, confirmation and error wording.
**Preserve:** Credential validation, auth flow, email token and next redirect.
**Direct cases:** UI-T02-05, UI-T03-10, UI-T06-01, UI-T06-03, UI-T06-09
**Case candidates:** UI-T01-01, UI-T02-05, UI-T02-10, UI-T03-10, UI-T06-01, UI-T06-03, UI-T06-09, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-05, UI-T12-07, UI-T12-09.
**Static scene seeds:** W-003-email-action, W-004-security, W-005-sign-in
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### WF-058 — `apps/web/src/features/identity/SessionControls.tsx`
**Allowed region:** `SignInForm@52; SessionControls@118`. **Class:** CHANGE/REUSE.
**Placement:** Login form labels, focus, busy state; authenticated session rows and sign-out confirmation using existing actions; no extra storage.
**Preserve:** Auth/session actions, account scope, sign-in redirect and error handling.
**Direct cases:** UI-T02-05, UI-T06-01, UI-T06-03, UI-T06-09, UI-T12-05
**Case candidates:** UI-T01-01, UI-T02-05, UI-T02-10, UI-T03-10, UI-T06-01, UI-T06-03, UI-T06-09, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-05, UI-T12-07, UI-T12-09.
**Static scene seeds:** W-004-security, W-005-sign-in
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### AK-054 — `apps/android/app/src/main/java/de/madrasty/app/identity/AccountScreen.kt`
**Allowed region:** `AccountScreen@82; SignOutRows@136; AppDeviceNotificationPreferences@160; PreferencesEditor@170; PreferenceMenu@219`. **Class:** CHANGE/REUSE.
**Placement:** Grouped account preference actions and native selection menus; sign-out rows and actual notification settings, account overflow entries.
**Preserve:** Existing user preference/auth and sign-out behavior.
**Direct cases:** UI-T02-06, UI-T03-01, UI-T06-11, UI-T07-08
**Case candidates:** UI-T01-01, UI-T01-10, UI-T02-06, UI-T02-10, UI-T03-01, UI-T03-10, UI-T04-10, UI-T06-11, UI-T07-03, UI-T07-06, UI-T07-07, UI-T07-08, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-05, UI-T12-07, UI-T12-09, UI-T12-11.
**Static scene seeds:** A-NEST-account-menu, A-002-account-preferences
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### AK-056 — `apps/android/app/src/main/java/de/madrasty/app/identity/DirectoryScreen.kt`
**Allowed region:** `DirectoryScreen@74; DirectoryResults@111; ContactAvatar@249; DirectoryDetail@263`. **Class:** CHANGE/REUSE.
**Placement:** Search/grouped contact results, stable avatar; detail and first-contact compose frame (no tabs during compose); actual loading.
**Preserve:** Search/contacts scope and first-contact send permissions.
**Direct cases:** UI-T01-07, UI-T03-07, UI-T06-04, UI-T08-05, UI-T09-08
**Case candidates:** UI-T01-01, UI-T01-06, UI-T01-07, UI-T02-09, UI-T02-10, UI-T03-02, UI-T03-07, UI-T04-02, UI-T04-06, UI-T06-04, UI-T08-05, UI-T09-08, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-07, UI-T12-09.
**Static scene seeds:** A-006-directory-list, A-006-contact-detail
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### AK-057 — `apps/android/app/src/main/java/de/madrasty/app/identity/ExistingAdminAccount.kt`
**Allowed region:** `ExistingAdminAccount@38`. **Class:** CHANGE/REUSE.
**Placement:** Shared credential and identity fields, native primary action and errors.
**Preserve:** Existing account binding/validation.
**Direct cases:** No direct source case; apply actual scene/profile obligations below.
**Case candidates:** UI-T01-01, UI-T02-02, UI-T02-10, UI-T03-05, UI-T04-04, UI-T05-01, UI-T06-01, UI-T06-03, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-07, UI-T12-09.
**Static scene seeds:** A-040-staff-provision
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### AK-059 — `apps/android/app/src/main/java/de/madrasty/app/identity/InvitationScreens.kt`
**Allowed region:** `InvitationLanding@56; PasswordInput@101; GuardianInvitationsScreen@112; BatchInvitations@179`. **Class:** CHANGE/REUSE.
**Placement:** Public landing and credential fields; authenticated invite/batch browse groups and actions; no new stages.
**Preserve:** Token scope, activation/invitation lifecycle and permissions.
**Direct cases:** UI-T12-05
**Case candidates:** UI-T01-01, UI-T01-06, UI-T02-09, UI-T02-10, UI-T03-02, UI-T03-10, UI-T04-02, UI-T04-06, UI-T06-01, UI-T09-08, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-05, UI-T12-07, UI-T12-09.
**Static scene seeds:** A-NEST-invitation-landing, A-038-invitation-list, A-038-invitation-detail
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### AK-060 — `apps/android/app/src/main/java/de/madrasty/app/identity/PasswordField.kt`
**Allowed region:** `PasswordField@29`. **Class:** CHANGE/REUSE.
**Placement:** Native secure field, 48dp reveal target and localized description; preserve focus and autocomplete.
**Preserve:** Existing password value and visibility.
**Direct cases:** UI-T06-01, UI-T06-02
**Case candidates:** UI-T06-01, UI-T06-02, UI-T12-07, UI-T12-09.
**Static scene seeds:** Bind actual consuming scenes in B00; no fabricated screen.
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### AK-062 — `apps/android/app/src/main/java/de/madrasty/app/identity/ProfileScreen.kt`
**Allowed region:** `ProfileGreeting@55; ProfileScreen@85; ProfileValue@213; ProfileDate@224; ProfileEditLayout@241; PersonalProfileForm@255; ChildProfileForm@275`. **Class:** CHANGE/REUSE.
**Placement:** Profile identity and facts, shared date fields and task editor with dirty guard; no duplicated headings; avatar transition gated or direct.
**Preserve:** Profile data, authorized child, edit callbacks and privacy.
**Direct cases:** UI-T01-07, UI-T02-04, UI-T03-05, UI-T03-10, UI-T05-01, UI-T06-01, UI-T06-03, UI-T07-03, UI-T07-04, UI-T07-07, UI-T08-05, UI-T09-14
**Case candidates:** UI-T01-01, UI-T01-07, UI-T02-04, UI-T02-10, UI-T03-05, UI-T03-10, UI-T04-04, UI-T04-10, UI-T05-01, UI-T06-01, UI-T06-03, UI-T07-03, UI-T07-04, UI-T07-07, UI-T08-05, UI-T09-14, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-05, UI-T12-07, UI-T12-09.
**Static scene seeds:** A-003-profile-facts, A-003-profile-edit
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### AK-064 — `apps/android/app/src/main/java/de/madrasty/app/identity/SchoolWorkspace.kt`
**Allowed region:** `SchoolWorkspace@329; SchoolWorkspaceContent@342; SchoolTabs@589; FamilyWorkspace@675; SchoolManagement@686; SettingsGroup@730; OpenPage@755; SchoolNavigation@187; workspaceTabOwner; WorkspacePage dispatch@466–581`. **Class:** CHANGE/REUSE.
**Placement:** At WorkspacePage render dispatch choose shared screen kind, header actions and bottom visibility by mode; replace guardian-only detail shell with shared policy. Preserve custom stack, guard clean tab/reselect/back; gated PredictiveBackHandler only clean exits; never mount unauthorized old page.
**Preserve:** Existing route/capability dispatch (around 297–323), deep links, existing draft and account scope, resource recovery.
**Direct cases:** UI-T01-12, UI-T03-01, UI-T03-02, UI-T03-03, UI-T03-09, UI-T03-10, UI-T04-01, UI-T04-02, UI-T04-03, UI-T04-04, UI-T04-05, UI-T04-06, UI-T04-07, UI-T04-08, UI-T04-09, UI-T04-10, UI-T05-06, UI-T06-08, UI-T07-04, UI-T08-03, UI-T08-05, UI-T08-09, UI-T08-10, UI-T08-11, UI-T08-12, UI-T08-13, UI-T08-14, UI-T08-17, UI-T09-07, UI-T09-11, UI-T11-02, UI-T11-04, UI-T11-06, UI-T11-10, UI-T12-02, UI-T12-07, UI-T12-08, UI-T12-10, UI-T12-12, UI-T12-14
**Case candidates:** UI-T01-01, UI-T01-12, UI-T02-10, UI-T03-01, UI-T03-02, UI-T03-03, UI-T03-04, UI-T03-09, UI-T03-10, UI-T04-01, UI-T04-02, UI-T04-03, UI-T04-04, UI-T04-05, UI-T04-06, UI-T04-07, UI-T04-08, UI-T04-09, UI-T04-10, UI-T05-06, UI-T06-08, UI-T07-04, UI-T08-03, UI-T08-05, UI-T08-07, UI-T08-09, UI-T08-10, UI-T08-11, UI-T08-12, UI-T08-13, UI-T08-14, UI-T08-17, UI-T09-03, UI-T09-07, UI-T09-09, UI-T09-10, UI-T09-11, UI-T11-02, UI-T11-04, UI-T11-06, UI-T11-10, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-05, UI-T12-07, UI-T12-08, UI-T12-09, UI-T12-10, UI-T12-12, UI-T12-14.
**Static scene seeds:** A-ROOT-more, A-021-resource-unavailable
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### AK-065 — `apps/android/app/src/main/java/de/madrasty/app/identity/SecurityScreen.kt`
**Allowed region:** `RecoveryLink@40; SecurityScreen@50`. **Class:** CHANGE/REUSE.
**Placement:** Security task frame, existing recovery/change forms and native feedback; no main tabs.
**Preserve:** Existing email/credential and recovery flows.
**Direct cases:** UI-T03-10, UI-T06-09
**Case candidates:** UI-T01-01, UI-T02-10, UI-T03-10, UI-T06-09, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-05, UI-T12-07, UI-T12-09.
**Static scene seeds:** A-004-security, A-005-credential
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### AK-067 — `apps/android/app/src/main/java/de/madrasty/app/identity/SignInScreen.kt`
**Allowed region:** `IdentityViewModel@65; IdentityScreen@350; SignInScreen@390`. **Class:** CHANGE/REUSE.
**Placement:** Only IdentityScreen and SignInScreen presentation: public brand header, shared input/action, error, keyboard and loading; do not touch IdentityViewModel business logic.
**Preserve:** Authentication, session, sign-in callbacks and network behavior.
**Direct cases:** UI-T06-01, UI-T12-05
**Case candidates:** UI-T01-01, UI-T02-10, UI-T03-10, UI-T06-01, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-05, UI-T12-07, UI-T12-09.
**Static scene seeds:** A-NEST-sign-in
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### AK-069 — `apps/android/app/src/main/java/de/madrasty/app/navigation/ReleaseVersionGate.kt`
**Allowed region:** `ReleaseVersionGate@30`. **Class:** CHANGE/REUSE.
**Placement:** Upgrade/recovery surface with actual required state and existing primary action; no new gating logic.
**Preserve:** Version gate conditions and upgrade destination.
**Direct cases:** UI-T09-09, UI-T09-10, UI-T09-11, UI-T11-09, UI-T12-05
**Case candidates:** UI-T01-01, UI-T02-10, UI-T09-09, UI-T09-10, UI-T09-11, UI-T11-09, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-05, UI-T12-07, UI-T12-09.
**Static scene seeds:** A-NEST-upgrade-gate
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### OF-001 — `apps/web/public/offline/attendance.css`
**Allowed region:** `offline selectors and theme`. **Class:** CHANGE/REUSE.
**Placement:** Map to same semantic token values using offline-safe static CSS; no network font/assets requirement; control hit areas and RTL, stable layout.
**Preserve:** Offline availability, service-worker cached asset contract.
**Direct cases:** No direct source case; apply actual scene/profile obligations below.
**Case candidates:** UI-T12-07, UI-T12-09.
**Static scene seeds:** Bind actual consuming scenes in B00; no fabricated screen.
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### OF-002 — `apps/web/public/offline/attendance.html`
**Allowed region:** `attendance offline document/entry`. **Class:** CHANGE/REUSE.
**Placement:** Shared recovery visual language, header and stable action group; actual data container remains; no imitation app chrome.
**Preserve:** Existing script IDs, offline recovery and cached data loading.
**Direct cases:** UI-T09-10
**Case candidates:** UI-T01-01, UI-T02-10, UI-T09-09, UI-T09-10, UI-T09-11, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-05, UI-T12-07, UI-T12-09.
**Static scene seeds:** W-NEST-offline-attendance
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### OF-003 — `apps/web/public/offline/attendance.mjs`
**Allowed region:** `button@31; render; retry and lock controls`. **Class:** CHANGE/REUSE.
**Placement:** Apply shared offline row/action classes to existing DOM; keep pressed controls stable during visibility change; localized actual offline/unsent indicators.
**Preserve:** Offline storage/auth/cache logic, lock, retry, selected record and reconnect.
**Direct cases:** No direct source case; apply actual scene/profile obligations below.
**Case candidates:** UI-T01-01, UI-T02-10, UI-T09-09, UI-T09-10, UI-T09-11, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-05, UI-T12-07, UI-T12-09.
**Static scene seeds:** W-NEST-offline-attendance
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### OF-004 — `apps/web/public/offline/connection.html`
**Allowed region:** `offline connection document`. **Class:** CHANGE/REUSE.
**Placement:** Stable localized recovery surface and existing retry/back actions, no additional data fetch.
**Preserve:** Existing IDs and recovery scripts.
**Direct cases:** UI-T09-10, UI-T12-05
**Case candidates:** UI-T01-01, UI-T02-10, UI-T09-09, UI-T09-10, UI-T09-11, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-05, UI-T12-07, UI-T12-09.
**Static scene seeds:** W-NEST-offline-connection
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### OF-005 — `apps/web/public/offline/connection.mjs`
**Allowed region:** `localized connection render; retry/back`. **Class:** CHANGE/REUSE.
**Placement:** Present existing localized title/detail and full hit targets; don't replace recovery logic.
**Preserve:** Locale and offline return/reconnect behavior.
**Direct cases:** No direct source case; apply actual scene/profile obligations below.
**Case candidates:** UI-T01-01, UI-T02-10, UI-T09-09, UI-T09-10, UI-T09-11, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-05, UI-T12-07, UI-T12-09.
**Static scene seeds:** W-NEST-offline-connection
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

## B09-I06
Paired Arabic/German presentation copy verification

### AX-029 — `apps/web/src/i18n/ar.json`
**Allowed region:** `existing Arabic keys`. **Class:** CHANGE/REUSE.
**Placement:** Add or adjust only exact approved shared UI labels/feedback; preserve meaning, no English label leaks.
**Preserve:** Existing translation keys and domain meanings.
**Direct cases:** UI-T07-01, UI-T12-05
**Case candidates:** UI-T07-01, UI-T12-05.
**Static scene seeds:** Bind actual consuming scenes in B00; no fabricated screen.
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### AX-030 — `apps/web/src/i18n/de.json`
**Allowed region:** `existing German keys`. **Class:** CHANGE/REUSE.
**Placement:** Mirror Arabic key changes, localized labels/errors and no duplicate copy.
**Preserve:** Existing German translation meanings.
**Direct cases:** UI-T07-01, UI-T12-05
**Case candidates:** UI-T07-01, UI-T12-05.
**Static scene seeds:** Bind actual consuming scenes in B00; no fabricated screen.
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### LX-001 — `apps/android/app/src/main/res/values-de/account.xml`
**Allowed region:** `existing string resources for account`. **Class:** CONDITIONAL COPY ONLY.
**Placement:** Only add or revise approved shared UI label/error/accessible description used by the matching screen; keep paired Arabic/default and German key parity. No wholesale rewrite.
**Preserve:** Existing resource names, domain semantics, formatting placeholders and translations.
**Direct cases:** No direct source case; apply actual scene/profile obligations below.
**Case candidates:** UI-T12-05, UI-T12-07, UI-T12-09.
**Static scene seeds:** Bind actual consuming scenes in B00; no fabricated screen.
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### LX-002 — `apps/android/app/src/main/res/values-de/account_security.xml`
**Allowed region:** `existing string resources for account_security`. **Class:** CONDITIONAL COPY ONLY.
**Placement:** Only add or revise approved shared UI label/error/accessible description used by the matching screen; keep paired Arabic/default and German key parity. No wholesale rewrite.
**Preserve:** Existing resource names, domain semantics, formatting placeholders and translations.
**Direct cases:** No direct source case; apply actual scene/profile obligations below.
**Case candidates:** UI-T12-05, UI-T12-07, UI-T12-09.
**Static scene seeds:** Bind actual consuming scenes in B00; no fabricated screen.
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### LX-003 — `apps/android/app/src/main/res/values-de/admin_monitor.xml`
**Allowed region:** `existing string resources for admin_monitor`. **Class:** CONDITIONAL COPY ONLY.
**Placement:** Only add or revise approved shared UI label/error/accessible description used by the matching screen; keep paired Arabic/default and German key parity. No wholesale rewrite.
**Preserve:** Existing resource names, domain semantics, formatting placeholders and translations.
**Direct cases:** No direct source case; apply actual scene/profile obligations below.
**Case candidates:** UI-T12-05, UI-T12-07, UI-T12-09.
**Static scene seeds:** Bind actual consuming scenes in B00; no fabricated screen.
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### LX-004 — `apps/android/app/src/main/res/values-de/admin_start.xml`
**Allowed region:** `existing string resources for admin_start`. **Class:** CONDITIONAL COPY ONLY.
**Placement:** Only add or revise approved shared UI label/error/accessible description used by the matching screen; keep paired Arabic/default and German key parity. No wholesale rewrite.
**Preserve:** Existing resource names, domain semantics, formatting placeholders and translations.
**Direct cases:** No direct source case; apply actual scene/profile obligations below.
**Case candidates:** UI-T12-05, UI-T12-07, UI-T12-09.
**Static scene seeds:** Bind actual consuming scenes in B00; no fabricated screen.
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### LX-005 — `apps/android/app/src/main/res/values-de/attendance.xml`
**Allowed region:** `existing string resources for attendance`. **Class:** CONDITIONAL COPY ONLY.
**Placement:** Only add or revise approved shared UI label/error/accessible description used by the matching screen; keep paired Arabic/default and German key parity. No wholesale rewrite.
**Preserve:** Existing resource names, domain semantics, formatting placeholders and translations.
**Direct cases:** No direct source case; apply actual scene/profile obligations below.
**Case candidates:** UI-T12-05, UI-T12-07, UI-T12-09.
**Static scene seeds:** Bind actual consuming scenes in B00; no fabricated screen.
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### LX-006 — `apps/android/app/src/main/res/values-de/comms-compose.xml`
**Allowed region:** `existing string resources for comms-compose`. **Class:** CONDITIONAL COPY ONLY.
**Placement:** Only add or revise approved shared UI label/error/accessible description used by the matching screen; keep paired Arabic/default and German key parity. No wholesale rewrite.
**Preserve:** Existing resource names, domain semantics, formatting placeholders and translations.
**Direct cases:** No direct source case; apply actual scene/profile obligations below.
**Case candidates:** UI-T12-05, UI-T12-07, UI-T12-09.
**Static scene seeds:** Bind actual consuming scenes in B00; no fabricated screen.
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### LX-007 — `apps/android/app/src/main/res/values-de/enrollment.xml`
**Allowed region:** `existing string resources for enrollment`. **Class:** CONDITIONAL COPY ONLY.
**Placement:** Only add or revise approved shared UI label/error/accessible description used by the matching screen; keep paired Arabic/default and German key parity. No wholesale rewrite.
**Preserve:** Existing resource names, domain semantics, formatting placeholders and translations.
**Direct cases:** No direct source case; apply actual scene/profile obligations below.
**Case candidates:** UI-T12-05, UI-T12-07, UI-T12-09.
**Static scene seeds:** Bind actual consuming scenes in B00; no fabricated screen.
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### LX-008 — `apps/android/app/src/main/res/values-de/excuses.xml`
**Allowed region:** `existing string resources for excuses`. **Class:** CONDITIONAL COPY ONLY.
**Placement:** Only add or revise approved shared UI label/error/accessible description used by the matching screen; keep paired Arabic/default and German key parity. No wholesale rewrite.
**Preserve:** Existing resource names, domain semantics, formatting placeholders and translations.
**Direct cases:** No direct source case; apply actual scene/profile obligations below.
**Case candidates:** UI-T12-05, UI-T12-07, UI-T12-09.
**Static scene seeds:** Bind actual consuming scenes in B00; no fabricated screen.
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### LX-009 — `apps/android/app/src/main/res/values-de/families.xml`
**Allowed region:** `existing string resources for families`. **Class:** CONDITIONAL COPY ONLY.
**Placement:** Only add or revise approved shared UI label/error/accessible description used by the matching screen; keep paired Arabic/default and German key parity. No wholesale rewrite.
**Preserve:** Existing resource names, domain semantics, formatting placeholders and translations.
**Direct cases:** No direct source case; apply actual scene/profile obligations below.
**Case candidates:** UI-T12-05, UI-T12-07, UI-T12-09.
**Static scene seeds:** Bind actual consuming scenes in B00; no fabricated screen.
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### LX-010 — `apps/android/app/src/main/res/values-de/family_import.xml`
**Allowed region:** `existing string resources for family_import`. **Class:** CONDITIONAL COPY ONLY.
**Placement:** Only add or revise approved shared UI label/error/accessible description used by the matching screen; keep paired Arabic/default and German key parity. No wholesale rewrite.
**Preserve:** Existing resource names, domain semantics, formatting placeholders and translations.
**Direct cases:** No direct source case; apply actual scene/profile obligations below.
**Case candidates:** UI-T12-05, UI-T12-07, UI-T12-09.
**Static scene seeds:** Bind actual consuming scenes in B00; no fabricated screen.
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### LX-011 — `apps/android/app/src/main/res/values-de/family_management.xml`
**Allowed region:** `existing string resources for family_management`. **Class:** CONDITIONAL COPY ONLY.
**Placement:** Only add or revise approved shared UI label/error/accessible description used by the matching screen; keep paired Arabic/default and German key parity. No wholesale rewrite.
**Preserve:** Existing resource names, domain semantics, formatting placeholders and translations.
**Direct cases:** No direct source case; apply actual scene/profile obligations below.
**Case candidates:** UI-T12-05, UI-T12-07, UI-T12-09.
**Static scene seeds:** Bind actual consuming scenes in B00; no fabricated screen.
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### LX-012 — `apps/android/app/src/main/res/values-de/identity.xml`
**Allowed region:** `existing string resources for identity`. **Class:** CONDITIONAL COPY ONLY.
**Placement:** Only add or revise approved shared UI label/error/accessible description used by the matching screen; keep paired Arabic/default and German key parity. No wholesale rewrite.
**Preserve:** Existing resource names, domain semantics, formatting placeholders and translations.
**Direct cases:** No direct source case; apply actual scene/profile obligations below.
**Case candidates:** UI-T12-05, UI-T12-07, UI-T12-09.
**Static scene seeds:** Bind actual consuming scenes in B00; no fabricated screen.
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### LX-013 — `apps/android/app/src/main/res/values-de/invitations.xml`
**Allowed region:** `existing string resources for invitations`. **Class:** CONDITIONAL COPY ONLY.
**Placement:** Only add or revise approved shared UI label/error/accessible description used by the matching screen; keep paired Arabic/default and German key parity. No wholesale rewrite.
**Preserve:** Existing resource names, domain semantics, formatting placeholders and translations.
**Direct cases:** No direct source case; apply actual scene/profile obligations below.
**Case candidates:** UI-T12-05, UI-T12-07, UI-T12-09.
**Static scene seeds:** Bind actual consuming scenes in B00; no fabricated screen.
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### LX-014 — `apps/android/app/src/main/res/values-de/offline_attendance.xml`
**Allowed region:** `existing string resources for offline_attendance`. **Class:** CONDITIONAL COPY ONLY.
**Placement:** Only add or revise approved shared UI label/error/accessible description used by the matching screen; keep paired Arabic/default and German key parity. No wholesale rewrite.
**Preserve:** Existing resource names, domain semantics, formatting placeholders and translations.
**Direct cases:** No direct source case; apply actual scene/profile obligations below.
**Case candidates:** UI-T12-05, UI-T12-07, UI-T12-09.
**Static scene seeds:** Bind actual consuming scenes in B00; no fabricated screen.
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### LX-015 — `apps/android/app/src/main/res/values-de/parent_invoice.xml`
**Allowed region:** `existing string resources for parent_invoice`. **Class:** CONDITIONAL COPY ONLY.
**Placement:** Only add or revise approved shared UI label/error/accessible description used by the matching screen; keep paired Arabic/default and German key parity. No wholesale rewrite.
**Preserve:** Existing resource names, domain semantics, formatting placeholders and translations.
**Direct cases:** No direct source case; apply actual scene/profile obligations below.
**Case candidates:** UI-T12-05, UI-T12-07, UI-T12-09.
**Static scene seeds:** Bind actual consuming scenes in B00; no fabricated screen.
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### LX-016 — `apps/android/app/src/main/res/values-de/profile.xml`
**Allowed region:** `existing string resources for profile`. **Class:** CONDITIONAL COPY ONLY.
**Placement:** Only add or revise approved shared UI label/error/accessible description used by the matching screen; keep paired Arabic/default and German key parity. No wholesale rewrite.
**Preserve:** Existing resource names, domain semantics, formatting placeholders and translations.
**Direct cases:** No direct source case; apply actual scene/profile obligations below.
**Case candidates:** UI-T12-05, UI-T12-07, UI-T12-09.
**Static scene seeds:** Bind actual consuming scenes in B00; no fabricated screen.
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### LX-017 — `apps/android/app/src/main/res/values-de/school_calendar.xml`
**Allowed region:** `existing string resources for school_calendar`. **Class:** CONDITIONAL COPY ONLY.
**Placement:** Only add or revise approved shared UI label/error/accessible description used by the matching screen; keep paired Arabic/default and German key parity. No wholesale rewrite.
**Preserve:** Existing resource names, domain semantics, formatting placeholders and translations.
**Direct cases:** No direct source case; apply actual scene/profile obligations below.
**Case candidates:** UI-T12-05, UI-T12-07, UI-T12-09.
**Static scene seeds:** Bind actual consuming scenes in B00; no fabricated screen.
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### LX-018 — `apps/android/app/src/main/res/values-de/school_setup.xml`
**Allowed region:** `existing string resources for school_setup`. **Class:** CONDITIONAL COPY ONLY.
**Placement:** Only add or revise approved shared UI label/error/accessible description used by the matching screen; keep paired Arabic/default and German key parity. No wholesale rewrite.
**Preserve:** Existing resource names, domain semantics, formatting placeholders and translations.
**Direct cases:** No direct source case; apply actual scene/profile obligations below.
**Case candidates:** UI-T12-05, UI-T12-07, UI-T12-09.
**Static scene seeds:** Bind actual consuming scenes in B00; no fabricated screen.
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### LX-019 — `apps/android/app/src/main/res/values-de/security.xml`
**Allowed region:** `existing string resources for security`. **Class:** CONDITIONAL COPY ONLY.
**Placement:** Only add or revise approved shared UI label/error/accessible description used by the matching screen; keep paired Arabic/default and German key parity. No wholesale rewrite.
**Preserve:** Existing resource names, domain semantics, formatting placeholders and translations.
**Direct cases:** No direct source case; apply actual scene/profile obligations below.
**Case candidates:** UI-T12-05, UI-T12-07, UI-T12-09.
**Static scene seeds:** Bind actual consuming scenes in B00; no fabricated screen.
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### LX-020 — `apps/android/app/src/main/res/values-de/settings_groups.xml`
**Allowed region:** `existing string resources for settings_groups`. **Class:** CONDITIONAL COPY ONLY.
**Placement:** Only add or revise approved shared UI label/error/accessible description used by the matching screen; keep paired Arabic/default and German key parity. No wholesale rewrite.
**Preserve:** Existing resource names, domain semantics, formatting placeholders and translations.
**Direct cases:** No direct source case; apply actual scene/profile obligations below.
**Case candidates:** UI-T12-05, UI-T12-07, UI-T12-09.
**Static scene seeds:** Bind actual consuming scenes in B00; no fabricated screen.
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### LX-021 — `apps/android/app/src/main/res/values-de/staff_access.xml`
**Allowed region:** `existing string resources for staff_access`. **Class:** CONDITIONAL COPY ONLY.
**Placement:** Only add or revise approved shared UI label/error/accessible description used by the matching screen; keep paired Arabic/default and German key parity. No wholesale rewrite.
**Preserve:** Existing resource names, domain semantics, formatting placeholders and translations.
**Direct cases:** No direct source case; apply actual scene/profile obligations below.
**Case candidates:** UI-T12-05, UI-T12-07, UI-T12-09.
**Static scene seeds:** Bind actual consuming scenes in B00; no fabricated screen.
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### LX-022 — `apps/android/app/src/main/res/values-de/strings.xml`
**Allowed region:** `existing string resources for strings`. **Class:** CONDITIONAL COPY ONLY.
**Placement:** Only add or revise approved shared UI label/error/accessible description used by the matching screen; keep paired Arabic/default and German key parity. No wholesale rewrite.
**Preserve:** Existing resource names, domain semantics, formatting placeholders and translations.
**Direct cases:** No direct source case; apply actual scene/profile obligations below.
**Case candidates:** UI-T12-05, UI-T12-07, UI-T12-09.
**Static scene seeds:** Bind actual consuming scenes in B00; no fabricated screen.
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### LX-023 — `apps/android/app/src/main/res/values-de/timetable.xml`
**Allowed region:** `existing string resources for timetable`. **Class:** CONDITIONAL COPY ONLY.
**Placement:** Only add or revise approved shared UI label/error/accessible description used by the matching screen; keep paired Arabic/default and German key parity. No wholesale rewrite.
**Preserve:** Existing resource names, domain semantics, formatting placeholders and translations.
**Direct cases:** No direct source case; apply actual scene/profile obligations below.
**Case candidates:** UI-T12-05, UI-T12-07, UI-T12-09.
**Static scene seeds:** Bind actual consuming scenes in B00; no fabricated screen.
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### LX-024 — `apps/android/app/src/main/res/values-de/work_queues.xml`
**Allowed region:** `existing string resources for work_queues`. **Class:** CONDITIONAL COPY ONLY.
**Placement:** Only add or revise approved shared UI label/error/accessible description used by the matching screen; keep paired Arabic/default and German key parity. No wholesale rewrite.
**Preserve:** Existing resource names, domain semantics, formatting placeholders and translations.
**Direct cases:** No direct source case; apply actual scene/profile obligations below.
**Case candidates:** UI-T12-05, UI-T12-07, UI-T12-09.
**Static scene seeds:** Bind actual consuming scenes in B00; no fabricated screen.
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### LX-025 — `apps/android/app/src/main/res/values/account.xml`
**Allowed region:** `existing string resources for account`. **Class:** CONDITIONAL COPY ONLY.
**Placement:** Only add or revise approved shared UI label/error/accessible description used by the matching screen; keep paired Arabic/default and German key parity. No wholesale rewrite.
**Preserve:** Existing resource names, domain semantics, formatting placeholders and translations.
**Direct cases:** No direct source case; apply actual scene/profile obligations below.
**Case candidates:** UI-T12-05, UI-T12-07, UI-T12-09.
**Static scene seeds:** Bind actual consuming scenes in B00; no fabricated screen.
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### LX-026 — `apps/android/app/src/main/res/values/account_security.xml`
**Allowed region:** `existing string resources for account_security`. **Class:** CONDITIONAL COPY ONLY.
**Placement:** Only add or revise approved shared UI label/error/accessible description used by the matching screen; keep paired Arabic/default and German key parity. No wholesale rewrite.
**Preserve:** Existing resource names, domain semantics, formatting placeholders and translations.
**Direct cases:** No direct source case; apply actual scene/profile obligations below.
**Case candidates:** UI-T12-05, UI-T12-07, UI-T12-09.
**Static scene seeds:** Bind actual consuming scenes in B00; no fabricated screen.
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### LX-027 — `apps/android/app/src/main/res/values/admin_monitor.xml`
**Allowed region:** `existing string resources for admin_monitor`. **Class:** CONDITIONAL COPY ONLY.
**Placement:** Only add or revise approved shared UI label/error/accessible description used by the matching screen; keep paired Arabic/default and German key parity. No wholesale rewrite.
**Preserve:** Existing resource names, domain semantics, formatting placeholders and translations.
**Direct cases:** No direct source case; apply actual scene/profile obligations below.
**Case candidates:** UI-T12-05, UI-T12-07, UI-T12-09.
**Static scene seeds:** Bind actual consuming scenes in B00; no fabricated screen.
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### LX-028 — `apps/android/app/src/main/res/values/admin_start.xml`
**Allowed region:** `existing string resources for admin_start`. **Class:** CONDITIONAL COPY ONLY.
**Placement:** Only add or revise approved shared UI label/error/accessible description used by the matching screen; keep paired Arabic/default and German key parity. No wholesale rewrite.
**Preserve:** Existing resource names, domain semantics, formatting placeholders and translations.
**Direct cases:** No direct source case; apply actual scene/profile obligations below.
**Case candidates:** UI-T12-05, UI-T12-07, UI-T12-09.
**Static scene seeds:** Bind actual consuming scenes in B00; no fabricated screen.
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### LX-029 — `apps/android/app/src/main/res/values/attendance.xml`
**Allowed region:** `existing string resources for attendance`. **Class:** CONDITIONAL COPY ONLY.
**Placement:** Only add or revise approved shared UI label/error/accessible description used by the matching screen; keep paired Arabic/default and German key parity. No wholesale rewrite.
**Preserve:** Existing resource names, domain semantics, formatting placeholders and translations.
**Direct cases:** No direct source case; apply actual scene/profile obligations below.
**Case candidates:** UI-T12-05, UI-T12-07, UI-T12-09.
**Static scene seeds:** Bind actual consuming scenes in B00; no fabricated screen.
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### LX-030 — `apps/android/app/src/main/res/values/comms-compose.xml`
**Allowed region:** `existing string resources for comms-compose`. **Class:** CONDITIONAL COPY ONLY.
**Placement:** Only add or revise approved shared UI label/error/accessible description used by the matching screen; keep paired Arabic/default and German key parity. No wholesale rewrite.
**Preserve:** Existing resource names, domain semantics, formatting placeholders and translations.
**Direct cases:** No direct source case; apply actual scene/profile obligations below.
**Case candidates:** UI-T12-05, UI-T12-07, UI-T12-09.
**Static scene seeds:** Bind actual consuming scenes in B00; no fabricated screen.
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### LX-031 — `apps/android/app/src/main/res/values/enrollment.xml`
**Allowed region:** `existing string resources for enrollment`. **Class:** CONDITIONAL COPY ONLY.
**Placement:** Only add or revise approved shared UI label/error/accessible description used by the matching screen; keep paired Arabic/default and German key parity. No wholesale rewrite.
**Preserve:** Existing resource names, domain semantics, formatting placeholders and translations.
**Direct cases:** No direct source case; apply actual scene/profile obligations below.
**Case candidates:** UI-T12-05, UI-T12-07, UI-T12-09.
**Static scene seeds:** Bind actual consuming scenes in B00; no fabricated screen.
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### LX-032 — `apps/android/app/src/main/res/values/excuses.xml`
**Allowed region:** `existing string resources for excuses`. **Class:** CONDITIONAL COPY ONLY.
**Placement:** Only add or revise approved shared UI label/error/accessible description used by the matching screen; keep paired Arabic/default and German key parity. No wholesale rewrite.
**Preserve:** Existing resource names, domain semantics, formatting placeholders and translations.
**Direct cases:** No direct source case; apply actual scene/profile obligations below.
**Case candidates:** UI-T12-05, UI-T12-07, UI-T12-09.
**Static scene seeds:** Bind actual consuming scenes in B00; no fabricated screen.
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### LX-033 — `apps/android/app/src/main/res/values/families.xml`
**Allowed region:** `existing string resources for families`. **Class:** CONDITIONAL COPY ONLY.
**Placement:** Only add or revise approved shared UI label/error/accessible description used by the matching screen; keep paired Arabic/default and German key parity. No wholesale rewrite.
**Preserve:** Existing resource names, domain semantics, formatting placeholders and translations.
**Direct cases:** No direct source case; apply actual scene/profile obligations below.
**Case candidates:** UI-T12-05, UI-T12-07, UI-T12-09.
**Static scene seeds:** Bind actual consuming scenes in B00; no fabricated screen.
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### LX-034 — `apps/android/app/src/main/res/values/family_import.xml`
**Allowed region:** `existing string resources for family_import`. **Class:** CONDITIONAL COPY ONLY.
**Placement:** Only add or revise approved shared UI label/error/accessible description used by the matching screen; keep paired Arabic/default and German key parity. No wholesale rewrite.
**Preserve:** Existing resource names, domain semantics, formatting placeholders and translations.
**Direct cases:** No direct source case; apply actual scene/profile obligations below.
**Case candidates:** UI-T12-05, UI-T12-07, UI-T12-09.
**Static scene seeds:** Bind actual consuming scenes in B00; no fabricated screen.
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### LX-035 — `apps/android/app/src/main/res/values/family_management.xml`
**Allowed region:** `existing string resources for family_management`. **Class:** CONDITIONAL COPY ONLY.
**Placement:** Only add or revise approved shared UI label/error/accessible description used by the matching screen; keep paired Arabic/default and German key parity. No wholesale rewrite.
**Preserve:** Existing resource names, domain semantics, formatting placeholders and translations.
**Direct cases:** No direct source case; apply actual scene/profile obligations below.
**Case candidates:** UI-T12-05, UI-T12-07, UI-T12-09.
**Static scene seeds:** Bind actual consuming scenes in B00; no fabricated screen.
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### LX-036 — `apps/android/app/src/main/res/values/identity.xml`
**Allowed region:** `existing string resources for identity`. **Class:** CONDITIONAL COPY ONLY.
**Placement:** Only add or revise approved shared UI label/error/accessible description used by the matching screen; keep paired Arabic/default and German key parity. No wholesale rewrite.
**Preserve:** Existing resource names, domain semantics, formatting placeholders and translations.
**Direct cases:** No direct source case; apply actual scene/profile obligations below.
**Case candidates:** UI-T12-05, UI-T12-07, UI-T12-09.
**Static scene seeds:** Bind actual consuming scenes in B00; no fabricated screen.
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### LX-037 — `apps/android/app/src/main/res/values/invitations.xml`
**Allowed region:** `existing string resources for invitations`. **Class:** CONDITIONAL COPY ONLY.
**Placement:** Only add or revise approved shared UI label/error/accessible description used by the matching screen; keep paired Arabic/default and German key parity. No wholesale rewrite.
**Preserve:** Existing resource names, domain semantics, formatting placeholders and translations.
**Direct cases:** No direct source case; apply actual scene/profile obligations below.
**Case candidates:** UI-T12-05, UI-T12-07, UI-T12-09.
**Static scene seeds:** Bind actual consuming scenes in B00; no fabricated screen.
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### LX-038 — `apps/android/app/src/main/res/values/offline_attendance.xml`
**Allowed region:** `existing string resources for offline_attendance`. **Class:** CONDITIONAL COPY ONLY.
**Placement:** Only add or revise approved shared UI label/error/accessible description used by the matching screen; keep paired Arabic/default and German key parity. No wholesale rewrite.
**Preserve:** Existing resource names, domain semantics, formatting placeholders and translations.
**Direct cases:** No direct source case; apply actual scene/profile obligations below.
**Case candidates:** UI-T12-05, UI-T12-07, UI-T12-09.
**Static scene seeds:** Bind actual consuming scenes in B00; no fabricated screen.
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### LX-039 — `apps/android/app/src/main/res/values/parent_invoice.xml`
**Allowed region:** `existing string resources for parent_invoice`. **Class:** CONDITIONAL COPY ONLY.
**Placement:** Only add or revise approved shared UI label/error/accessible description used by the matching screen; keep paired Arabic/default and German key parity. No wholesale rewrite.
**Preserve:** Existing resource names, domain semantics, formatting placeholders and translations.
**Direct cases:** No direct source case; apply actual scene/profile obligations below.
**Case candidates:** UI-T12-05, UI-T12-07, UI-T12-09.
**Static scene seeds:** Bind actual consuming scenes in B00; no fabricated screen.
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### LX-040 — `apps/android/app/src/main/res/values/profile.xml`
**Allowed region:** `existing string resources for profile`. **Class:** CONDITIONAL COPY ONLY.
**Placement:** Only add or revise approved shared UI label/error/accessible description used by the matching screen; keep paired Arabic/default and German key parity. No wholesale rewrite.
**Preserve:** Existing resource names, domain semantics, formatting placeholders and translations.
**Direct cases:** No direct source case; apply actual scene/profile obligations below.
**Case candidates:** UI-T12-05, UI-T12-07, UI-T12-09.
**Static scene seeds:** Bind actual consuming scenes in B00; no fabricated screen.
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### LX-041 — `apps/android/app/src/main/res/values/school_calendar.xml`
**Allowed region:** `existing string resources for school_calendar`. **Class:** CONDITIONAL COPY ONLY.
**Placement:** Only add or revise approved shared UI label/error/accessible description used by the matching screen; keep paired Arabic/default and German key parity. No wholesale rewrite.
**Preserve:** Existing resource names, domain semantics, formatting placeholders and translations.
**Direct cases:** No direct source case; apply actual scene/profile obligations below.
**Case candidates:** UI-T12-05, UI-T12-07, UI-T12-09.
**Static scene seeds:** Bind actual consuming scenes in B00; no fabricated screen.
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### LX-042 — `apps/android/app/src/main/res/values/school_setup.xml`
**Allowed region:** `existing string resources for school_setup`. **Class:** CONDITIONAL COPY ONLY.
**Placement:** Only add or revise approved shared UI label/error/accessible description used by the matching screen; keep paired Arabic/default and German key parity. No wholesale rewrite.
**Preserve:** Existing resource names, domain semantics, formatting placeholders and translations.
**Direct cases:** No direct source case; apply actual scene/profile obligations below.
**Case candidates:** UI-T12-05, UI-T12-07, UI-T12-09.
**Static scene seeds:** Bind actual consuming scenes in B00; no fabricated screen.
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### LX-043 — `apps/android/app/src/main/res/values/security.xml`
**Allowed region:** `existing string resources for security`. **Class:** CONDITIONAL COPY ONLY.
**Placement:** Only add or revise approved shared UI label/error/accessible description used by the matching screen; keep paired Arabic/default and German key parity. No wholesale rewrite.
**Preserve:** Existing resource names, domain semantics, formatting placeholders and translations.
**Direct cases:** No direct source case; apply actual scene/profile obligations below.
**Case candidates:** UI-T12-05, UI-T12-07, UI-T12-09.
**Static scene seeds:** Bind actual consuming scenes in B00; no fabricated screen.
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### LX-044 — `apps/android/app/src/main/res/values/settings_groups.xml`
**Allowed region:** `existing string resources for settings_groups`. **Class:** CONDITIONAL COPY ONLY.
**Placement:** Only add or revise approved shared UI label/error/accessible description used by the matching screen; keep paired Arabic/default and German key parity. No wholesale rewrite.
**Preserve:** Existing resource names, domain semantics, formatting placeholders and translations.
**Direct cases:** No direct source case; apply actual scene/profile obligations below.
**Case candidates:** UI-T12-05, UI-T12-07, UI-T12-09.
**Static scene seeds:** Bind actual consuming scenes in B00; no fabricated screen.
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### LX-045 — `apps/android/app/src/main/res/values/staff_access.xml`
**Allowed region:** `existing string resources for staff_access`. **Class:** CONDITIONAL COPY ONLY.
**Placement:** Only add or revise approved shared UI label/error/accessible description used by the matching screen; keep paired Arabic/default and German key parity. No wholesale rewrite.
**Preserve:** Existing resource names, domain semantics, formatting placeholders and translations.
**Direct cases:** No direct source case; apply actual scene/profile obligations below.
**Case candidates:** UI-T12-05, UI-T12-07, UI-T12-09.
**Static scene seeds:** Bind actual consuming scenes in B00; no fabricated screen.
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### LX-046 — `apps/android/app/src/main/res/values/strings.xml`
**Allowed region:** `existing string resources for strings`. **Class:** CONDITIONAL COPY ONLY.
**Placement:** Only add or revise approved shared UI label/error/accessible description used by the matching screen; keep paired Arabic/default and German key parity. No wholesale rewrite.
**Preserve:** Existing resource names, domain semantics, formatting placeholders and translations.
**Direct cases:** No direct source case; apply actual scene/profile obligations below.
**Case candidates:** UI-T12-05, UI-T12-07, UI-T12-09.
**Static scene seeds:** Bind actual consuming scenes in B00; no fabricated screen.
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### LX-047 — `apps/android/app/src/main/res/values/timetable.xml`
**Allowed region:** `existing string resources for timetable`. **Class:** CONDITIONAL COPY ONLY.
**Placement:** Only add or revise approved shared UI label/error/accessible description used by the matching screen; keep paired Arabic/default and German key parity. No wholesale rewrite.
**Preserve:** Existing resource names, domain semantics, formatting placeholders and translations.
**Direct cases:** No direct source case; apply actual scene/profile obligations below.
**Case candidates:** UI-T12-05, UI-T12-07, UI-T12-09.
**Static scene seeds:** Bind actual consuming scenes in B00; no fabricated screen.
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

### LX-048 — `apps/android/app/src/main/res/values/work_queues.xml`
**Allowed region:** `existing string resources for work_queues`. **Class:** CONDITIONAL COPY ONLY.
**Placement:** Only add or revise approved shared UI label/error/accessible description used by the matching screen; keep paired Arabic/default and German key parity. No wholesale rewrite.
**Preserve:** Existing resource names, domain semantics, formatting placeholders and translations.
**Direct cases:** No direct source case; apply actual scene/profile obligations below.
**Case candidates:** UI-T12-05, UI-T12-07, UI-T12-09.
**Static scene seeds:** Bind actual consuming scenes in B00; no fabricated screen.
- [ ] Bind actual region/scene/state and applicable cases; RED or baseline pass before affected edit; use frozen target; GREEN + preservation; record evidence IDs.

## Read-only preservation rows
No product edits to any of these 56 paths. Read to derive independent baseline behavior, then verify preservation via real consumer tests and final diff.

- `apps/web/src/ui/AccountScope.tsx` (WU-002): Existing account/session isolation and providers.
- `apps/web/src/app/[locale]/open-notice/[id]/page.tsx` (WR-010): Notice parsing and redirects.
- `apps/web/src/app/[locale]/page.tsx` (WR-012): Current session routing.
- `apps/web/src/app/[locale]/school/more/attendance/page.tsx` (WR-023): All query parameters and role-specific redirect.
- `apps/web/src/app/[locale]/school/more/events/page.tsx` (WR-031): Existing event route alias.
- `apps/web/src/app/[locale]/staff/access/page.tsx` (WR-050): Current alias.
- `apps/web/src/app/[locale]/staff/invitations/page.tsx` (WR-051): Current alias and invitation context.
- `apps/android/app/src/main/java/de/madrasty/app/api/Wire.kt` (AK-014): API wire contract and error decoding.
- `apps/android/app/src/main/java/de/madrasty/app/attendance/AttendanceDraftController.kt` (AK-015): Draft revision, delivery, conflict and storage semantics.
- `apps/android/app/src/main/java/de/madrasty/app/attendance/AttendanceDraftStore.kt` (AK-016): Encryption, expiry, cache and draft partition.
- `apps/android/app/src/main/java/de/madrasty/app/comms/AndroidPushBinding.kt` (AK-022): Token and push binding lifecycle.
- `apps/android/app/src/main/java/de/madrasty/app/comms/MediaCapture.kt` (AK-026): Media format, size, capture and permission pipeline.
- `apps/android/app/src/main/java/de/madrasty/app/comms/MediaTransfer.kt` (AK-028): Upload security, signed URLs and media format.
- `apps/android/app/src/main/java/de/madrasty/app/comms/PublicationDraftExit.kt` (AK-030): Dirty and pending semantics.
- `apps/android/app/src/main/java/de/madrasty/app/comms/SchoolMessagingService.kt` (AK-032): Notification processing and token lifecycle.
- `apps/android/app/src/main/java/de/madrasty/app/comms/VoiceWaveform.kt` (AK-036): Actual audio-derived waveform/time.
- `apps/android/app/src/main/java/de/madrasty/app/identity/AuthRepository.kt` (AK-055): Authentication, API and network lifecycle.
- `apps/android/app/src/main/java/de/madrasty/app/identity/Greeting.kt` (AK-058): Greeting selection.
- `apps/android/app/src/main/java/de/madrasty/app/identity/PrivateMediaBytes.kt` (AK-061): Private media access.
- `apps/android/app/src/main/java/de/madrasty/app/identity/SchoolCapabilityAccess.kt` (AK-063): Authorization and permitted actions.
- `apps/android/app/src/main/java/de/madrasty/app/identity/SessionStore.kt` (AK-066): Session isolation and persistence.
- `apps/android/app/src/main/java/de/madrasty/app/navigation/GeneratedSchoolContract.kt` (AK-068): Route and API contract.
- `apps/android/app/src/main/java/de/madrasty/app/navigation/SchoolRoutes.kt` (AK-070): Deep-link and resource routing.
- `apps/web/public/offline/recovery.mjs` (OF-006): Locale and safe offline route helpers.
- `apps/android/app/src/main/AndroidManifest.xml` (AX-001): All permissions, app links, package, security and services.
- `apps/web/public/manifest.webmanifest` (AX-002): App identity, scope, start URL and install behavior.
- `apps/web/public/school-sw.js` (AX-003): Cache and offline/service-worker lifecycle.
- `apps/web/src/features/academics/exam-copy.ts` (AX-004): Score and semantic copy.
- `apps/web/src/features/academics/gradebook-context.ts` (AX-005): Class/work query.
- `apps/web/src/features/attendance/LiveAttendance.ts` (AX-006): Live refresh and request lifecycle.
- `apps/web/src/features/attendance/daily-context.ts` (AX-007): Class/date.
- `apps/web/src/features/attendance/draft-store.ts` (AX-008): Draft persistence and isolation.
- `apps/web/src/features/attendance/history-context.ts` (AX-009): Date/status filters.
- `apps/web/src/features/attendance/useAttendanceDrafts.ts` (AX-010): Draft behavior, storage and scope.
- `apps/web/src/features/comms/capture.ts` (AX-011): Actual camera/recording pipeline.
- `apps/web/src/features/comms/chat-drafts.ts` (AX-012): Scope-specific chat draft ownership.
- `apps/web/src/features/comms/chat-state.ts` (AX-013): Reaction semantics.
- `apps/web/src/features/comms/inbox-context.ts` (AX-014): Inbox context and navigation.
- `apps/web/src/features/comms/push-device.ts` (AX-015): Installation and push lifecycle.
- `apps/web/src/features/comms/useChatUnreadCount.ts` (AX-016): Unread count fetching/scope.
- `apps/web/src/features/comms/voice-acks.ts` (AX-017): Actual recording/upload acknowledgement.
- `apps/web/src/features/comms/voice-waveform.ts` (AX-018): Audio-derived data.
- `apps/web/src/features/finance/report-context.ts` (AX-019): Finance report context.
- `apps/web/src/features/school/assignment-window.ts` (AX-020): Existing assignment validity.
- `apps/web/src/features/school/calendar-model.ts` (AX-021): Calendar arithmetic and year model.
- `apps/web/src/features/school/child-list.ts` (AX-022): Existing pagination and scope.
- `apps/web/src/features/school/directory-filter-state.ts` (AX-023): Directory context.
- `apps/web/src/features/school/greeting.ts` (AX-024): Existing locale/time behavior.
- `apps/web/src/features/school/guardian-selection.ts` (AX-025): Child authorization and URL.
- `apps/web/src/features/school/monitor-context.ts` (AX-026): Year/class/student/date scope.
- `apps/web/src/features/school/resourceDestination.ts` (AX-027): Resource links and safe return.
- `apps/web/src/features/school/useAuthorizedGuardianChild.ts` (AX-028): Child scope and selection.
- `apps/web/src/i18n/index.ts` (AX-031): Existing dictionary/error mapping.
- `apps/web/src/i18n/presentation.ts` (AX-032): Presentation-language context.
- `apps/web/src/ui/contextual-back.ts` (AX-033): Existing return href/caller semantics.
- `apps/web/src/ui/tab-ownership.ts` (AX-034): Current active tab ownership and authorized destinations.

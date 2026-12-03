# A09 — School Oversight: official read-only class monitoring

**Status:** detailed design proposal, 2026-12-04. Pinned production source `b90fab0bec705b4bf25eb8e43f4f6f8eaa6de77a`. Design-only. No implementation authorized; all visual/runtime acceptance OPEN. Dimensions are local design recipes; native components, source actions and actual platform capability take precedence.

## Owner decisions already recorded in repository
Existing docs/superpowers/specs/2026-11-23-admin-class-oversight-design.md states owner decided class list → class dashboard → student profile; one volunteer teacher type; official teacher-submitted/published/approved data only; Admin observes teaching, does not teach. This design extends visual presentation, does not reopen those decisions or introduce school-wide analytics.
## Evidence / source boundary
Web apps/web/src/features/school/AdminClassMonitor.tsx 62–309, school/more/oversight/page.tsx, server/school/class-monitor.ts, packages/contracts/src/school/class-monitor.ts. New monitor endpoints require **both** academics.supervise and attendance.supervise and admin; wrapper same. Legacy server/school/oversight.ts has OR guard and aggregate different schema; do not substitute for monitor. Existing qa/academics/admin-class-monitoring.test.ts covers role restriction, no draft serialization, announcement/publication, approved-only attendance, wrong-class student and denied writes; inspected test source, not run. 
Android: inspected identity/SchoolWorkspace.kt and navigation/SchoolRoutes.kt and repository tree. No corresponding class-first Admin monitor route/component found; Android Home has attendance-review callback but not proof of same read-only projection. Proposed M3 screen layouts below are **design for parity, blocked pending separate owner authorization and verified native source mapping**. Do not mark native route implemented or silently copy teacher editor.
## Screen A — Classes list
| Element | iOS | Android target | Contract |
|---|---|---|---|
| Heading | 34/41 Klassen / الفصول, quiet “Nur offizielle Schulangaben” | M3 large/medium top app bar | read-only context; no school-wide KPI gallery or create button |
| Year | compact 44+ selector with selected year/date range | Material filter/selector 48 | source chooses active year or first; changing resets class/student |
| Search | 48 pill, clear | Material SearchBar | local code, AR/DE name, teacher name; no-match vs empty year |
| Class row | 72–96 variable, leading tonal class icon optional, class code+name 17/22, teacher and count/date 13–15, trailing chevron | Material ListItem multi-line | one accessible row; teacher absent text; studentCount not capacity; last approved date or dash; no invented unread badge |
| Back | source shell/back | system Back | retain year, search, scroll |
Use one flat list; no dashboard cards with colored charts. Older spec mentions optional new-results indicator, current class row contract has no such data; omit. No preselection of class; source active/first year selection is valid. Loading skeleton, retry from source, forbidden, empty/no-match distinct.
## Screen B — Selected class dashboard
Header Back to Klassen, read-only descriptor, localized class code/name, teacher or unassigned. Class/year context persists across sections; show year range only from actual selected year. Four existing values: roster count (students.length), last approved attendance date, exam list count (source labels upcoming but computes report.exams.length: do not claim chronological upcoming without verifying), sum of exam publishedCount. Proposed relabel exam count “Angekündigte Prüfungen” (announced) to avoid implying future-only; owner review, source query verification required. No fabricated class score. 
One attendance summary group if lastAttendance exists: date + present/late/unexcused/excused counts, optional compact visual only if actual counts and labels. No duplicate progress ring; no attendance = no approved data, not four zeros. Metrics layout 2x2 at narrow widths, 2/4 columns when available, group radius 20, 16 padding. Keep header compact.
Seven actual section controls: students, attendance, exams, homework, activities, evaluations, teaching. iOS scrollable single-choice section strip with visible selected label and accessible overflow, Android M3 scrollable secondary tabs. Not bottom-nav replacement. At large text allow horizontal scroll of tab strip, not data table. Source default students; remember selected section on student drilldown; explicit proposed retention of class and student search if source unmount loses it.
| Section | Contents | Actual action |
|---|---|---|
| Schüler / الطلبة | name + number, search name/number, flat roster | row/profile action opens student |
| Anwesenheit / الحضور | source approved dated student status only; present, late, absent_unexcused, absent_excused, null unmarked | no mark, approve, correct or edit |
| Prüfungen und Noten / الامتحانات والدرجات | announced exam title/date, subject/time if available, max score, published count | expand Details with published result rows, each student profile action; no draft result |
| Hausaufgaben / الواجبات | title, due date, subject, published count, instructions | expand published result details and student profile |
| Aktivitäten / الأنشطة | title/date, subject, published count | same published result drilldown |
| Beurteilungen / التقييمات | title, period end, student+subject, participation/understanding/preparation each /5, strengths/improvements | student profile action only |
| Unterrichtsverlauf / سجل الحصص | subject/date, official recorded notes, teacher if present | read only; no draft or compose |
Published results use expandable grouped list (one level, no nested modals), name, score/max or no official result, published feedback where present. Null ≠ 0, explicit missing text; numerical zero valid. Use tabular scores with units. No ranking/averages, no invented percentage for incomparable scales; /5 evaluation dimensions read-only text, never sliders. Keep long feedback readable with natural wrapping. Dates from source, not browser guessed “today”.
## Screen C — Student profile inside selected class
Back to class, quiet read-only descriptor, student name, student number, class code/name and year where source available. One scroll column; no edit or finance shortcuts in this monitoring profile (different from administrative student record 25).
| Group | Layout and source |
|---|---|
| Attendance | four counts derived from returned approved history (not lifetime totals); dated rows including null unmarked; explicit no approved attendance if empty |
| Exams | title/date, subject, score/max, feedback; source published only |
| Homework | title/due date, subject, score /20 as current source renders, feedback; null no official result |
| Activities | title/date, subject, score/max or missing |
| Evaluations | title, subject, period, three dimension scores /5, strengths/improvements |
One group per domain, section headings 22/28, body 17 iOS/16 Android, 8–12 inner spacing, 24 section gaps. Do not show publishing date merely because contract has field unless explicitly designed and source backed; no extra unsupported trend or risk alerts. Source student route excludes teaching logs; do not add them. Profile back retains current class and section; source query year/class/student, use actual push/pop and test restored search/scroll.
## Source data and non-goals
No create/edit/approve/publish/correct buttons in monitor. No hidden private drafts in fixtures, raw payload or accessibility tree. Server GET monitor routes authorize persona/both caps and scoped class/student; actual DB filtering must be runtime verified before release. Admin management (class setup, enrollment, staff) remains separate. Current Home /more/attendance link drops date in admin redirect; record context-loss issue, do not claim fixed here. Do not infer native same endpoint support. 
## Acceptance scenarios
O01 class-first no auto class; O02 active year fallback/year change; O03 search each actual field and no match; O04 empty/unassigned teacher/no approved date; O05 load/error/forbidden; O06 both grants versus one/no grants and nonadmin; O07 class detail exact counts and attendance absent vs zero; O08 seven sections individually; O09 student search and profile; O10 exam announced vs published result (no raw drafts), zero/null scores; O11 homework/activity published details/feedback; O12 evaluation /5 and long prose; O13 official teaching notes only; O14 student all five sections, correct denominator; O15 wrong class student forbidden; O16 back/deep link/browser history, year/class/section context; O17 no mutation affordance or raw monitor write; O18 corrections latest official only; O19 German/Arabic, light/dark, 320/390/430/200% text, keyboard search and reduced motion; O20 verify native gap/authorization separately. 8 variants only for actually supported platform/scene, explicitly mark proposed Android unimplemented. 
References: previously inspected IOS-039/016/PRO-042 for list/data hierarchy, M3E-008 for navigation, IOS-013 profile and grouped form references. Per-scene actual full-resolution references and motion still pending. No new screenshots or CI in this review.

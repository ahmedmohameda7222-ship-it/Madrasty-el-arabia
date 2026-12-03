# Teacher experience

**Status:** Design proposal for owner review, 2026-12-03. No implementation authorized by this document. Values are project recipes, not claims of Apple or Google requirements. See 18_DECISIONS.md.

Start after Parent signoff. SchoolHome.tsx TeacherHome + DaySchedule: next lesson if available and attendance action if primary class allowed; otherwise schedule; today's lessons, current assignments. No invented teacher dashboard metrics.
| Route family | Visual layout | Interaction |
|---|---|---|
| home | next lesson hero, time/subject/class, daily agenda, current assignments | attendance or timetable only per source |
| attendance | class/date scope + direct labeled statuses | inline tap, row details, draft and submit/review |
| attendance-review/history | list, dated status, correction details | source permissions, confirmation |
| grading | class/work picker, roster, individual | compact editable controls, save reachable |
| homework | task/date list | create/detail form, source actions |
| exams | upcoming/results list | schedule, marks, correction review, publish review/history |
| evaluations | student/period overview | form, review, correct/history |
| academics | lesson/activity list | form, roster, marks/history |
| curriculum | subject → lesson hierarchy | source-allowed edit, read; no extra course builder |
| reports | student/subject report | detail and source filters |
| timetable | weekly agenda/grid | class/assignment scope, substitute labels |
| messages/directory/calendar/news/broadcasts | shared communication | source teacher read/write capabilities |
| more/notifications/profile/preferences/security | grouped settings and activity | role-appropriate controls |
Visual QA: next class absent, substitute, no assigned class, teacher forbidden actions, attendance offline state if actual source, gradebook scroll-end keyboard, AR/DE and text scaling. No marking entire teacher phase from one Home screenshot.

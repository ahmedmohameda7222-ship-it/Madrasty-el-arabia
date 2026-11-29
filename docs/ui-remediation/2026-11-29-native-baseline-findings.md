# Native visual baseline – permission mismatch findings

Observed on native capture run 46291763831, commit 78de701b44d535b0c7448d9159dfad6641f0bcd0 (main application unchanged).

| Finding | Evidence | Classification |
| --- | --- | --- |
| Android admin attendance review | Admin, admin-two, supervisor receive 403 from GET /api/v1/attendance/sheets; screen displays forbidden notice in all four locale/theme combinations. | Product navigation/API mismatch |
| Android admin gradebook | Admin, admin-two, supervisor receive 403 from GET /api/v1/academics/grading. | Product navigation/API mismatch |
| Android admin curriculum lesson list | Admin and supervisor receive 403 from GET /api/v1/academics/lessons within curriculum subject/offerings screen. | Product navigation/API mismatch |

SchoolWorkspace.kt grants access by attendance.supervise or academics.supervise, while server attendance/sheets.ts readPendingSheets explicitly rejects admin, academics/gradebook.ts requires teacher, and academics/curriculum.ts listCurriculumLessons explicitly rejects admin. The mismatch is not a failure of screenshot capture. Native images are retained as forbidden evidence, not counted as successful page coverage. Do not broaden server permissions merely to green the baseline. Product owner must decide the intended read-only administrative surface and address in a separate remediation branch.

The native workspace tests exercise production composables and local real authentication/API through an isolated TLS adapter. Their manifests classify rendered-unclassified separately from independently verified ready content. They do not prove every dialog, data mutation, deep link or launch path.

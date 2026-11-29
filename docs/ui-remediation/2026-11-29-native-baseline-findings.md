# Native visual baseline – permission mismatch findings

Observed on native capture run 46291763831, commit 78de701b44d535b0c7448d9159dfad6641f0bcd0 (main application unchanged).

| Finding | Evidence | Classification |
| --- | --- | --- |
| Android admin attendance review | Admin, admin-two, supervisor receive 403 from GET /api/v1/attendance/sheets; screen displays forbidden notice in all four locale/theme combinations. | Product navigation/API mismatch |
| Android admin gradebook | Admin, admin-two, supervisor receive 403 from GET /api/v1/academics/grading. | Product navigation/API mismatch |
| Android admin curriculum lesson list | Admin and supervisor receive 403 from GET /api/v1/academics/lessons within curriculum subject/offerings screen. | Product navigation/API mismatch |

SchoolWorkspace.kt grants access by attendance.supervise or academics.supervise, while server attendance/sheets.ts readPendingSheets explicitly rejects admin, academics/gradebook.ts requires teacher, and academics/curriculum.ts listCurriculumLessons explicitly rejects admin. The mismatch is not a failure of screenshot capture. Native images are retained as forbidden evidence, not counted as successful page coverage. Do not broaden server permissions merely to green the baseline. Product owner must decide the intended read-only administrative surface and address in a separate remediation branch.

The native workspace tests exercise production composables and local real authentication/API through an isolated TLS adapter. Their manifests classify rendered-unclassified separately from independently verified ready content. They do not prove every dialog, data mutation, deep link or launch path.

## Populated native evidence (run 46294301809)

- Admin attendance row history: GET /api/v1/attendance/rows/:id/history returns 403 across four language/theme variants. AttendanceHistoryScreen exposes row-detail links for staff, while attendanceRowHistory in server/attendance/history.ts explicitly rejects Admin. Fourth native authorization/navigation defect; preserve the denial screenshot and decide the intended read-only administrative flow separately.
- The first populated guardian run passed an internal receipt ID into the payer UI and returned 404. This is a QA fixture defect, not evidence that real guardian receipt navigation is broken. Use invoiceDetail.receiptIds as seen by the authenticated actor, verify GET receipt 200, and then capture. Recovery run 46295272847.
- German teacher screenshots show Arabic text inside the notification settings sheet and sign-out confirmation dialog while the surrounding app is German. This is observed in the production-composable harness, not yet independently verified through the normal APK launcher. Keep as a locale QA finding pending launcher reproduction.
- Native baseline run 46291763831 captured all 48 role/locale/theme combinations, with 32 required authorization gaps and a single guardian-ar Arabic-light child profile loading capture. Retry that job separately. All images and diagnostic states must remain in the catalog.

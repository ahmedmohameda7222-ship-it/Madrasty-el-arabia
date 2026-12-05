# Production readiness performance evidence (P3, partial)

## Provenance and limitations

Measured in isolated synthetic Next dev CI, not production or physical devices. Before: [run 47577788252](https://github.com/ahmedmohameda7222-ship-it/Madrasty-el-arabia/actions/runs/47577788252), Chromium artifact 15957297248, checkout d5aa907cd66cb96d364dc3f7b690ba0966a975a5. Candidate: [run 47579342457](https://github.com/ahmedmohameda7222-ship-it/Madrasty-el-arabia/actions/runs/47579342457), Chromium artifact 15957159581, checkout 16f50976b5be709017a66794ecc550f80d5f16ca. Both checkout SHAs verified in the job logs. Old artifact head fields were PR event/merge SHAs rather than actual checkouts (e37d6cd5f9e250a7eb12ab91fbae5b66aa5f73e4 and 7015adc9814bf9a9616b4b77e8e2843ac3a12c01 respectively). Producer corrected to record git rev-parse HEAD separately from event SHA. Before here means an intermediate launch commit, NOT original main. Candidate navigation and API sample collection finished, but subsequent expanded browser tests failed. No full CI pass implied.

## Chromium mobile 390px: click to usable content (ms)

One first-pass and one repeat sample per route, not independent cold starts. Both samples have zero captured uncaught browser errors. No statistically supported improvement or regression claim from single samples.

| Role | Tab | Before first / repeat | Candidate first / repeat |
|---|---|---:|---:|
| Admin | Students | 1779 / 1518 | 221 / 1512 |
| Admin | Messages | 256 / 168 | 147 / 159 |
| Admin | Calendar | 2989 / 482 | 2447 / 491 |
| Admin | More | 411 / 399 | 406 / 434 |
| Admin | Home | 487 / 480 | 439 / 487 |
| Teacher | Attendance | 217 / 141 | 205 / 119 |
| Teacher | Messages | 149 / 131 | 131 / 134 |
| Teacher | Calendar | 185 / 165 | 175 / 151 |
| Teacher | More | 120 / 141 | 413 / 129 |
| Teacher | Home | 483 / 477 | 415 / 471 |
| Guardian | Children | 1455 / 189 | 1452 / 202 |
| Guardian | Messages | 201 / 201 | 149 / 180 |
| Guardian | Calendar | 244 / 183 | 219 / 205 |
| Guardian | More | 160 / 144 | 97 / 134 |
| Guardian | Home | 577 / 486 | 477 / 436 |

## API wall time (ms)

54 protected read samples per run; each row gives first and two repeat reads. First is not a guaranteed cold server start. Existing test also checks app/auth/db-call Server-Timing and private/no-store caching.

| Role | API path | Before | Candidate |
|---|---|---:|---:|
| Admin | /school/work-queues | 482 / 36 / 47 | 434 / 36 / 33 |
| Admin | /school/families?limit=20 | 457 / 15 / 16 | 417 / 13 / 15 |
| Admin | /finance/invoices?limit=20 | 470 / 15 / 13 | 415 / 14 / 12 |
| Admin | /finance/reports/summary | 457 / 17 / 18 | 431 / 17 / 16 |
| Admin | /finance/automatic-billing | 783 / 18 / 17 | 434 / 16 / 15 |
| Admin | /directory?limit=20 | 1129 / 127 / 46 | 871 / 24 / 22 |
| Admin | /threads/count | 565 / 13 / 11 | 457 / 12 / 11 |
| Admin | /notifications/count | 509 / 14 / 13 | 439 / 11 / 10 |
| Teacher | /me/teaching | 495 / 24 / 14 | 440 / 11 / 10 |
| Teacher | /school/timetable | 519 / 18 / 17 | 459 / 15 / 14 |
| Teacher | /attendance/classes | 560 / 17 / 16 | 480 / 14 / 13 |
| Teacher | /threads/count | 18 / 12 / 12 | 16 / 10 / 9 |
| Teacher | /notifications/count | 16 / 12 / 12 | 14 / 9 / 10 |
| Guardian | /me/children?limit=20 | 533 / 15 / 15 | 472 / 12 / 12 |
| Guardian | /school/work-queues | 18 / 12 / 12 | 16 / 10 / 9 |
| Guardian | /finance/invoices?limit=20 | 20 / 12 / 11 | 17 / 11 / 10 |
| Guardian | /threads/count | 15 / 11 / 11 | 13 / 9 / 9 |
| Guardian | /notifications/count | 18 / 11 / 11 | 16 / 9 / 9 |

## Findings and outstanding measurements

Admin Students repeat remained about 1.5s, guardian Children first pass about 1.45s, admin Calendar first pass >2.4s; teacher More first pass increased from 120 to 413ms. Investigate with repeat sampling and traces rather than attribute all differences to product edits. Candidate WebKit comparison unavailable after superseding cancellation; WebKit before archive 15956692861 available. No p95 claim with these sample sizes. Full initial-main comparison, tap feedback, separate hydration/render/main-thread cost, request waterfalls/duplicates, scrolling/animation, physical network/device evidence and exact-final-HEAD rerun remain open. No production SLA or backend optimization implied.

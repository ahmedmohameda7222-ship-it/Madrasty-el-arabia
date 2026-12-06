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


## Original-main paired comparison — c83564e, 6 December 2026

[Run 47584992213](https://github.com/ahmedmohameda7222-ship-it/Madrasty-el-arabia/actions/runs/47584992213), artifacts baseline 15960386448 and candidate 15960635661. Verified JSON checkout SHA baseline 36bd7ba7266796cd5ca765b22e24f76a0581ec41, candidate c83564e94f6df8e75b2ce6258942275a0b0e47d2, identical harness c83564e. Separate isolated Next dev CI runners, Chromium 390px. Throttling starts after initial document: 100ms latency, 5Mbps download and 2Mbps upload. First/repeat refer to route order, not statistically independent cold/warm distributions. Candidate 60/60 completed navigation samples; baseline 51/60. Baseline admin Students -> Messages under throttling never left Students within 30 seconds; later baseline admin samples not attempted. No imputations.

| Role | Network | Route | Main first/repeat ms | Candidate first/repeat ms |
|---|---|---|---:|---:|
| Admin | Normal | Students | 2669 / 1203 | 3261 / 286 |
| Admin | Normal | Messages | 903 / 278 | 1018 / 163 |
| Admin | Normal | Calendar | 1191 / 185 | 1414 / 203 |
| Admin | Normal | More | 1000 / 429 | 521 / 448 |
| Admin | Normal | Home | 431 / 492 | 1183 / 216 |
| Admin | Throttled | Students | 611 / — | 320 / 304 |
| Admin | Throttled | Messages | failed / — | 326 / 287 |
| Admin | Throttled | Calendar | — / — | 405 / 401 |
| Admin | Throttled | More | — / — | 239 / 511 |
| Admin | Throttled | Home | — / — | 310 / 290 |
| Teacher | Normal | Attendance | 145 / 127 | 488 / 157 |
| Teacher | Normal | Messages | 145 / 120 | 119 / 135 |
| Teacher | Normal | Calendar | 155 / 154 | 322 / 868 |
| Teacher | Normal | More | 416 / 863 | 132 / 107 |
| Teacher | Normal | Home | 415 / 477 | 173 / 864 |
| Teacher | Throttled | Attendance | 285 / 280 | 297 / 294 |
| Teacher | Throttled | Messages | 299 / 298 | 291 / 286 |
| Teacher | Throttled | Calendar | 416 / 385 | 410 / 401 |
| Teacher | Throttled | More | 215 / 218 | 229 / 219 |
| Teacher | Throttled | Home | 412 / 398 | 406 / 408 |
| Guardian | Normal | Children | 1924 / 180 | 2435 / 200 |
| Guardian | Normal | Messages | 158 / 143 | 511 / 442 |
| Guardian | Normal | Calendar | 221 / 215 | 325 / 179 |
| Guardian | Normal | More | 124 / 127 | 134 / 137 |
| Guardian | Normal | Home | 481 / 852 | 1193 / 164 |
| Guardian | Throttled | Children | 392 / 401 | 415 / 421 |
| Guardian | Throttled | Messages | 283 / 301 | 337 / 284 |
| Guardian | Throttled | Calendar | 397 / 399 | 401 / 414 |
| Guardian | Throttled | More | 218 / 225 | 227 / 215 |
| Guardian | Throttled | Home | 497 / 494 | 516 / 1293 |

API 54 samples per revision: median first 263 -> 311.5ms; repeat 10.5 -> 12ms (36 repeat samples). Server-Timing repeat medians app 6.4 -> 7.85ms, database span 5.45 -> 6.65ms, auth 2.4 -> 3.1ms. Spans may overlap; not additive or exclusive CPU time. Browser click-to-DOM-feedback proxy median 14ms on both (51 and 60 observations); not physical display latency. Normal-route aggregate same-origin request counts admin 45 -> 47, teacher 26 -> 26, guardian 35 -> 35. Duplicate GET counts 4 -> 4, 0 -> 0, 4 -> 4 respectively.

Observed repeat Admin Students 1203 -> 286ms (76.2% lower in this sample), Teacher More 863 -> 107ms (87.6% lower); baseline failure vs completed candidate admin throttled navigation is meaningful functional evidence. But first Students, Calendar, Children and several Home/communication samples are slower; no general speedup or causal attribution. Next dev compilation and runner variability remain confounders. Prioritize repeated measurements/traces of teacher Calendar and guardian Home/Children; evaluate production build in isolated QA without deployment. No p95 or release approval. Native recomposition, actual scrolling/animation, physical device/network and separate hydration/render/main-thread profiling remain open.


### Repeat original-main pair — 4c0d682

Run 47586476745; artifacts baseline 15960887255 and candidate 15961071801. Verified both checkout SHAs. Candidate again completed 60/60 navigation samples and recorded zero uncaught browser errors. Baseline completed 47/60; Students -> Messages failed in normal repeat (30,054ms) and first throttled trial (30,027ms); these are explicit failedNavigation records, not successful timing values. Diagnostic baseline job success indicates collection completed, not application acceptance.

Repeat Admin Students normal main 978ms vs candidate 1747ms (earlier pair 1203 vs 286ms); therefore the earlier 76.2% observed improvement is not robust. Teacher More normal repeat 876 -> 163ms (earlier 863 -> 107ms); consistent direction but small sample and independent runner variability. Guardian Children first normal 1433 -> 2481ms (earlier 1924 -> 2435ms); candidate consistently slower first visit. API median first 209.5 -> 374.5ms and repeat 9 -> 14.5ms (54 samples per revision). Candidate normal first Admin Students 3720ms and Calendar 1530ms; further investigate cold/first-pass compilation vs production rendering with traces and isolated production-build measurements. P3 remains partial. No percentile or generalized performance claim.


### Third original-main pair — 2cdebb93

Run 47594412139, baseline artifact 15964137415, candidate 15963234907. All JSON files confirm exact baseline 36bd7ba7266796cd5ca765b22e24f76a0581ec41, candidate and harness 2cdebb93c2148a45bbb1b925350104c7d3cc338b. Separate Chromium 390px isolated Next dev runs, normal and throttled as above. Candidate 60/60 observed navigation samples, baseline 47/60; baseline Students -> Messages fails again in normal repeat (30,034 ms) and first throttled trial (30,027 ms), subsequent baseline samples unattempted. Both record zero uncaught browser errors. All timings below are click-to-usable-content, ms.

| Route / network | Main first / repeat | Candidate first / repeat |
|---|---:|---:|
| Admin Students normal | 3203 / 1641 | 3812 / 484 |
| Admin Students throttled | 338 / — | 620 / 249 |
| Admin Calendar normal | 1019 / — | 1007 / 232 |
| Admin Home normal | 508 / — | 435 / 475 |
| Guardian Children normal | 2484 / 196 | 1937 / 201 |
| Guardian Children throttled | 425 / 417 | 406 / 410 |
| Guardian Calendar normal | 245 / 225 | 230 / 205 |
| Guardian Home normal | 604 / 152 | 593 / 220 |
| Guardian Home throttled | 512 / 518 | 517 / 501 |
| Teacher Calendar normal | 188 / 186 | 215 / 211 |
| Teacher Home normal | 464 / 914 | 447 / 205 |
| Teacher More normal | 264 / 449 | 142 / 143 |

54 protected API samples each: median first 341.5 -> 284 ms, median repeat 14 -> 11 ms. Guardian Children duplicate GET counts per normal and throttled visit 2 -> 0 (four visits per revision); admin Students normal both visits 2 -> 1. This supports the targeted in-flight sharing change, not a general latency claim. Guardian first normal Children now lower in this pair, contrary to previous two pairs; repeat normal stable. Admin Students first normal still slower (3812 vs 3203), repeat improved in this pair but not all prior pairs. Admin initial normal document usable 8506 -> 8757 ms, consistent with substantial dev cold cost. Candidate normal Admin Calendar first 1007ms, while normal repeat 232ms; teacher Calendar slight regression in this sample. Actual request timing, production build with trusted TLS and secure cookies, cold/warm distributions, main-thread trace and native recomposition remain open. No production SLA or p95 claim.


### Fourth original-main pair — 3b4fe0d

Run 47600278927; baseline artifact 15966496987 and candidate 15966856594. Actual checkout and identical harness SHAs independently checked in each JSON. Baseline 51/60 navigation observations, one reproduced Students -> Messages failure under throttling (30,044ms); candidate 60/60. API median first 348.5 -> 335ms, repeat 14 -> 14ms. Conditions remain separate Next dev runners, same fixture strategy and Chromium 390px. First/repeat milliseconds:

| Route / normal network | Main | Candidate |
|---|---:|---:|
| Admin Students | 3560 / 507 | 3243 / 310 |
| Admin Calendar | 1537 / 276 | 1025 / 281 |
| Admin Home | 478 / 473 | 1717 / 501 |
| Guardian Children | 1944 / 210 | 2463 / 217 |
| Guardian Calendar | 321 / 307 | 233 / 252 |
| Guardian Home | 323 / 488 | 336 / 494 |
| Teacher Calendar | 210 / 191 | 219 / 195 |
| Teacher More | 153 / 438 | 158 / 158 |

Duplicate GET per Guardian Children navigation remains 2 -> 0 on all four normal/throttled visits; Admin Students remains 2 -> 1. Guardian Children first normal visit is again slower, Admin Home first normal visit 3.59x slower in this sample. Admin cold Home initial document usable 9148 -> 9228ms. No broad speedup claim. Added separate paired production-build CI harness: fixed loopback HTTPS terminator with generated trusted root and independent DB/web leaf certificates; existing production secure-cookie checks, actual restricted runtime DB TLS, actual browser sign-in, and protected APIs retained. Local binding and HTTPS transport tests passed 4/4; actual production-mode database/Next/browser execution awaits CI. Supabase Auth remains the existing local loopback fixture service, not a public endpoint; no production traffic or deployment. 


### First verified paired production build — dda5127

Run 47605508432: exact baseline 36bd7ba7266796cd5ca765b22e24f76a0581ec41, candidate/harness dda5127902e3c25fb45171d754e552042f4c2f57 verified in all seven JSON files per artifact (15969161922 / 15969620753). Both jobs passed real production builds, two HTTPS browser sign-in/session reload tests each, three API test cases and two sets of three persona navigation tests. Both measured 60/60 navigation samples; zero uncaught browser errors. Normal and throttled Chromium at 390px. API median first 11.5 -> 15 ms, repeat 9 -> 13 ms (54 samples per revision). Sample click-to-usable milliseconds:

| Route / normal network | Main first / repeat | Candidate first / repeat |
|---|---:|---:|
| Admin Students | 874 / 51 | 195 / 837 |
| Admin Calendar | 115 / 103 | 168 / 102 |
| Admin Home | 851 / 112 | 848 / 848 |
| Guardian Children | 239 / 138 | 91 / 93 |
| Guardian Calendar | 143 / 70 | 108 / 92 |
| Guardian Home | 149 / 151 | 271 / 841 |
| Teacher Attendance | 826 / 59 | 105 / 79 |
| Teacher Calendar | 141 / 100 | 153 / 104 |
| Teacher Home | 839 / 81 | 99 / 843 |

Throttled Admin Students 896/828 -> 556/542 ms, Guardian Children 834/822 -> 850/828 ms. Initial normal Admin Home 498 -> 482 ms. Both production revisions completed all navigation; historical dead transition only observed in dev. Distinct hosted runners, one pair/two observations per route/network; no broad improvement or meaningful p95 claim. Many 820–850 ms values suggest readiness/automation timing or network pacing; additional instrumentation and repeated distributions are required. No physical-device performance claim. The production WebKit Security Back diagnostic is added after measurements to distinguish development reload behavior and must pass independently.


## Exact production comparison: 237035c versus original main

Downloaded and inspected actual artifact 15994629595 (baseline 36bd7ba7266796cd5ca765b22e24f76a0581ec41) and 15994797086 (candidate 237035c2f2e36aeb28d47a5c10402a1dfe5d4f24). Both used the same 237035c harness and isolated synthetic Next production build with verified TLS; separate hosted runners. Both completed 60/60 navigation samples and 54 API samples without reported uncaught browser errors or failed navigation.

| Metric | Baseline | Candidate |
|---|---:|---:|
| Normal navigation median | 87 ms | 129 ms |
| Throttled navigation median | 826 ms | 824.5 ms |
| Normal visible feedback proxy median | 14 ms | 13 ms |
| Throttled visible feedback proxy median | 14 ms | 14 ms |
| API first read median | 10 ms | 16.5 ms |
| API repeat read median | 9 ms | 12.5 ms |

Normal-network latency is higher in this sample, throttled median essentially unchanged. No general improvement demonstrated; no causal claim from one paired run. Navigation measures host clock plus Playwright polling, not frame-accurate physical perception. Repeated approximately 840 ms measurements require separating actual DOM readiness from polling intervals before attributing cost to application rendering. P3 remains open, including all-route cold/warm, actual render/hydration, scroll and Android performance coverage.


## Exact 50ba8ed5 paired production comparison

Actual downloaded artifacts 15998333376 (baseline 36bd7ba7) and 15998314567 (candidate 50ba8ed5), both using harness 50ba8ed5 and verified TLS. Baseline completed 51/60 navigation samples and recorded one failed admin Students → Messages transition at 30,029 ms, then stopped that role/network sequence; candidate completed 60/60 with no failed navigation or uncaught errors. The successful baseline workflow is a diagnostic result, not a fully passing baseline application. Compare only matching role/network/iteration/tab samples for latency.

| Metric | Baseline | Candidate |
|---|---:|---:|
| Matched normal median (30 each) | 118 ms | 98.5 ms |
| Matched throttled median (21 each) | 618 ms | 828 ms |
| Initial API median (18 each) | 15 ms | 11.5 ms |
| Second API median (18 each) | 13 ms | 9.5 ms |
| Third API median (18 each) | 12.5 ms | 10 ms |

The candidate is more reliable in this sample; ordinary median and API latency improved, but throttled median worsened. Many candidate samples cluster around 820–850 ms even for More with zero API requests and URL commit in 36–57 ms. This suggests polling quantization, but does not prove that the underlying route is ready sooner. Add parallel browser-monotonic frame measurements: observed active link, first unblocked DOM frame, final unblocked frame, number of blocking transitions, collection time. These remain DOM proxies, not actual paint/physical touch latency. Retain the host-clock navigation measurements, test assertions, API counts, and old baseline-comparison rules. Use the same probe on both revisions. No performance acceptance claim.


## Exact e6bf6a939f441d95dee53503b3669a4659a6bbcc paired production comparison

Performance run 47682599370, jobs 146186860637 (baseline) and 146186860344 (candidate), both successful. Downloaded artifacts 16001647076 and 16001747689: all seven JSON files per archive confirm the expected checkout (baseline 36bd7ba7266796cd5ca765b22e24f76a0581ec41, candidate e6bf6a9) and identical e6bf6a9 measurement harness. Environment: isolated synthetic QA (Next production, verified TLS), Chromium 390px. Baseline 51/60 navigation samples; Admin Students → Messages under throttling failed after 30,048 ms, remaining nine samples in that role/network sequence not attempted. Candidate 60/60, zero failed navigation; neither reports uncaught browser errors. Both have 54 API samples.

| Metric | Baseline | Candidate |
|---|---:|---:|
| Normal matched host navigation p50 (30 pairs) | 106 ms | 87 ms |
| Normal matched host navigation empirical nearest-rank p95 (30 pairs) | 846 ms | 118 ms |
| Throttled matched host navigation p50 (21 pairs) | 832 ms | 827 ms |
| Throttled matched host navigation empirical nearest-rank p95 (21 pairs) | 862 ms | 844 ms |
| Normal final-ready-frame p50 (16 valid paired observations) | 65.5 ms | 48 ms |
| Throttled final-ready-frame p50 (19 valid paired observations) | 528 ms | 528 ms |
| Normal/throttled matched visible-feedback p50 | 14 / 14 ms | 14 / 14 ms |
| API wall time p50 (54 each) | 12 ms | 9 ms |
| API wall time empirical nearest-rank p95 (54 each) | 47 ms | 31 ms |

Matched by network, role, tab and iteration; no imputation for failed or missing samples. Frame metrics are DOM-readiness proxies with incomplete normal observations, not paint/physical touch latency. Small heterogeneous samples, separate runners and historical variability preclude broad route-specific p95 guarantees or causal general-speed claims. This exact candidate demonstrates a complete measured transition set, improved normal/API sample medians, but negligible throttled median change. Both report zero long-task duration for matched navigation observations; this does not establish smooth scrolling or absence of expensive rendering elsewhere. P3 remains open for all important nested routes, real hydration/render and Android recomposition/scroll, plus repeated distributions and physical follow-up. Hosted reservation successfully prevented startup blockage on this run; historical port owner remains unproven.

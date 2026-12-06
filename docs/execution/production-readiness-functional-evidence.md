# Production readiness — runtime evidence and remaining coverage

Snapshot: tested application `2ec107e50055df3087717c533d3e27b8105e3672`. This is a historical evidence checkpoint, NOT acceptance of any later revision.

## Source inventory and coverage semantics

- P0 source manifest: 47 Next.js page files, 216 route handlers, 80 Android Kotlin production files.
- Expanded concrete API operation inventory: 281 route/method operations, matched to 281 OpenAPI operations by the AST parity test. This is contract parity, not a count of successful mutations.
- Run `node qa/readiness/source-inventory.mjs` after dependency installation. It writes source-actions.tsv with the owner-requested inventory columns and source-summary.json, in qa-artifacts/readiness. Candidate action inventory from the working tree: 1,631 web JSX/API candidates and 835 Android lexical candidates. Candidate rows explicitly remain unverified; shared source and dynamic route/role values must be resolved at runtime. CI retains the exact-checkout artifact. It is intentionally generated, not a large stale checked-in TSV.
- All existing Playwright spec files are now referenced by CI workflows or their explicit configurations (previously admin-mfa, attendance-offline, role-pages, ui-more-back were not). This is scheduled coverage, not execution evidence. Role-pages install checks now target local origin instead of published site.
- Fixture isolation: all private workflow evidence below comes from disposable local Supabase with synthetic school identities. No production mutations or physical-device distribution.

## Verified CI checkpoint

| Suite | Run / job | Passed | Failed | Interpretation |
|---|---|---:|---:|---|
| Prelaunch | [47583105044](https://github.com/ahmedmohameda7222-ship-it/Madrasty-el-arabia/actions/runs/47583105044) | 18 jobs | 0 | Build, domain, web, native, language and finance visual jobs |
| Performance | [47583105065](https://github.com/ahmedmohameda7222-ship-it/Madrasty-el-arabia/actions/runs/47583105065) | 4 jobs | 0 | Both browser integrations, static and isolated domain |
| UI remediation | [47583105076](https://github.com/ahmedmohameda7222-ship-it/Madrasty-el-arabia/actions/runs/47583105076) | 2 jobs at inspection | 0 observed | Browser fixture still running; dependent compatibility job not yet started |
| Domain acceptance | 145871862569 | 110 tests | 0 | 65 contracts, 14 school, 4 policy, 15 academics, 9 communication, 1 finance, 1 dispatcher, 1 recovery-mail |
| Communication WebKit | 145871862617 | 20 | 0 | Real fixture UI, including calendar summary retry and contextual chat |
| Family WebKit | 145871862662 | 18 | 0 | 12 locale/theme/width family workflows and 6 guided workflows |
| Chromium performance UI | 145871862364 | 36 | 0 | 10 core and 26 expanded parent/teacher scenarios |
| WebKit performance UI | 145871862651 | 36 | 0 | Same 10 core and 26 expanded scenarios |
| WebKit language | 145871862630 | 5 | 0 | Family wizard, file selection, sign-in, chat draft, permission edit |

Counts from runner logs; repeated tests across browsers are not unique functional requirements. Native visual jobs use Compose instrumentation; their synthetic rendering evidence is not physical-device acceptance.

## Cross-role workflow evidence

| ID | Roles / surface | Expected and observed evidence | Negative / integrity evidence | Outstanding |
|---|---|---|---|---|
| W01 | Admin/office; school family, children, imports | Atomic family registration, optional class, CSV preview/map/commit/reload and recoverable receipt; family WebKit 18/18 | No partial guardian creation, separated family membership never grants child access; domain school 14/14 | Complete every edit/delete/link/payer transition and native real API journey |
| W02 | Hauptadmin/delegated manager/teacher; staffing, classes and timetable | Direct teacher+class+subject provisioning, multiple assignments, existing staff assignment, dated transfer and rollover | Non-owner cannot provision admin, role scope cannot be raised, dated substitute restricted, replay no duplicate enrollment | All advanced form cases and restoration after native process restart |
| W03 | Teacher → guardian; homework/exams/evaluation/curriculum | Domain publication boundaries, teacher saves zero mark, reviewed publication, guardian result surfaces; both browser 26/26 expanded | Drafts not visible to guardian or admin, separate announcement/results, other class concealed | Activity, all curriculum and evaluation edits, cancellation and reload combinations |
| W04 | Teacher → guardian → teacher/admin; attendance/excuse | Online guardian excuse locks pupil, bulk marking skips protected row, arrival wins, approval review; UI conflict test passed both engines | Admin cannot write protected attendance or read unapproved/draft details; existing API tests | Offline browser reconciling spec newly included; installed worker navigation/reconnect still not runtime-proven |
| W05 | Finance staff → guardian; invoices/receipts/ledger | Domain issued fee and checked receipt affect one child; sibling balance unchanged; finance WebKit and native jobs green | Payer privacy, limited admin capabilities, same domain suite | All report/PDF/reversal/pause UI mutations, file downloads, native persistence |
| W06 | Parent/teacher/admin; direct communication | Atomic first message, reply/reaction, private pin/mute, unread/archive, retry and draft preservation; WebKit 20/20 | Only participants see content, idempotent retry, no admin private chat leakage | Real attachment/audio upload retry and full moderation/notification lifecycle |
| W07 | Authorized publisher → eligible recipient; calendar | Published events scoped, no change to teaching days, same month/day/class after detail, summary read retry, Today atomic, Compose leap-day selection | Guardian cannot managed view; domain calendar scope | All edit/delete/recurring and RTL/native return flows; full keyboard/device acceptance |
| W08 | Guardian; Home/Children and scoped destinations | Both browsers direct child profile, multi-child cards, single-child direct context, contextual Back; native selection regression green | Invalid child deep link concealed; revoked link immediately removes list and old URL | Every child detail's full mutation/read/reload matrix, multiple-child timetable and finance boundary |
| W09 | All roles; auth/session/language | Direct sign-in on launch, valid guardian Home launch, invalid credentials localized, recovery-mail one-use, language preserves forms and drafts | Expired session rejects private data, admin privilege requires MFA, denied role escalation | Newly wired actual MFA enrollment and all-role sign-in browser specs; logout and autofill/standalone resume full matrix |
| W10 | Admin supervisor/finance-only/invite-only | Correct work queues, class-first monitoring, safe legacy redirects, finance/invitation-only navigation | Forbidden legacy write/draft routes and limited navigation; policy tests green | Every capability combination, settings, access management lifecycle and cross-browser Back |

## Selected visual review (separate inspection, not independent approval)

Opened actual WebKit screenshots from artifact 15959137261: guardian Home long name, selected child action list, teacher attendance conflict, homework edit. All four sampled canvas pixels at (4,160) were RGB (247,248,250), matching #F7F8FA. Long identities wrap; list/action typography and card separation are visible. Some bottom actions are below the fold or partially visible beneath floating navigation during scroll; screenshots alone cannot establish reachability, rely on interaction tests and later physical-device acceptance.

Opened communication WebKit artifact 15959112668 (thread and 320px German calendar), Android communication artifact 15959217755 (German light chat), Android family artifact 15959502044 (German light confirmation). Chat composer is at lower edge without the former permanent options row, and calendar displays month grid and agenda. The calendar legend and agenda consume vertical space on 320px; no unsupported claim about keyboard, scrolling or physical performance. Android calendar selectable-without-summary instrumentation is present in the artifact. No device claim.

## Acceptance category review

| Category | Verified subset | Remaining risk / state |
|---|---|---|
| Functional completeness | W01–W10 subsets | Partial: action-level inventory not fully executed |
| API integration | 281/281 path/method parity; 110 domain/contract cases | Partial: not every operation exercised |
| Data integrity | Family atomicity, protected attendance, replay, finance sibling balance | Partial: all mutation/reload combinations |
| Authentication/authorization | Role scope, expiration, recovery, limited staff and child visibility | Partial: additional browser MFA/role tests now scheduled |
| Workflow completeness | Cross-role core journeys above | Partial: native real API and comprehensive UI action coverage |
| Navigation | Direct child, legacy routes, contextual child/calendar return, no-op history | Partial: all Back and draft/scroll combinations |
| Performance | Actual 54 API and 30 navigation samples per browser; no uncaught errors | Partial: original-main paired evidence and throttled run pending |
| Mobile interaction | Parent/teacher screenshots and browser interactions; Compose instrumentation | Partial: keyboard, gesture and safe-area physical checks deferred |
| Accessibility | Touch targets, selection semantics and contrast subset | Partial: all controls, assistive tech, full large-text matrix |
| Localization | Arabic/German browser and native language suites | Partial: all screens and rare error states |
| Offline resilience | VM fallback regressions; scoped attendance conflict online | Partial: actual installed service-worker browser navigation test upload blocked; existing reconnect test scheduled |
| Regression coverage | Listed exact-head CI and new regressions | Partial: final HEAD and full UI/compatibility run pending |

No subjective completion percentage. No phase accepted solely from compilation, screenshots, or an earlier green SHA.


## Exact 2cdebb93 continuation checkpoint

Prelaunch 47594412162: 18/18 jobs reported successful; UI remediation 47594412126: 4/4; performance 47594412139: 5/7. Browser integration logs independently inspected: WebKit core 21/23 and expanded 27/27; Chromium core 23/23, MFA/offline 3/4 and expanded 27/27. Failed tests named in ledger; no all-green claim. Artifact 15964955023 independently inspected: 81/81 read-only route observations, 27 normalized page file patterns, 48 normalized protected GET operations, 678 visible control sightings, 290 GET responses all HTTP 200. No blocking loading/error states reported; empty states present in fixtures. Child profile scope checks included for both authorized children. Source inventory rows reconciled as observations, not acceptance. Missing artifact coverage includes nested Home work queues/tasks, admin attendance/history, bank, broadcasts, events, issue/payment forms, message reports, stop reviews, student import, invitations, public/auth/deep-link pages. Some are covered by prior independent suites; all still require action-specific evidence. New traversal follows visible nested protected links without replacing the initial child-context inventory. Native authenticated API journeys, additional roles, both languages, lifecycle and accessibility remain separate gates.


## Exact 3b4fe0d continuation checkpoint

Prelaunch 47600278868 18/18, UI remediation 47600278826 4/4, performance 47600278927 5/7. Chromium job 145926659241: 23/23 core, 4/4 offline/MFA, 27/27 expanded; real installed worker Home/attendance/reconnect assertions now passed and strengthened prehydration admin finance disclosure/invoice API journey passed. WebKit job 145926659293: 22/23 core, 27/27 expanded; admin finance regression passed; Arabic Security Back remained the only core failure, snapshot after timeout again showed correct More destination. Read-only route job 145926659106: 29 admin and 19 teacher complete, 35 guardian complete plus one interrupted, artifact 15966597729. Nested page observations include admin Home tasks, queue detail, attendance, broadcast, invoice issuing, bank, import, and teacher attendance history. No additional actions declared accepted. New explicit production HTTPS session spec will verify real browser sign-in, secure host cookies, role and reload; it has not yet run.


## Exact dda5127 runtime continuation

Prelaunch 18/18; domain regression and both production comparison jobs successful. WebKit core 26/27, expanded 27/27; same direct Security Back cancelled. Role artifact 15969046947 completed all 90 discovered routes: admin 28/29, teacher 19/19, guardian 42/42, zero pending. Failure admin Home attendance shortcut -> streamed class-monitor redirect; final snapshot showed actual oversight heading and loading state, not a blocking application exception. Source independently proves date discarded by redirect. Added date-preserving canonical redirect, class monitor date filter/default year and clear action; exact real approved-record regression and corrected final-route audit pending CI. These route observations enumerate controls but do not execute all actions.


## Exact 237035c and 78cc4b5 evidence

- Downloaded and parsed source inventory 15995440150 on 237035c: 47 page files, 466 web and 81 Android production source files; 1,635 web and 835 native lexical action candidates. These are not verified action counts.
- Downloaded route inventory 15994749871 on 237035c: admin 29/29, teacher 19/19, guardian 42/42, zero pending/failed; 747 control sightings and 334 successful API responses. The observation audit is read-only and does not prove that the controls have been exercised or that every intended route is discoverable.
- Exact 78cc4b5 native authenticated job 146158012846: 4/4 actual local HTTPS Auth, Compose and API journeys passed, including German login failure/success, child report navigation and logout; encrypted refresh restore and concealed child scope; teacher/dual-persona switch; root/delegated real TOTP and distinct staff management authority. Native mutations across attendance, academics, finance, calendar and communication still need dedicated end-to-end coverage. No physical-device acceptance claim.


## Exact e6bf6a939f441d95dee53503b3669a4659a6bbcc — runtime verification

| Gate | Actual evidence |
|---|---|
| Prelaunch | 47682599439, 19/19 jobs successful |
| Native authenticated | 146186860438; downloaded XML artifact 16001758620, 6/6, zero failures/errors/skips |
| 320dp native instrumentation | 146186860675; downloaded XML artifact 16002181191, 32/32, zero failures/errors/skips; exact clipboard-content and system Back tests passed |
| Family browsers | Chromium 146186860881 and WebKit 146186860860, each 30/30; actual file selection/upload/mapping/review/commit/reload and guided assignment readback retained |
| Production comparison | 146186860344 / 146186860637, actual HTTPS production build and restricted DB TLS; see performance |
| Performance workflow | 47682599370, 9/9 jobs successful |
| Role route observations | 146186860745, downloaded artifact 16002500341, 90/90, 747 control sightings and 337 API responses; no failed/pending route |
| UI remediation | 47682599329, two successful jobs at inspection, browser-fixture still active; no complete success claim |

The six XML test cases are germanLoginChildReportBackAndLogoutUseRealApis, encryptedRestoreAndConcealedChildScope, teacherAndDualPersonaUseActualScopedSessions, rootAndDelegatedAdminRequireRealMfaAndDifferentManagementAuthority, nativeAttendanceExcuseAndApprovalPersistAcrossRoles and supervisorAttendanceShowsOnlyApprovedRecordsAndNoPrivateActions. The latter covers published-only academic class/student supervision as well as approved-only attendance, draft/private-action exclusion and Back. These are isolated actual integration results, not a physical-device or all-native-action acceptance.

New student-to-guardian contextual Back and cross-role approval/cancellation/revocation regression is pending runtime on the subsequent revision. Existing all-role observation counts remain read-only coverage. W01–W10 remain partially accepted; native finance/media/calendar mutations, full per-action API evidence, broad localization/accessibility/conflict checks and the final exact-head gate remain open.

## Exact 12763c1a6bf2800670a6eb9351adff6e95f9a018 — verified relationship workflow
- Chromium 146195869740 and WebKit 146195869922: 31/31 each. The newly added synthetic family relationship workflow navigated into the student and guardian relationship, approved via actual POST, verified the persisted revision and guardian access, cancelled a revocation without mutation, revoked through the actual API, revalidated guardian concealment on focus and reload, and returned through student and family contexts with independent directory filters preserved. Artifacts 16002363270 and 16002294674. No blanket acceptance of all family controls.
- Native private-media API coverage added in the subsequent revision, not yet verified. Source-confirmed upload retry correction requires exact-head runtime verification; actual device capture/playback and processing-fault UI acceptance remain open.

## Exact 809d8cd57e3b474afe15d98f0aa22707547a4b8c
Prelaunch 47687361989: 18/19 jobs successful. Native job 146201846304: seven tests executed, six passed, one failed (artifact 16003138743). New finance journey reached actual delegated MFA, native payment validation and real persisted EUR 17.00 partial receipt/balance, fresh payer invoice readback. Test stopped on incorrect equality of staff and payer receipt IDs (line 465); scope-specific IDs are intentionally distinct. Full receipt-payer UI/negative scope acceptance remains pending correction. Private-media API test did not run after the instrumented failure; do not claim passed. Subsequent revision fixes the scoped assertion, independently executes both gates, and adds a real native calendar draft exit/publication scenario. Physical testing and full action-level coverage remain open.

# 73-item owner audit remediation — checkpoint 1 (2026-12-30)

**Not release-ready.** This is an unmerged, code-level candidate checkpoint, not a completed audit or a claim that the 73 findings are resolved. Source requirement: owner-provided 36 workflow and 37 UI findings, base `9e838623c0782c2822d56ea17107a37fc4dc5a3d`. Protected Native UI V3 design remains intact; no API/auth/authorization/business/DB change or live action. Existing menu capability check reused for posting shortcut. Existing financial posting and verification contracts unchanged.

## Exact evidence

- Integrated source before this documentation commit: `735cb6d27fed238534da2d5341a4bc4c9c78478f`, tree `348a3f89c5960711979a7807f91cb44f367b6cbd`, 44 changed files.
- Integrated exact-source checks: `pnpm check:types` passed (contracts and Web). `node --import tsx --test` on 9 focused test files: 25 passed, zero failed/skipped. Includes real pure-rule tests and source assertions, not 25 browser transactions. `git diff --check` passed.
- Compared intended changed-file set with 56 protected paths from the existing registry: zero intersections; zero edits to frozen design documents. The historical full protected-integrity script requires non-shallow historical git refs, not run here.
- Synthetic isolated authenticated fixture browser suite unavailable on this executor (no Docker/Supabase GoTrue/storage stack). Browser acceptance cases authored/updated, not executed. Native Android compile/targetSdk 37, cached SDK only 35; actual Android build, emulator, physical iPhone and Android acceptance not executed. No visual before/after fabricated. All affected scenarios await actual rendered and native acceptance.
- Independent source backups: attendance/admissions `a67e28c11d2254cff93eb8aaaae0491c29c7ab7c`; academics/comms `932f2edf4026d44d25e3de9b2ea9132ce468f11d`. Both integrated by exact base-to-candidate diffs and no conflicts.
- W07 intentionally replaces prior all-children default *only* for the child-profile entry as requested in new audit. General finance remains unscoped by default; explicit switch to all authorized children preserved. This changes previous journey assertion, not frozen files, permissions or invoice visibility.
- W13, W09/W10 and W27 contract dependencies must be decided without inventing fields/authority. Independent compatible work should continue.

## Checkpoint 2 update

- W06: direct selected-child absence, homework, examinations and finance shortcuts on Web/Android; stale scope disabled, updates below actions. Existing child-profile back context remains on Web; full W32 source return and actual child summaries are still open.
- W17: up to two confirmed positive category highlights link directly to the existing date-scoped queue. General Tasks remains; automatic single-target resolution and full rendered acceptance remain open.
- W28: both localized forms now explicitly send a request requiring school approval and distinguish current fee from later verified decision. No financial or enrollment rule change.
- Exact candidate local checks: 28/28 focused source and pure tests; both contracts/Web TypeScript; actual production-mode `pnpm build:web` compiled and exited 0; `python qa/static-identity-presentation.py` 1091/1091. Two obsolete source strings were updated to assert explicit durable pre-send network/error guard and new subject grouping/assessment priority, preserving existing other assertions. The 25/25 earlier count is a prior checkpoint, not added to these 28.
- Android build, actual isolated authenticated browser/device/visual acceptance remain pending; not production-ready.

## Checkpoint 3 update

- W18/W36/U19/U22: filter and directory states now distinguish loading, error, filtered empty and confirmed unfiltered empty; explicit clear/recovery and authorized first-family entry. Group browser regression authored, not executed; native scoped summary error wording aligned.
- W34: multi-persona home displays the verified active role; single-persona home and existing role switch untouched.
- Exact checkpoint 3 source/pure verification: 30/30 focused tests, both contracts/Web TypeScript and 1091/1091 full static source predicates. Production build passed for directory slice before W34 addition; final W34-inclusive build pending. No device or authenticated rendered acceptance claimed.
- Matrix: 17 W and 8 U PARTIAL; remaining 48 OPEN/contract dependency. Zero fully accepted. No merge/deploy or live writes.

## Checkpoint 4 update

- W32: four authorized guardian Home shortcuts now record a strict internal home origin; no arbitrary return URL and no change to protected contextual-back sanitizer. Existing nested invoice and academic back ownership retained. Native existing stack source inspected, device acceptance unexecuted. Browser fixture now explicitly tests Finance→Home preserving the child.
- W35/U32: Profile discard choice labels distinguish keeping the draft vs discarding on both Web and Android; existing native shared helper safe focus and guarded mutation unchanged. Browser/native fixture expectations updated, not executed.
- 33/33 cumulative focused source/pure checks, contracts/Web TypeScript and 1091/1091 predicates pass. Production build passed at W32 including W34; refreshed W35-inclusive build pending. 19 W and 9 U PARTIAL; remaining 45 OPEN/dependency. No fully accepted issues, release, or live writes.

## Checkpoint 5 integrated update

- W33/U21: profile save known-offline preflight and unconfirmed response error preserve visible inputs; existing exact-payload idempotency reuse unchanged. Android validates the authoritative positive safe integer revision before success and partitions the attempt map by session actor. No offline generic finance queue and no unverified save claims.
- Directory pass 2 (`84606195575dafc3fe758fd4cc320a78d517c4cb`) exact checkpoint-3 base diff: W03/W13/W15/W16/W19/U14. Existing authority/data contracts retained, multi-error import extension still open.
- Academics pass 2 (`599cac3baabc739d175b8563735758fa1d7d44d1`) exact checkpoint-3 base diff: W09/W10/W11. No fabricated attachment, schedule or submission state; no atomic completion workflow assumed.
- Combined exact source/pure verification 44/44, contracts/Web TypeScript and full 1091/1091 source predicates. Stronger native receipt predicate requires validated receipt before save snackbar. Production build to be rerun on combined tree; authenticated browser/native/device acceptance still pending. No main/merge/deployment/live writes.
- Matrix: 28 W and 10 U PARTIAL; remaining 35 OPEN/dependency. Zero fully accepted.

## Checkpoint 6 integrated update

- Finance pass 3 (`05bb1b47440d746b4e2e48a3359d2f4e9effb401`) exact pass-2 diff: W29/U17/U21 selected cash period, actual existing receipt route and verified-record confirmation. No bank opening/closing contract invented.
- Academics pass 3 (`7e56c48eacf764147bf6bbcda89cae2981308d36`) exact pass-2 diff: W20/W24 truthful authorized queue and timetable/calendar context. No fake count/status or permission expansion.
- Combined exact source/pure verification 48/48; both contracts/Web TypeScript and full 1091/1091 predicates pass. Reconciliation predicate preserves original sectors and adds explicit authorized receipt callback. Actual production-mode `pnpm build:web` compiled and exited 0 on the combined code; authenticated fixtures, Android build/device and visual acceptance remain outstanding. No main/merge/publish/deploy or live writes.
- Matrix: 31 W and 11 U PARTIAL; remaining 31 OPEN/dependency. Zero fully accepted.

## Checkpoint 7 integrated update

- Exact independent academic/comms pass 4 (`6f9d655d34e3db23be5aef7aca66d94f278573ea`) and directory pass 4/5 including native compile fix (`d2b94977a845b500b3c1e39b330543417466bb2f`) integrated from exact checkpoint 6. Source/pure tests combined 65/65; TypeScript first caught malformed attendance JSX and was corrected, then contracts/Web TypeScript and 1091/1091 predicates pass. Production build/runtime on checkpoint 7 pending.
- W31/U30/U16/U07: role-specific guide, first-entry invitation guidance, sign-in duplicate submit guard, teacher More grouping. No authority, redirect, identity contract or protected file modifications. Existing route inventory unchanged.
- Actual hosted SDK37 checkpoint6 run `52818961760` failed Kotlin compilation, `FamiliesScreen.kt` composable localization in coroutine; fixed by hoisting localized message before LaunchedEffect and keying the effect. Do not claim native build passed until exact checkpoint7 rerun.
- Actual hosted browser checkpoint6 run `52818266829` isolated local Supabase + browser installation and health check passed; no browser scenario executed because unsupported Playwright CLI flag in temporary workflow. Corrected QA-only temporary branch rerun `52819419402` pending; not on candidate release tree. No remote production data access, no merge/deploy/publish/main changes.
- Matrix: 36 W and 20 U PARTIAL; remaining 17 OPEN/dependency. No fully accepted issues; further shared UI and authenticated runtime acceptance underway.

## Checkpoint 8 integrated update

- Exact measured shared UI patch `3fe415b2647d6e99e40432c5aeae343ad1dc718d`, patch SHA256 `563072cb573605b3c41ab4e720f6134c1ec241601eb26f73c4c81a1f97ba5b80`: real Chromium RED→GREEN action label overflow, Arabic fallback diacritic loss, unread badge text scaling. Integrated and independently reran 32 actual standalone rendered NativeControls combinations at 200% (4 widths × 2 locales × 2 themes × 2 platform adapters), including 9 contrast pairs, busy, search clear focus, dialog/choice, badge and avatar checks. Detailed `docs/execution/owner-audit-shared-primitives-20261230.md`. This is not authenticated device UI acceptance.
- Actual production-build public sign-in loopback browser 12/12 scenarios (320/390/1366; Arabic/German; light/dark); HTTP200, zero horizontal overflow, two fields, visible logo, functional password visibility, localized first-use guidance, zero external requests and writes. Reproducible `qa/public-sign-in-rendered.test.ts`; evidence ZIP library `libfile_398de8e495ac8191bed194bab50073e0`, SHA256 `82f36a260c623a57de34a5d019c2a4ee7c999263af87877a450632173a5d509d`. Inspected Arabic 320 and German dark 1366 captures. No actual login attempted.
- Hosted checkpoint6 authenticated browser run 52819419402: Chromium 8/10 passed; WebKit 5/10 passed, 3 incorrect adapter harness settings. Both engines failed attendance Save geometry and conflict flow: task shell hides nav while editing, stale test expected visible nav, and explicit roster refresh disabled if drafts existed. Integrated `432a4f7073364b9b64eb40898fc5312e62771863` exact repair: same-roster refresh retains drafts/in-flight, pending and confirmation blocked; viewport geometry/trial action and post-approval nav assertions; no timeout increase. Corrected adapter and exact checkpoint8 rerun required.
- Hosted checkpoint7 native run 52820420353 compile + 25/25 JUnit, actual debug app and androidTest APK assembled unchanged SDK37, job 163504474286 passed. Native authenticated emulator fixture lanes running; first lane guardian-payment-receipt failed pre-instrumentation cold auth-config setup timeout (job 163507076902), not a product assertion; correction and retest pending. Checkpoint8 edits are Web/tests/docs only, native code remains exact checkpoint7. No physical device acceptance claim.
- Combined 69/69 source/pure checks, contracts/Web TypeScript and 1091/1091 full predicates pass; explicit refresh predicate retains protected draft and scope guard. Actual production-mode Web build rerun after final attendance repair compiled and exited 0. Actual responsive/keyboard, tablet/desktop selected-child and header/nav browser fixture authored to test exact existing semantics. New design assets not invented; frozen artwork/icon manifest retained.
- Entire 73-row matrix reviewed: 36 W + 32 U partial and 5 U existing design/capability reviewed; 0 unreviewed. No fully accepted issues yet. Authenticated/physical acceptance, remaining contract and visual residuals explicit. No main/merge/publish/deploy/live writes.

## Checkpoint 9 QA setup correction

- Hosted checkpoint7 native SDK37 compile/JVM/debug and test APK succeeded. Four authenticated lanes then hit the same cold loopback TLS `/api/v1/auth/config` 5-second setup deadline before fixture seeding/instrumentation, despite health HTTP200 and eventual config response. These are harness failures, not product assertion results.
- QA-only runner changes a single cold config setup HTTP read to bounded 60 seconds and adds diagnostics; exact HTTP200 and isolated expected provider URL/key are still asserted. No authentication/product timeout, backend configuration, fixture authority, instrumentation deadlines, or app code changed. RED→GREEN source guard, runner syntax and selection checks pass; exact native retest required.
- Browser workflow temporary branch commit `26d52b384bfc1eec53a3d88d60d503acb696ed88` checks out checkpoint8 exact source/tree; all 4 adapter flags plus attendance editor profile mapped by browser. Additional desktop/More/header/nav fixture scenarios queued. No QA workflow changes in actual candidate tree; no publishing, deployment or main change.

## Checkpoint 10 integrated browser repair

- Exact checkpoint8 real authenticated local fixture browser run `52822596793`: Chromium 20/23, WebKit 21/23. Both passed guardian scope/home-back, profile discard, invoice review, homework creation retry and responsive layout checks; WebKit passed the class-selector scenario, Chromium exposed an invalid forced stacking assertion. Both engines failed guardian More stale labels and attendance conflict, with the latter WebKit losing DOM attachment during repeated refresh. Chromium actual failure artifacts retained (artifact 18270338167, SHA256 `a0dfc4b95d5a382986eec226f8def14cbfb515706374f7f6fb49182ae2790d8f`).
- Exact repair `71a569f518eb860fde42bc24a569800db0dca552` keeps only previously authorized identical actor/session/persona/class/day/sheet SSE transport alive during background read; immediately clears on lost scope or closed sheet; never authorizes private detail or writes. UI active task context remains stable. Source/pure regression cases exercise repeated refresh, scope change and explicit revocation. Test validates nonoverlap and ≥44px links, full class label width, and trial clicks rather than forcing valid two-column layouts to stack. Actual rerun pending.
- More fixture now asserts actual App-Einstellungen heading and App-Sprache combobox and exercises teacher grouping in both languages; authenticated guide hide/reload/reopen fixture added. Not counted as passed until runner executes.
- Exact checkpoint9 Android hosted SDK37 compile/JUnit/debug app+test APK GREEN, 25/25 JUnit, job 163512886905 [run 52822903767](https://github.com/ahmedmohameda7222-ship-it/Madrasty-el-arabia/actions/runs/52822903767). Seven authenticated emulator scenarios still running. All seven checkpoint7 runs had the identical pre-instrumentation setup timeout; no product assertion results there.
- Precise remaining server-owned contract proposals and acceptance criteria: [contract residuals](./owner-audit-contract-residuals-20261230.md). Existing contract fields independently checked; no invented states or backend changes. All 73 reviewed, 68 partial / 5 retained reviewed. No release authorization or full acceptance claimed.

## All 73 issue states

Status PARTIAL means targeted code or measured evidence exists, not full acceptance. REVIEWED means existing design/capability specifically verified or inspected and retained; outstanding visual/device/contract acceptance is explicit. OPEN would mean unreviewed or not yet addressed.

| ID | Owner audit topic | Current checkpoint |
|---|---|---|
| U01 | ترتيب الاهتمام | PARTIAL — Dashboard action hierarchy, compact roster tally and direct review focus improved; full screen-by-screen visual hierarchy remains pending. Runtime acceptance pending. |
| U02 | نظام التصميم | PARTIAL — Existing semantic tokens and NativeControls reused; 32 rendered primitive combinations validate actual shared colors/hit geometry and nine contrast pairs; no layout rewrite. Feature-wide acceptance pending. |
| U03 | الخطوط | PARTIAL — Fixed measured 200% long German action-label overflow (456px label inside 288px control); shared control wraps without reducing hit target. Actual 32 primitive cases pass. |
| U04 | الألوان | PARTIAL — Approved semantic status/brand tokens preserved; nine measured contrast pairs across two themes pass. Feature-wide status screenshots pending. |
| U05 | البطاقات | PARTIAL — Profile metadata side-by-side with existing frozen 80dp avatar, no added duplicate frames. Broader card system visual audit pending. Runtime acceptance pending. |
| U06 | المسافات | PARTIAL — Roster compact tally, inline identity and filter count, open arrival detail retained under filtering; full 30-row and responsive visual proof outstanding. Runtime acceptance pending. |
| U07 | الأزرار | PARTIAL — Invoice primary permitted Record Payment near balance, no-op profile saves disabled, duplicate pre-render sign-in submit guarded; full shared button audit pending. Runtime acceptance pending. |
| U08 | رأس الصفحة | REVIEWED — Existing contextual Back hides brand on compact detail, account contains language/settings and task root owns actions. Source predicate pass and actual public sign-in captures; new authenticated width/keyboard fixture pending. No redundant redesign. |
| U09 | التنقل السفلي | PARTIAL — Unread 99+ badge now scales from equivalent rem values; measured at 200% with no clipping and existing aria-describedby preserved. Authenticated nav width fixture authored. |
| U10 | لوحة الإدارة | PARTIAL — dashboard quick action priority improved, not full dashboard redesign or visual acceptance. |
| U11 | لوحة المدرس | PARTIAL — current lesson and overlapping choices; full teacher dashboard design review pending. |
| U12 | لوحة الأسرة | PARTIAL — selected-child actions moved above updates; no fabricated status, full visual acceptance and design remain open. |
| U13 | تصميم الكشف | PARTIAL — Roster search by confirmed name/number, unmarked/absent filters, open arrival detail pinned, full-roster approval/write scope explicit. Real checkpoint6 Save geometry test assumed absent task nav; corrected actual viewport/approval acceptance with trial clicks. Exact retest pending. |
| U14 | تصميم الملف | PARTIAL — Profile compact header metadata, actual confirmed status/ID/class; profile no-op saves prevented; unified tabs/desktop side preview remains open. Runtime acceptance pending. |
| U15 | النماذج | PARTIAL — Essential fields first, explicit optional admission details, localized native class ordering; further form field/keyboard acceptance pending. Runtime acceptance pending. |
| U16 | القوائم والمزيد | PARTIAL — Teacher More groups homework/grading/exams/evaluations separately from class/report, exact existing routes/rights retained on both clients. Runtime acceptance pending. |
| U17 | تصميم المالية | PARTIAL — Confirmed cash period and signed amounts; invoice list shows actual due/date, paid/remaining/total, primary permitted payment action. Full payment and receipt acceptance pending. Runtime acceptance pending. |
| U18 | تصميم المحادثة | PARTIAL — Empty inbox direct action and truthful office/system source badges, no guessed participant role; full media composer/IME runtime acceptance pending. Runtime acceptance pending. |
| U19 | شكل الحالة الفارغة | PARTIAL — Directory/group filtered and confirmed-empty precise recovery; native secondary picker only shows empty after confirmed class/data query. Runtime acceptance pending. |
| U20 | التحميل | PARTIAL — Native secondary family picker distinguishes class lookup loading from error/forbidden/confirmed empty; no fake zeros. Full shared skeleton audit pending. Runtime acceptance pending. |
| U21 | النجاح | PARTIAL — Profile verified receipt and confirmed server-returned name; verified cash entry and invoice preview, precise invoice cancellation identity. Full success feedback parity pending. Runtime acceptance pending. |
| U22 | الخطأ | PARTIAL — Scoped summary/read error and native secondary picker distinguishes loader/error/forbidden/empty with retry; integrated native compile fix hoists composable localization outside coroutine. Runtime acceptance pending. |
| U23 | الأيقونات | REVIEWED — Existing Icon/AccountIcon and Compose drawable library retained; common controls and decorative semantics verified in actual primitive fixture. All feature-specific icon labels need authenticated visual acceptance. |
| U24 | الصور الشخصية | PARTIAL — Actual unsupported Intl.Segmenter fallback stripped Arabic combining mark; corrected and measured deterministic initials, preserved existing 40/48/80 sizes and no unauthorized images. |
| U25 | شارات الحالة | PARTIAL — Actual publication status text/icon and semantic success token; exam/evaluation state clarity. Cross-app badge family pending. Runtime acceptance pending. |
| U26 | نوافذ الاختيار | PARTIAL — Existing bottom-sheet/dialog and focus behavior exercised in actual shared fixture, search clear returns focus and dialog opens/closes. OS keyboard and feature-specific overlay runtime outstanding. |
| U27 | الحركة | PARTIAL — Existing reduced-motion behavior actual shared fixture verified 0s transition; action busy disables duplicate input. Actual feature motion timing/physical screen-reader acceptance pending. |
| U28 | هوية المدرسة | REVIEWED — Approved school seal and role-specific notebook identity retained, valid assets; 12 real sign-in snapshots confirm logo visible. New decorative branding was not invented; role-specific visual review pending. |
| U29 | الرسومات | REVIEWED — Three distinct original role-specific notebook SVGs and native PNGs verified exact sizes and decorative role; no unauthorized artwork redesign. Context illustrations beyond frozen design remain a visual/product design residual. |
| U30 | الدخول والترحيب | PARTIAL — Actual production public sign-in 12 combinations 320/390/1366 × Arabic/German × light/dark all HTTP200, zero overflow, real logo, fields and password visibility. Invitation guidance and optional role-specific Home guide; account invitation acceptance still pending. |
| U31 | أيقونة التطبيق وشاشة البدء | REVIEWED — PWA manifest icon PNG dimensions 192/512 and Apple 180, native seal 192 verified; public logo renders in all 12 cases. Native manifest/frozen launch identity unchanged, physical install/splash visual acceptance pending. |
| U32 | لغة الواجهة | PARTIAL — Profile discard language harmonized Arabic/German; app-wide vocabulary inventory pending. Runtime acceptance pending. |
| U33 | الكمبيوتر | PARTIAL — Actual shared long German action reflow fixed at narrow and desktop sizes; existing 960px sidebar preserved; expanded responsive actual authenticated desktop fixture to 1366px and selected-child behavior. |
| U34 | التابلت | PARTIAL — Existing native width >=600dp rail and Web adaptive layout verified source; 768px primitive render passes; added authenticated width/rotation tests, actual tablet fixture pending. |
| U35 | الوضع الداكن | PARTIAL — Actual dark/light rendered sign-in and 32 shared combinations pass contrast/reflow; frozen color tokens unchanged. Full authenticated dark feature screenshots pending. |
| U36 | العربية والألمانية | PARTIAL — Arabic combining-mark initials fixed and long German action wrapping verified at 200%; 12 public actual Arabic/German RTL/LTR cases pass. Full mixed-data screens pending. |
| U37 | الوصول | PARTIAL — 32 real shared 200% Chromium cases verify 44/48px controls, non-clipped text, contrast, keyboard focus/search clear, busy state and reduced motion. Authenticated responsive keyboard/physical screen reader tests outstanding. |
| W01 | تسجيل الحضور | PARTIAL — Sole confirmed authorized class selection, roster current-scope controls and explicit dirty same-roster refresh preserving drafts/revisions. Hosted checkpoint6 two attendance scenarios failed; revised actual component/test trace and exact checkpoint8 rerun pending. |
| W02 | الحصة الحالية | PARTIAL — running-before-upcoming, inclusive start/exclusive end and simultaneous choices; web/native row action. Seven pure minute cases and source check. |
| W03 | إضافة طالب وأسرة | PARTIAL — Sole active year default in family wizard both clients without overriding manual/explicit; full two-step redesign remains open. Runtime acceptance pending. |
| W04 | بعد التسجيل | PARTIAL — creation receipt displays server-returned children before explicit navigation; no automatic invitation. Browser test authored. |
| W05 | تسجيل دفعة | PARTIAL — existing authorized open-invoice flow surfaced directly on Home, includes existing student/name/payer search; actual receipt/retry loop still awaiting isolated per-case test. |
| W06 | نظرة الأسرة | PARTIAL — explicit authorized selected-child absence/homework/exam/finance shortcuts and content order. Real child status/count summaries, Home Back restoration and fixture validation open. |
| W07 | نطاق رسوم الأبناء | PARTIAL — profile entry forwards distinct view student and returnChild; native callback forwards child ID; new scope assertions for child-specific amounts and authorized all-child switch. No live fixture run. |
| W08 | إجراءات الإدارة | PARTIAL — moves existing quick actions before dashboard metrics on both surfaces; adds capability-gated payment shortcut. Full visual geometry not rendered. |
| W09 | إضافة واجب | PARTIAL — Validated same-offering Teaching→Homework direct entry and confirmed school-day/next planned date suggestion; attachment/scheduled publish contract absent. Runtime acceptance pending. |
| W10 | التصحيح | PARTIAL — Save & next only advances to eligible later loaded unassessed pupil after verified receipt plus refreshed roster; no invented submission/attachment contract. Runtime acceptance pending. |
| W11 | ما تم شرحه والأنشطة | PARTIAL — Actual contextual Teaching→Homework action; atomic finish-lesson transaction and complete activity workflow not implemented. Runtime acceptance pending. |
| W12 | تقديم عذر | PARTIAL — explicit offline send feedback and durable attempt gating; no live/authenticated simulation. |
| W13 | الاستيراد | PARTIAL — Import distinguishes unique external key from optional known internal number and reveals every unassigned column; multi-error preview/export/first five rows remain contract dependencies. Runtime acceptance pending. |
| W14 | نقل طالب | PARTIAL — existing class link and sole confirmed active year preselection; transfer outcome and permissions acceptance pending. |
| W15 | إعداد المدرس | PARTIAL — Stale selected class cannot silently disappear from account provision: explicit reselect or intentionally choose none; native guard retained. Runtime acceptance pending. |
| W16 | إصدار الشهر | PARTIAL — Reviewed invoice preview groups actual outcomes and totals ready rows only; existing financial submit guards unchanged. Runtime acceptance pending. |
| W17 | قائمة المهام | PARTIAL — direct positive category/date links in both Home heroes; general Tasks preserved. Single-target shortcut and real fixture click-through open. |
| W18 | البحث عن الطلاب | PARTIAL — Directory search now distinguishes unsettled query/loading from confirmed empty/error; stale selection disabled; clear filters returns focus. Runtime acceptance pending. |
| W19 | ملف الطالب | PARTIAL — Web profile header shows confirmed status, ID and current class without duplication; Native status and unknown class separate, frozen avatar geometry retained. Runtime acceptance pending. |
| W20 | متابعة النواقص | PARTIAL — Confirmed schoolwide pending attendance queue count/date and actual review route Web/Android; stale/unknown data remains distinct. Per-class/pupil exact missing and no-lesson states not available from contract. Runtime acceptance pending. |
| W21 | بدء التواصل | PARTIAL — direct Start Conversation CTA on confirmed unfiltered empty inbox; source checks pass, actual fixture scenario authored. |
| W22 | النشر | PARTIAL — Publication receipt exact ID opens verified sent history on Web/Android; publication versus delivery status distinguished; unavailable history explicit. Broadcast schedule/reply/attachment contract residuals. Runtime acceptance pending. |
| W23 | روابط الإشعارات | PARTIAL — Authenticated route resolution for notification targets including scoped child/date; generic safe resource missing/forbidden recovery. Existing native authenticated resolution preserved; signed-out replay acceptance pending. Runtime acceptance pending. |
| W24 | الجدول والتقويم | PARTIAL — Localized distinction between weekly timetable (lessons/times/classes) and school calendar (days/holidays/exceptions); full cross-view route and device acceptance open. Runtime acceptance pending. |
| W25 | الاختبارات والتقييمات | PARTIAL — Exam/evaluation/gradebook contextual distinctions and explicit zero versus missing; full exam workflow/device acceptance pending. Runtime acceptance pending. |
| W26 | التقرير الأكاديمي | PARTIAL — authoritative current school-year-to-date default, user explicit/manual priority. Pure test passed; actual fixture scenario pending. |
| W27 | واجبات ولي الأمر | PARTIAL — earliest-due unassessed before assessed, zero retained. Submission state not fabricated; unavailable in current contract. |
| W28 | التوقف المؤقت | PARTIAL — truthful request labels, approval requirement and distinct fee implications in Arabic/German; actual two-month fixture acceptance pending. |
| W29 | الخزنة والبنك | PARTIAL — Selected cash period and separate ledger account filtering on Web; native opening/closing/refund/correction summary and existing receipt link. No fabricated bank balance or source reference. Runtime acceptance pending. |
| W30 | الصور والصوت | PARTIAL — Upload/check/retry stages, text fallback for denied microphone and frozen media transfer untouched; exact native upload phase callback remains frozen-contract dependency. Runtime acceptance pending. |
| W31 | أول استخدام | PARTIAL — Role-specific, dismissible/reopenable first-use guide after authorized primary dashboard in both clients; only hashed account+role preference persisted, no route interception or private records. Invitation scenario fixture pending. Runtime acceptance pending. |
| W32 | الرجوع | PARTIAL — Direct confirmed guardian Home child shortcuts return to Home, retain authorized remembered child, and do not override existing nested detail back chains; browser scenario authored. Full navigation audit remains pending. Runtime acceptance pending. |
| W33 | انقطاع الشبكة | PARTIAL — Profile blocks known-offline attempt, retains input when receipt unconfirmed, Native verifies positive safe integer revision before success; scoped attempt key. Full cross-app offline workflows remain open. Runtime acceptance pending. |
| W34 | تبديل الدور | PARTIAL — Multi-persona Web/Android home explicitly displays the current verified role; existing confirmation switch retained. Runtime acceptance pending. |
| W35 | تأكيد القرارات | PARTIAL — Profile discard labels explicitly continue editing versus discard changes in both locales; existing safe focus, pending/write guard and native shared helper retained. Runtime acceptance pending. |
| W36 | التصرف عند الفراغ | PARTIAL — Confirmed empty root directory/group offers authorized first-family CTA; filtered empty has explicit clear. Scoped routes preserve authority. Runtime acceptance pending. |

**Next:** finish workflow contractual residuals and validate all actual journeys; complete shared visual design, states and accessibility U01–U37 using frozen Native UI V3 constraints and actual rendered devices; run full authenticated synthetic fixture journeys and Android target 37 build/emulator. Do not mark the entire audit passed while critical real fixture/physical-device gates remain unavailable.

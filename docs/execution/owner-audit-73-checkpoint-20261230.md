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

## All 73 issue states

Status PARTIAL means a targeted code slice exists, not full acceptance; OPEN means not yet fixed/verified, including pre-existing capabilities requiring evidence.

| ID | Owner audit topic | Current checkpoint |
|---|---|---|
| U01 | ترتيب الاهتمام | PARTIAL — Dashboard action hierarchy, compact roster tally and direct review focus improved; full screen-by-screen visual hierarchy remains pending. Runtime acceptance pending. |
| U02 | نظام التصميم | OPEN — awaiting source/runtime review and implementation or verified existing coverage. |
| U03 | الخطوط | OPEN — awaiting source/runtime review and implementation or verified existing coverage. |
| U04 | الألوان | OPEN — awaiting source/runtime review and implementation or verified existing coverage. |
| U05 | البطاقات | PARTIAL — Profile metadata side-by-side with existing frozen 80dp avatar, no added duplicate frames. Broader card system visual audit pending. Runtime acceptance pending. |
| U06 | المسافات | PARTIAL — Roster compact tally, inline identity and filter count, open arrival detail retained under filtering; full 30-row and responsive visual proof outstanding. Runtime acceptance pending. |
| U07 | الأزرار | PARTIAL — Invoice primary permitted Record Payment near balance, no-op profile saves disabled, duplicate pre-render sign-in submit guarded; full shared button audit pending. Runtime acceptance pending. |
| U08 | رأس الصفحة | OPEN — awaiting source/runtime review and implementation or verified existing coverage. |
| U09 | التنقل السفلي | OPEN — awaiting source/runtime review and implementation or verified existing coverage. |
| U10 | لوحة الإدارة | PARTIAL — dashboard quick action priority improved, not full dashboard redesign or visual acceptance. |
| U11 | لوحة المدرس | PARTIAL — current lesson and overlapping choices; full teacher dashboard design review pending. |
| U12 | لوحة الأسرة | PARTIAL — selected-child actions moved above updates; no fabricated status, full visual acceptance and design remain open. |
| U13 | تصميم الكشف | PARTIAL — Roster search by confirmed name/number, unmarked/absent filters, open arrival detail pinned, full-roster approval/write scope explicit. Real 30-row/device visual acceptance pending. Runtime acceptance pending. |
| U14 | تصميم الملف | PARTIAL — Profile compact header metadata, actual confirmed status/ID/class; profile no-op saves prevented; unified tabs/desktop side preview remains open. Runtime acceptance pending. |
| U15 | النماذج | PARTIAL — Essential fields first, explicit optional admission details, localized native class ordering; further form field/keyboard acceptance pending. Runtime acceptance pending. |
| U16 | القوائم والمزيد | PARTIAL — Teacher More groups homework/grading/exams/evaluations separately from class/report, exact existing routes/rights retained on both clients. Runtime acceptance pending. |
| U17 | تصميم المالية | PARTIAL — Confirmed cash period and signed amounts; invoice list shows actual due/date, paid/remaining/total, primary permitted payment action. Full payment and receipt acceptance pending. Runtime acceptance pending. |
| U18 | تصميم المحادثة | PARTIAL — Empty inbox direct action and truthful office/system source badges, no guessed participant role; full media composer/IME runtime acceptance pending. Runtime acceptance pending. |
| U19 | شكل الحالة الفارغة | PARTIAL — Directory/group filtered and confirmed-empty precise recovery; native secondary picker only shows empty after confirmed class/data query. Runtime acceptance pending. |
| U20 | التحميل | PARTIAL — Native secondary family picker distinguishes class lookup loading from error/forbidden/confirmed empty; no fake zeros. Full shared skeleton audit pending. Runtime acceptance pending. |
| U21 | النجاح | PARTIAL — Profile verified receipt and confirmed server-returned name; verified cash entry and invoice preview, precise invoice cancellation identity. Full success feedback parity pending. Runtime acceptance pending. |
| U22 | الخطأ | PARTIAL — Scoped summary/read error and native secondary picker distinguishes loader/error/forbidden/empty with retry; integrated native compile fix hoists composable localization outside coroutine. Runtime acceptance pending. |
| U23 | الأيقونات | OPEN — awaiting source/runtime review and implementation or verified existing coverage. |
| U24 | الصور الشخصية | OPEN — awaiting source/runtime review and implementation or verified existing coverage. |
| U25 | شارات الحالة | PARTIAL — Actual publication status text/icon and semantic success token; exam/evaluation state clarity. Cross-app badge family pending. Runtime acceptance pending. |
| U26 | نوافذ الاختيار | OPEN — awaiting source/runtime review and implementation or verified existing coverage. |
| U27 | الحركة | OPEN — awaiting source/runtime review and implementation or verified existing coverage. |
| U28 | هوية المدرسة | OPEN — awaiting source/runtime review and implementation or verified existing coverage. |
| U29 | الرسومات | OPEN — awaiting source/runtime review and implementation or verified existing coverage. |
| U30 | الدخول والترحيب | PARTIAL — Existing brand, credentials and recovery preserved; localized first-entry invitation guidance and optional role-specific Home guide; no fabricated account creation. Runtime acceptance pending. |
| U31 | أيقونة التطبيق وشاشة البدء | OPEN — awaiting source/runtime review and implementation or verified existing coverage. |
| U32 | لغة الواجهة | PARTIAL — Profile discard language harmonized Arabic/German; app-wide vocabulary inventory pending. Runtime acceptance pending. |
| U33 | الكمبيوتر | OPEN — awaiting source/runtime review and implementation or verified existing coverage. |
| U34 | التابلت | OPEN — awaiting source/runtime review and implementation or verified existing coverage. |
| U35 | الوضع الداكن | OPEN — awaiting source/runtime review and implementation or verified existing coverage. |
| U36 | العربية والألمانية | OPEN — awaiting source/runtime review and implementation or verified existing coverage. |
| U37 | الوصول | OPEN — awaiting source/runtime review and implementation or verified existing coverage. |
| W01 | تسجيل الحضور | PARTIAL — chooses sole confirmed authorized class; explicit selection/draft/pending guards preserved; new browser assertion authored. |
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

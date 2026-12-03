# A01 — Admin Home: detailed visual and action specification

Status: PROPOSED, no implementation and no accepted route. Source checkpoint b90fab0bec705b4bf25eb8e43f4f6f8eaa6de77a.

## Ground truth

- Web: `apps/web/src/app/[locale]/school/[tab]/page.tsx` (greeting, role tabs), `apps/web/src/features/school/SchoolHome.tsx` (persona dispatch), `WorkQueues.tsx` 40–169 (Home, tasks, SchoolUpdates), `apps/web/src/ui/RoleHero.tsx` 14–22 (hero image and action), `Shell.tsx` (school brand, settings, notifications, tab state).
- Android: `apps/android/app/src/main/java/de/madrasty/app/school/SchoolHomeScreen.kt` 86–289, `ui/RoleHero.kt` 29–65, `ui/SchoolShell.kt` 60–164, `ui/SchoolTheme.kt`.
- Data schema `packages/contracts/src/school/work-queues.ts` 32–64: nullable counts, optional attendance/finance/schoolDays and capability flags, setup variant, ready/unavailable queues. Finance cash and bank are **nonnegative minor units**. Do not invent negative valid samples, profit or a trend. Server `apps/web/src/server/school/work-queues.ts` 73–124 explains capability-gated/optional projections.
- Actual assets: web `/notebook-admin.svg` (RoleHero uses /notebook-${persona}.svg); Android `R.drawable.notebook_admin`. The latter currently sits on #2355A0. Preserve the approved artwork; don't recolor the asset itself.
- Handoff HTML SHA-256 verified in this review: 08d220bef678626a51c33bc85ad62b8bdecf242c77a82faa06c62f186919b564. Original at 01_BASELINE/Madrasty_Visual_Workflow_Preview.html. Existing home() around line 372 plus later overrides around lines 553 and 783; preserve final effective composition when establishing baseline, not just first definition. 
- Opened historical screenshot 06_EVIDENCE/Fresh_Audit/07_home.png: visible external PREVIEW controls, tiny brand heading, greeting wraps in two large lines, green rectangular notebook hero and lime CTA, four quick icons before overview, bottom bar. Screenshot only proves above-the-fold appearance, not absence of below-fold sections. Baseline hero shows generic text instead of real queue count. Home spec fixes this mock design mismatch by representing source-backed variants, not backend work.

## Reference observations
Opened original IOS-039 Reminders list: rounded action tiles, large meaningful counts, light grouped list, top controls independent from content; borrow hierarchy and count placement, not rainbow color coding. IOS-016 Fitness Dashboard: strong first value, dark neutral panels, compact metrics and floating tab bar; use one useful ring for attendance, do not add rings for each KPI or imitate neon. PRO-042 Things 3 storefront artwork: readable flat task list and compact context group, useful for queues; do not copy checkbox completion or advertising frame. M3E-008 navigation bar: selected icon capsule and labels, tonic full-width bar. Motion references MOV-009/010 still require playback and timing review before implementation.

## Proposed composition: 390 logical-unit width
Numbers below are local design recipes, not Apple or Material standards. Safe area supplied by actual runtime, no fake status chrome.
| Region (top-to-bottom) | iOS | Android | Behavior |
|---|---|---|---|
| Shared header | 44–52 high, compact brand + trailing 44 targets, glass grouped controls only | native TopAppBar, 64dp recipe, seal/brand + icon actions | Keep existing school brand action, bell, preferences; preserve labels. No duplicate top-bar profile control. |
| Greeting | 34/41 semibold, date 13/18; 20 horizontal inset, 8 gap; profile link opposite date if space | 32/40 greeting, date 12/16; 16dp inset | No fixed height; name wraps, date from school timezone/source, profile remains accessible. |
| Tasks notebook hero | 350 wide at 390, 28–32 radius, 16 padding, content/art side by side; ~190–230 natural h | 358 wide at 390, 24–28 radius, 16dp padding, native tonal/card surface, filled button | Title 20–22, detail 28–32 or text, up to 2 source queue highlights 14–15. Art about 92–108 wide at normal size, not overlapping title/CTA. At 320 or large font place artwork below or omit decorative art only if required for readability. |
| School metrics | three equal unboxed values or shared 20 radius group; 24–28 value, 13–15 label | same data, tonal row, 24–28sp value, Material list link where available | Show present metrics only; reflow long labels. Counts not clickable (source metric elements are static). |
| Attendance | single 96–104 diameter ring, 8–10 stroke, text counts side by side, no nested panels | native circular progress ~88–96dp, same explicit counts | Percentage (present+late)/marked, label includes late; no ring when marked=0. Coverage line and conditional action. |
| Finance | amount first 34–40 tabular, month/“Einnahmen nach Erstattungen” small, optional simple two-segment bar, labels and exact amounts | amount 32–40sp; tonal grouping; optional proportional indicator | No invented metrics; bar only if total>0 and source data available. If absent hide section; if zero show real zero and no bar. |
| Quick actions | 2–4 same-size controls; 48–52 circular/rounded glass or tinted control with label 13–15, 8 gap | 48–56dp tonal icon control with label, 2x2 at narrow width | Show only source-supported permitted actions; no empty placeholders or duplicate FAB. |
| Next day | date value 20–24, link row 44+ | date 22sp, TextButton | Show section only if schoolDays exists; text if next null; schedule action only maySchedule. |
| Updates | flat grouped list; 52–68 variable row; type icon, title, date/type, chevron | Material ListItem; trailing disclosure | Maximum 3 news + 2 upcoming events as source; separate partial/unavailable and empty. All links remain accessible. |
| Bottom navigation | expressive glass floating group, 12–16 margin, ~64 height + safe area, no overlap | full-width Material NavigationBar ~80dp + insets, active icon pill | 4 tabs if admin cannot manage students, otherwise 5; same role-specific ordering, preserve scroll and focus. |

Sections: gap 24–32, internal gap 8–12, no gratuitous card around each number. At 320 use 16 inset, reorder artwork not actions; never shrink taps below 44/48. At tablet use single-column max reading width or paired sections only when order/context intact. Scroll bottom reserve measured nav height + safe area + 16; not a hardcoded 100px if keyboard/insets change.

## Owner-approved hero treatment — B Deep Blue
Approved 2026-12-04: #2355A0 hero surface in light and dark, #FFFFFF title/detail, #DCE7F5 secondary highlights, white capsule with #2355A0 label. Keep original notebook artwork and aspect ratio. iOS radius 28–32, Android 24–28; preserve theme canvas (#F7F5EF/#121212). No recoloring of asset, no application-wide deep-blue background, no glass blur on hero content. A tonal candidate is superseded; no need to reopen color choice. Actual screenshot/contrast check still required, especially text wrapping and image alignment.

## Every Home action — source destination and UI
Prefix web destinations with /{locale}/school except account/directory. Use same source route and query semantics in preview, Android callbacks mapped to existing destinations. 
| Visible action DE / AR | Web source target | Condition | Presentation / control |
|---|---|---|---|
| Brand / school | /{locale}/school/home | shared shell | Existing app brand action, no second redundant Home button |
| Notifications | /more/notifications | source shell | 44 glass bell / 48 icon, existing notice indicator only |
| Interface settings | AppSettingsSheet / InterfaceSettingsAction | shared shell | compact controls sheet; no duplicate theme icon |
| Profil / الملف الشخصي | /{locale}/account/profile | ready Home | text/tonal action near date, push profile |
| Schulbereiche / أقسام المدرسة | /more | work data not loaded, web fallback | hero tertiary/primary CTA depending content |
| Schule einrichten / إعداد المدرسة | /more/calendar | setupRequired && mayConfigure | filled CTA, setup route push |
| Kontaktverzeichnis / دليل التواصل | /{locale}/directory | setupRequired && !mayConfigure | filled CTA, directory push |
| Aufgaben öffnen / فتح المهام | /home/tasks?asOf={summary.asOf} | ready | 50 capsule iOS / M3 filled, push with source date |
| Klassen im Blick / متابعة الفصول | /more/oversight | metrics present and mayMonitor (web only observed) | text/list disclosure; Android currently has no identical metrics link; don't invent platform callback |
| Anwesenheit ansehen / عرض الحضور | /more/attendance?date={attendance.date} | attendance and mayMonitor | text action, obey actual redirect to oversight; source does not preserve date through redirect (record gap) |
| Finanzen öffnen / فتح الحسابات | /more/finance-reports?period={finance.month} | finance present | text action push, same period |
| Familie / أسرة | /students?add=family | students != null (zero is valid) | contextual quick control; later opens large bottom-up wizard; defer wizard change to students work |
| Termin / حدث | /calendar?add=1 | mayPublish | quick control; calendar create sheet after calendar flow work |
| Mitteilung / إعلان | /more/broadcasts | mayPublish | quick control, push to source hub, not direct send |
| Rechnung / فاتورة | /more/issue-invoices | mayIssue | quick control; guided existing form, no direct issue |
| Stundenplan / الجدول الدراسي | /more/timetable | schoolDays exists && maySchedule | text action push |
| News title | /more/news?item={id} | item present | entire row disclosure |
| Event title | /calendar?item={id}&month={start month}&day={start day} | upcoming item present | entire row disclosure, retain date |
| Alle Nachrichten / كل الأخبار | /more/news | updates region | text link |
| Alle Termine / كل الأحداث | /calendar | updates region | text link |
| Main tabs | home/students/messages/calendar/more | students tab only allowed | iOS glass vs Android tonal navigation, no page resets |

Buttons are min 44/48 targets; labels wrap or use source concise copy; pressed/busy/focus states as component catalogue. No tap on decorative counts or ring unless actual source adds a link. Use actual localized copy from source; if label change proposed record it as design change. No new route targets.

## Fixture matrix (not new product features)
H01 ready full: example 5 open tasks, students/classes/teachers present, attendance 110 present/4 late/10 absent (92% including late), 6/8 confirmed; cash 310000 and bank 175000 minor EUR, explicit month. Numbers are labeled simulated fixture; never represent actual school records.
H02 zero tasks; H03 positive + unavailable; H04 unavailable only (not "all done"); H05 setup allowed; H06 setup denied; H07 initial loading/error (web fallback hero; Android AsyncSurface); H08 limited admin without students.manage, nullable metrics; H09 partial metrics including legitimate zeros; H10 no attendance/zero marked; H11 prior school day (date visible); H12 finance omitted; H13 zero finance; H14 no next day / no schedule capability; H15 no updates; H16 updates partial failure; H17 long translated names/titles; H18 four/five nav variants. Keep derived counts and displayed sections coherent. Add variants only in external inspector, not product controls.
## Acceptance
Compare H01 baseline and approved Deep Blue candidate, verify all actions and source conditions, review H02–H18. 2 platforms x 2 languages x 2 appearances for each applicable scene; extra widths and accessibility as 15/19. Check actual scroll-end, tab retention, date/amount bidi, contrast, keyboard-free screen. No Home acceptance before actual captures and defect-fix rerender. No real device claim.

# Native UI V3 — Static source conformance progress

**Owner-directed clean baseline reset, 2026-12-13.** PR #51 was squash merged in its entirety into main as `825fa909490c239b0f228caf82fd19c29b9809ef` (tree `d093ae41ce494da16ee7cf2c4cc600c18057b57e`, exact old PR head tree). The new branch `qa/native-ui-v3-static-audit` is the only active **static-audit** branch. No old branch continuation, no detached replay, no fresh design or product roadmap. Scope here is comparison of existing implementation against approved frozen V3, and minimal corrections at original owners. PR #51 integration is not acceptance or release approval.

## Resume (read this section first)

- **Stage:** B — static design-to-source comparison and correction only.
- **Base:** `825fa909490c239b0f228caf82fd19c29b9809ef`; initial HEAD has this progress document only. On resumption verify actual current branch/HEAD, uncommitted changes, last row/evidence and next owner; continue from current branch, never from an old detached SHA.
- **Next:** read back OF-001/003 attendance recovery partial batch; reconcile actual pending/slow and authorized refresh, lock/reconnect pending geometry and native-confirmation equivalence; close cached list then selected roster/excuse modes. Continue actual reachable submode bindings, D01 title-role/narrow variants and D04–D22 page-specific predicates; staff/import remain partial.
- **Static completion:** 2 Android named pages and 1 Web named page fully static-certified. Provisional inventory 108 Web + 107 Android = 215; denominator not finalized. Provisional ratios: Web 1/108 (0.93%), Android 2/107 (1.87%), overall 3/215 (1.40%). No final percentage claim until actual inventory is bound.
- **Declaration binding queue:** 51 Web declarations (48 actual page.tsx files, 3 shell/layout/loading declarations), 43 Android WorkspacePage declarations, 14 root seeds. These are navigation/source crosswalks, NOT the named-page denominator. Bind actual reachable page/child/editor/overlay modes and public, auth, recovery, offline surfaces; do not count redirects/wrappers, repeated state/profile seeds or theoretical routes as pages.
- **Prior evidence:** [merged PR #51](https://github.com/ahmedmohameda7222-ship-it/Madrasty-el-arabia/pull/51); original immutable [old recovery notes](https://github.com/ahmedmohameda7222-ship-it/Madrasty-el-arabia/blob/a7b1478fe606916c34441cae99c4b668a3213dbd/docs/execution/v3-static-ui-progress.md) are optional lookup ONLY if relevant; do not load in full or replay their detached corrections blindly. Never inherit pass claims without current source verification. Older acceptance map and archived ledgers are not the live queue.
- **Open release evidence:** prior exact-head [Performance regression](https://github.com/ahmedmohameda7222-ship-it/Madrasty-el-arabia/actions/runs/49093738425) failed domain-regression (policy); no fix or waiver. Full 130-case runtime, independent visual review, physical-device evidence and required CI remain pending; old A390 DE200 Basic Payment deferral and device constraints remain recorded. No manual CI dispatch or runtime/device acceptance in this static-only PR; automatic CI may run from ordinary GitHub operations.

## Normative inputs (targeted reads, not startup dump)

Read AGENTS.md applicable scope and latest owner reset above. Use `docs/design/native-ui-freeze-v3.md` (CR resolutions), `docs/design/native-ui-v2.md` (approved D01–D22 despite filename), `docs/design/madrasty-tokens.json`, `docs/design/native-ui-placement-v2.md`, `docs/design/native-ui-screen-catalog-v3.json`, `docs/superpowers/plans/native-ui-v3-task-registry.json`, `docs/superpowers/plans/native-ui-v3-consumer-bindings.md`, and exact relevant assertions in `docs/design/native-ui-acceptance-registry-v3.json` / `native-ui-acceptance-v3.md`. Original manifest `docs/design/native-ui-v3-source-manifest.json` lists 8 frozen blobs: 8/8 verified exact at baseline. All 56 PRESERVE paths exist; verify their baseline blob identities after each batch, with only previously approved exact AX-001 MainActivity uiMode attribute exception relative to original freeze. Preserve all registry IDs and obligations (250 scenes, 181 regions, 276 consumer bindings, 175 traces, 130 cases).

## Static workflow and compact recording contract

1. Use @Superpowers; local checkout/worktree first, GitHub connector bounded reads if no checkout. Do not use Vercel Sandbox. Do not pretend connector reads are a local build. Read relevant design clauses and source owner(s) only, including real callsites, cascade/media/container overrides, Compose modifier order, supported states and platform variants. Before correction record independent expected value/behavior and actual mismatch. If already compliant, record BASELINE_STATIC_PASS with exact source evidence.
2. Fix original source declaration or existing shared primitive/consumer; remove only superseded/duplicated declarations proven unnecessary, never append another override layer or new parallel style system. Keep product workflows, business logic, API, authorization, security, database, payments, drafts, offline model, content and locales. No unrelated refactor, test framework rewrite, new dependencies or redesign. Preserve native platform behavior, Arabic RTL/German LTR, light/dark, scaling, keyboard, accessibility and existing states.
3. For each changed slice run focused executable **static** RED → GREEN predicate checks where possible, plus local parse/typecheck/compile only as appropriate and available; record exact commands/results. Static predicates do not certify rendered geometry, interaction, visual quality or runtime acceptance. Never weaken or remove mandatory tests. No broad runtime suite, manual CI dispatch, deploy, merge or main edits under this phase.
4. Maintain ONE current progress document. Use actual named page rows with a stable ID, platform/persona/mode where needed, shared owner links, exact clause/expectation, actual source, result (BASELINE_STATIC_PASS / STATIC_FIXED / PARTIAL / BLOCKED / source-backed NOT_APPLICABLE) and short evidence with commit SHA + path/symbol. Check `[x]` only when all applicable static requirements/regions/consumers for that named page are independently reconciled on the current candidate. Individual corrected items get nested `[x]` even when page still PARTIAL. Reopen affected rows if owner changes. Keep long logs in existing evidence locations or pinned Git history, never paste entire registry or old transcripts.
5. Update after every small verified batch, commit normally to this branch (no force push, no detached edits), confirm read-back and exact head. Report actual fully static-closed named pages / actual bound named pages; calculate percentage from those counts, with Web and Android breakdown, not from seed counts, LOC or files. Record blockers separately, continue independent ready work. Continue until all static rows are reconciled or an actual blocker prevents further work. Keep PR draft; stop at static gate for next owner direction.

## Shared owner closure

- [ ] D01 semantic tokens, typography, spacing, shapes, elevation, contrast source pairs — PARTIAL.
  - [x] D01.1 BASELINE_STATIC_PASS — root Web Android/default semantic palette (33 named hex roles × light, explicit dark, OS dark = 99/99 exact) in `school.css`:7–130, consumed by body canvas/ink and shared controls; Android `SchoolTheme.kt` 25 named Material role mappings × light/dark = 50/50 exact against frozen tokens (primary/onPrimary, selected containers, canvas/surface/ink, tonal/inset/muted, outline/separator, info/error pairs). `MainActivity.kt:72–99` chooses actual theme and Surface.background; `SchoolShell.kt` uses background/surfaceVariant; `SchoolControls.kt:SchoolAvatar` uses selected pair. Pinned source `07afe287aca62d96c82dda0088bc8c22568e7327`; executable JS extraction/comparison passed all 149 assignments and WCAG sRGB contrast 38/38 opaque pairs (minimum 3.49:1, normal text >=4.5, outlines/focus >=3). No palette edits for these already-correct declarations. iOS shell overrides, standalone/offline palette, composited translucency, feature use and native additional status roles remain open.
  - [x] D01.2 Web explicit negative tracking: frozen D01 forbids Arabic negative tracking; Latin default is 0 and no named title token specifies -0.02em. Original selectors were not language-gated, and module consumers render Arabic/German. Corrected 16 existing declarations in CS-002 `native-polish.css`, CS-003 `school.css`, CS-006 `FinanceWorkspace.module.css`, CS-008 `AdminTeachingOverview.module.css`, CS-009 `Calendar.module.css`, CS-010 `StaffWorkspace.module.css` to `letter-spacing: 0` (no additional selectors/overrides). Actual consumers: `Shell.tsx` reference root; `AttendanceHistory.tsx` guardian form; `ThreadInbox.tsx` contact title; `AcademicReport.tsx` report headings; `Curriculum.tsx`, `Exams.tsx`, `SchoolHome.tsx` guardian sections; `FinanceReports.tsx`, `InvoiceDetails.tsx` finance headings/amounts; `AdminTeachingOverview.tsx`, `Calendar.tsx`, `StaffWorkspace.tsx` module headings. Connector JS predicate across all 13 Web src CSS files: `/letter-spacing\\s*:\\s*-\\s*(?:\\d+(?:\\.\\d+)?|\\.\\d+)(?:px|em|rem)\\b/g` RED 16/6 files at `dd7a7e17b984785836c695969788d4f165dd4d13`, GREEN 0 after replacements; static declarations only, inline styles/Compose/positive tracking/size/scaling/actual shaping and rendering not certified.
  - [x] D01.2 four Web section-heading declarations — STATIC_FIXED. Frozen Section title 22/28/600 (both platform references), actual `native-polish.css:668,772,804,814` 21px/720 and missing explicit line-height. Consumers: `AcademicReport.tsx:181,184` attendance/subjects h3; `HomeUpdates.tsx` updates h2 and `SchoolHome.tsx:118–119` today's lessons h2; `Curriculum.tsx:119` subject group h2; `Exams.tsx:29` group h2. Checked five global stylesheet owners for competing matching class rules; base h2 already 22/28/600, only these more-specific rules override. Replaced original declarations with 1.375rem/600/calc(28 / 22) (scalable reference units), no selectors or other properties changed. Frozen-token-derived predicate RED 4/4 mismatched, GREEN 4/4 exact; source-only, not measured layout.
  - [ ] D01.2 other typography roles and effective cascade, including Compose and Arabic supporting line heights.
  - [x] D01.2 explicit Compose Material slots `labelSmall` (Caption 12/16sp/400/0 tracking) and `titleSmall` (Row title 16/24sp/600/0 tracking) mapped in original `SchoolTheme.kt:schoolTypography` — STATIC_FIXED. Previously inherited unmapped Material defaults. Actual `labelSmall` consumers: ThreadInbox contact metadata, Conversation pending/timestamp, FinancePresentation status, MediaComposer playback time, SchoolPublishing/TimetableScreen weekday labels, SchoolHomeScreen action label, AttendanceHistoryScreen ring caption. `titleSmall`: Conversation broadcast title, FinancePresentation amounts, InvoiceDetails total, BroadcastComposer email delivery heading, OfflineAttendanceScreen copy heading. Frozen token JSON-derived exact-slot predicates RED 0/2, GREEN 2/2; no other slot or consumer changed. Individual semantic-role and layout applicability remain open (e.g. supporting hints, headlineSmall used as profile name, Arabic clipping).
  - [x] D01.1/D04/D20 native `SchoolButton` filled disabled roles — STATIC_FIXED. `SchoolTheme.kt` lacked frozen disabled pair; all three variants in `SchoolControls.kt:SchoolButton` inherited Material alpha defaults. Existing theme now exposes exact #E2E4E6/#62636C (light) and #303033/#A1A1AA (dark), selected using actual active scheme background (not OS-only mode); primary, tonal secondary and destructive pass these roles to native ButtonDefaults. Actual disabled consumer: `SignInScreen.kt:SignInScreen` (empty input); `BankSettings.kt` (review/current-password), `BroadcastComposer.kt` (recipient/copy readiness), `RecordPayment.kt` (preview readiness). JS source predicates RED 0/3 explicit pair bindings, GREEN 3/3; opaque label/background contrast light 4.68:1, dark 5.13:1; spinner primary/disabled surface 4.83:1/8.34:1. Existing pending guard, label, slot and click unchanged. Not a claim for direct Material buttons, icon buttons, fields, toggle glyphs or runtime semantics.
  - [x] D04/CR-13 `FinanceExtras.kt:FinancePdfButton` — STATIC_FIXED. `busy=busy` was passed without `reserveBusy`, so shared `SchoolButton` could not display reserved spinner for actual PDF export. Set `reserveBusy=true` at original callsite; predicate RED false, GREEN true; shared idle/busy slot 20dp + 8dp and existing guard retained, no export/lifecycle changes. Actual geometry/announcement later.
- [ ] Shared shell / navigation / scope / screen frames / safe areas / responsive adaptation
- [ ] Shared controls / form fields / action groups / feedback / disabled, focus and busy states — PARTIAL.
  - [x] D04/CR-13 Web family action slot correction — STATIC_FIXED. At WF-066 `Families.tsx` RecordPicker more, ProfileForm save (previously replaced label with pending text), Relationships submit; WF-067 `FamilyGroups.tsx` list more, group edit save, attach, GroupChild and GroupGuardian save; WF-072 `NewFamily.tsx:AddFamilyChildForm` legacy add child (actual consumer in Families.tsx:199). Nine active async buttons lacked reserved/localized busy indicator. Reused `NativeButton` with original button type, label, handler, validation and pending guard; `busyLabel={dictionary(locale).pending}`; no new component/CSS. `NativeControls.tsx:15–52` reserves status/indicator, disables on busy; `school.css:244–252` 20px+8px and absolute status, reduced-motion guard. Exact old-callsite predicates RED 9, GREEN 0; new bindings 9. Actual rendered label wrapping/geometry, other control states and revoke destructive variant remain open.
- [ ] Shared overlays / menus / confirmations / sheets / gestures
- [ ] Shared lists / rows / status / media / loading, empty, filtered, retained-refresh and error regions
- [ ] Shared theme / locale / RTL / scaling / keyboard / accessible semantics / approved fallbacks
- [ ] Feature-owned variants and effective cascade, including Web iOS/Android/desktop and Android Compose
- [ ] Public, sign-in, invitation, recovery, offline, unavailable, install and other standalone surfaces outside tab dispatch
- [ ] Final static completeness crosscheck against actual source inventory, every applicable frozen requirement and protected paths (runtime remains pending)

## Named-page inventory

**Binding partial; denominator still pending.** Repository tree at `dd7a7e17b984785836c695969788d4f165dd4d13` contains 48 real Web `page.tsx` declarations. `SchoolPage` (`[locale]/school/[tab]/page.tsx`:31–67) gates admin students, teacher attendance, guardian children; home/messages/calendar for all, more for admin/teacher only (guardian redirects to preferences). `SchoolWorkspace.kt`:144–186, 449–476, 641–760 binds the native workspace dispatch; admin legacy academic routes collapse into monitor sections, guardian broadcast root redirects to messages, invoice and receipt IDs select different owners. These are source-bound dispatch facts, not certified named pages. Create compact named rows as real source routes/modes are bound; use existing declaration IDs below as crosswalk, not as the denominator. One page is one independently identifiable actual screen/mode. Repeated role/state/theme/viewport coverage belongs under that page; independently different real persona pages/modes get explicit rows. No invented screens. Record why a declaration is redirect/shell-only, and count actual reachable pages once. Prefer one concise row per page and only add child evidence for unresolved or fixed predicates.

Format:
- [ ] `P-<stable ID>` — Actual page name (platform / persona / route or WorkspacePage mode) — owners; relevant D/CR/case IDs — PARTIAL/UNREVIEWED.
  - [x] Example format only: <exact static clause> → <source assertion and evidence SHA:path:symbol>. **Do not treat this example as work completed.**

### Source-bound named entry/mode rows (not final denominator)

Pinned source read at `283112ae077fec88fcb833131557daf188780445`. WR/AD anchors below retain exact route paths/owner names; all rows inherit shared-owner D01–D04/D15/D20 applicability until page-specific reconciliation. Actual source dispatch was read, not inferred from seeds. These are entry and distinct mode rows already bound; internal feature-owner editor/list/detail variants and standalone error/fallback remain to be expanded before final denominator. Repeated state/filter/theme/viewport is not a new page. Web legacy routes WR-010/011/012/023/031/050/051 are redirect-only, excluded; WR-009/018/019 are layout/loading regions. WR-011 was previously mislabeled page/variant; actual `SchoolResourceLanding` redirects to sign-in/destination or notFound, no application screen. Native `WorkspacePage.Tabs` is dispatch, not separate page; guardian `Broadcasts` root redirects, announcement maps to thread; admin legacy academic aliases map to monitor. Recovery links in native auth open the existing Web recovery flow; not an invented native page. Count remains pending.

#### Web (source-bound entries)
- [ ] `P-W-home-admin` — Administrator Home — WR-013: SchoolHome→AdminWork; admin — UNREVIEWED.
- [ ] `P-W-home-teacher` — Teacher Home — WR-013: SchoolHome→TeacherHome; teacher — UNREVIEWED.
- [ ] `P-W-home-guardian` — Guardian Home — WR-013: SchoolHome→GuardianHome; guardian — UNREVIEWED.
- [ ] `P-W-families` — Student directory — WR-013/WF-066 `Families` mode=students→RecordPicker; authorized admin; search/filter/pagination/menu states — PARTIAL (shared pending slot below).
  - Inline invitation region WR-013:63–64 / WF-053 InviteWorkspace condition search.batchId||search.invite; valid UUID arguments; batch recipient selection/send, filtered invitation list/target and inline reissue, not a second page. Four async controls corrected D04/CR-13.
- [ ] `P-W-family-directory` — Family group directory — WF-066 `Families` mode=guardians&&!legacy→WF-067 `FamilyGroupList`; admin — PARTIAL.
- [ ] `P-W-ungrouped-guardians` — Ungrouped guardian directory — WF-066 `Families` legacy, no forStudent→RecordPicker ungrouped; admin — UNREVIEWED.
- [ ] `P-W-guardian-link-picker` — Guardian selection for student relationship — WF-066 `Families` forStudent, RecordPicker; admin — UNREVIEWED.
- [ ] `P-W-student-profile` — Student record — WF-066 `RecordEditor` mode=students, target UUID; profile edit form, family and guardian rows, capability actions — PARTIAL.
- [ ] `P-W-guardian-profile` — Guardian record — WF-066 `RecordEditor` mode=guardians, target UUID; profile/relationships/revoke/approve/invite and legacy AddFamilyChildForm (no familyGroups) — PARTIAL.
- [ ] `P-W-family-group` — Family group detail — WF-067 `FamilyGroupProfile` group&&!target; inline edit/attach/create child or guardian and access rows — PARTIAL.
- [ ] `P-W-family-wizard` — New family wizard — WF-072 `NewFamilyForm`, creating branch; five existing stages 0–4, whole-row review checkbox, member picker, previous/next/save — PARTIAL.
- [ ] `P-W-daily-attendance` — Daily attendance — WR-013: DailyAttendance; teacher — UNREVIEWED.
- [ ] `P-W-children` — Children root and selected-child action groups — WR-013 `Families.tsx:331–410`; one scoped page, authorized selection; loading/error/empty/forbidden and picker states, 13 existing destination links crosswalk; guardian — PARTIAL (mode binding only).
- [ ] `P-W-inbox` — Message inbox — WR-013: CommunicationHub→ThreadInbox; all; split/layout and compose states pending — UNREVIEWED.
- [ ] `P-W-thread` — Conversation detail — WR-013: thread query→ThreadInbox; all; adaptive split state — UNREVIEWED.
- [ ] `P-W-events-calendar` — Events/calendar root — WR-013 `SchoolPublishing.tsx:84–107,115–188`; embedded, feed/managed filter, month/day/class and agenda; all; managed and create permission-gated — PARTIAL (mode binding only).
- [ ] `P-W-event-detail` — Event detail — `SchoolPublishing.tsx:153–161`; selected event, detail read and permitted edit action — PARTIAL (mode binding only).
- [ ] `P-W-event-create` — Event creation editor — `SchoolPublishing.tsx:122,151–152,168`; canWrite/new — PARTIAL (mode binding only).
- [ ] `P-W-event-edit` — Event editing — `SchoolPublishing.tsx:154–158`; selected and record.canEdit — PARTIAL (mode binding only).
- [ ] `P-W-more` — More navigation — WR-013: MoreGroup; admin/teacher; guardian redirects to preferences — UNREVIEWED.
- [ ] `P-W-directory` — Contact directory — WR-006: ContactDirectory; authenticated; compose/detail expansion pending — UNREVIEWED.
- [ ] `P-W-preferences` — Account preferences — WR-001: AccountPreferences; all — UNREVIEWED.
- [ ] `P-W-profile` — Own profile — WR-002 `ProfileEditor.tsx:97–134`; persona sections, child list, teacher assignments, security links; all — PARTIAL (mode binding only).
- [ ] `P-W-profile-edit` — Personal profile editor — `ProfileEditor.tsx:116–125`; editing=self, personal record available; all eligible — PARTIAL (mode binding only).
- [ ] `P-W-child-profile` — Selected child profile detail — `ProfileEditor.tsx:99–110,126`; selected authorized child, !editing — PARTIAL (mode binding only).
- [ ] `P-W-child-profile-edit` — Child profile editor — `ProfileEditor.tsx:107–108`; editing=child.id; guardian — PARTIAL (mode binding only).
- [ ] `P-W-security` — Account security combined — WR-004 AccountSecurity action undefined; combined email/password forms, confirmation state. — PARTIAL (mode binding only).
- [ ] `P-W-email-change` — Change email — WR-004 AccountSecurity action=email; email/current-password, sent and error states. — PARTIAL (mode binding only).
- [ ] `P-W-password-change` — Change password — WR-004 AccountSecurity action=password; current/new/repeat, validation and passwordChanged confirmation within task. — PARTIAL (mode binding only).
- [ ] `P-W-sign-in` — Sign-in — WR-005 SignInForm; refreshable session, Android continuation and password-changed notices, recovery/install; notices not separate routes. — PARTIAL (mode binding only).
- [ ] `P-W-recover-request` — Recovery request — WR-003 EmailAction recover without token; email request, pending/error/done with sign-in link. — PARTIAL (mode binding only).
- [ ] `P-W-recover-reset` — Recovery password reset — WR-003 EmailAction recover with token; new/repeat password and pending/error/done. — PARTIAL (mode binding only).
- [ ] `P-W-activate` — Activate account — WR-003 EmailAction activate with token; new/repeat password, expired/done. — PARTIAL (mode binding only).
- [ ] `P-W-email-verify` — Confirm email — WR-003 EmailAction email with token; confirmation only, expired/done. — PARTIAL (mode binding only).
- [ ] `P-W-invite-landing` — Invitation landing — WR-008 WF-053 InvitationLanding initialized/secret/!open; invalid/loading/completed states. — PARTIAL (mode binding only).
- [ ] `P-W-invite-existing` — Accept invitation existing account — WF-053 InvitationLanding open&&existing; email/current password, error/pending, sign-in success. — PARTIAL (mode binding only).
- [ ] `P-W-invite-new` — Accept invitation new password — WF-053 InvitationLanding open&&!existing; proof/new/repeat password, existing-account switch, error/pending. — PARTIAL (mode binding only).
- [ ] `P-W-install` — Install app instructions — WR-007 InstallSchoolApp iOS instructions, signed APK available/unavailable, fingerprint disclosure, sign-in link; one page. — PARTIAL (mode binding only).
- [ ] `P-W-offline-attendance` — Offline attendance recovery — OF-002/003 attendance.html + attendance.mjs render: cached list, unavailable/empty, reconnect/lock. D01/D04/D06 original platform adapter, localized initial shell, primary/secondary/destructive roles and three-line cached record title/date/confirmed time reconciled; D11 actual pending/slow, retained authorized refresh, CR-13 pending geometry and D08 native confirmation equivalence remain open. — PARTIAL.
- [ ] `P-W-offline-roster` — Cached attendance roster — OF-003 attendance.mjs:125–175 selected sheet; editable/readonly/locked/arrival rows, actual timestamp and unsent, return/reconnect — PARTIAL.
- [ ] `P-W-offline-excuse` — Cached child excuse — OF-003 attendance.mjs:125–186 selected non-sheet with teachingDay; reason, draft save, reconnect — PARTIAL.
- [x] `P-W-offline-connection` — Offline connection recovery — Web / public or actual authorized caller / OF-004/005 `W-NEST-offline-connection`; service worker non-attendance navigation failure — STATIC_FIXED (all applicable static clauses reconciled; runtime pending).
  - [x] D01/D15/CR-12: OF-001 original offline stylesheet, Web/iOS 17/24 body, 28/34 title, 17/23/600 buttons; Android-browser 16/24 body, 28/36 title, 14/20/500 buttons; Arabic body line-height >=1.5. Exact frozen light/dark palette roles, iOS canvas/surface/separator/inset and Android-neutral default; actual `connection.mjs` data-platform uses the existing `Shell.tsx` UA/iPad touch classification verbatim, only for presentation, no new asset import or network. Ruling: retain neutral offline fallback before the cached module executes or when no matching device; apply the frozen platform-specific roles once its adapter is known. System theme fallback retained for unauthenticated offline document, no account-preference/storage read. Existing network-independent system font fallback retained. No font migration.
  - [x] D02/D04/D15/D17/D20: one H1, decorative existing seal, recovery panel 16px padding/radius and <=640px, normal-flow single scroll, 16px compact outer inset plus safe left/right/top/bottom once at header/main siblings with static fallback. Original button/action geometry now >=48px both axes; primary min50 iOS/Web or48 Android, 16px horizontal padding, radius14 Web/iOS/full Android; retry primary/onPrimary and pressed pair, return selectedContainer/onSelectedContainer, actual press tint, focus2+offset2; 12px independent gap, flex wraps/long labels, no fixed text heights or zoom lock. Opaque label pairs 14/14 >=4.5:1 (min 5.09:1). No fake pending/disabled/selected/error state for synchronous manual retry or link; existing background auto-recovery is not a pending submit. No new nav.
  - [x] D11/D16/D19/D21/D22: `connection.html` labelled/described section and role=status, one heading, empty alt for decorative seal, AR/DE copy, lang/dir and original retry/back IDs. `school-sw.js` existing cached shell on navigation network failure except attendance paths; original `offlineReturnPath`, `installOfflineRecovery`, reconnect/reload and protected recovery/cache contracts unchanged. Only platform dataset added to `connection.mjs`; removing it reproduces original source byte-for-byte. No new fetch or private content, no fake success. No runtime, device, actual hit/contrast composition or layout acceptance promoted. Evidence `2970316870422e241696ee3e770f8e623f928e5c` + containing commit's OF-001/005 changes; 18/18 executable checks. All W-NEST-offline-connection frozen required cases remain pending.
- [ ] `P-W-child-attendance` — Child attendance history — WR-014: AttendanceHistory childId; guardian — UNREVIEWED.
- [ ] `P-W-child-excuse` — Child excuse form — WR-015: FamilyExcuse; guardian — UNREVIEWED.
- [ ] `P-W-tasks` — School tasks — WR-017: AdminWork tasksOnly; admin — UNREVIEWED.
- [ ] `P-W-queue` — School work queue — WR-016: WorkQueue; admin; queue kinds pending — UNREVIEWED.
- [ ] `P-W-academic-work` — Teacher teaching log — TeachingActivity.tsx:65–114; teaching mode, inline create/edit — PARTIAL (mode binding only).
- [ ] `P-W-activity-list` — Assessed activity list — TeachingActivity.tsx:168–193; activity mode or guardian, scoped list, teacher create task — PARTIAL (mode binding only).
- [ ] `P-W-activity-detail` — Activity detail — TeachingActivity.tsx:174–181,227–273; selected activity, guardian score or staff roster/mark editor — PARTIAL (mode binding only).
- [ ] `P-W-staff-provision` — Staff provisioning-only — WR-021 StaffProvisionOnly.tsx:8–19; DirectStaffForm teacher only, no class/admin assignment; existing staffManagement narrow permission — PARTIAL (mode binding only).
- [ ] `P-W-staff-advanced` — Advanced class assignments — WR-021 StaffAssignments.tsx:65–173; mode=assignments with year/class, AssignmentForm and AssignmentCard lifecycle tasks — PARTIAL (mode binding only).
- [ ] `P-W-staff-advanced-profiles` — Advanced workspace profiles mode — StaffAssignments.tsx:120–152; directory, selected ProfileForm and direct account creation in same workspace — PARTIAL (mode binding only).
- [ ] `P-W-staff` — Staff workspace — WR-021 StaffWorkspace.tsx:43–212; directory with selected profile panel and inline profile edit/lifecycle confirmation; office/academic — PARTIAL (mode binding only).
- [ ] `P-W-staff-create` — Staff account creation — StaffWorkspace.tsx:117–137; DirectStaffForm teacher/admin permission-gated; existing-account vs new-admin selection — PARTIAL (mode binding only).
- [ ] `P-W-staff-existing-admin` — Existing-account admin grant — StaffWorkspace.tsx:129–135; ExistingAdminAccount; root capability; preserve separate existing-account flow — PARTIAL (mode binding only).
- [ ] `P-W-staff-attendance` — Staff attendance history — WR-022: AttendanceHistory classId/rowId; teacher or attendance.supervise — UNREVIEWED.
- [ ] `P-W-bank` — Bank settings — BankSettings.tsx:55–195; edit, proposal review, password/proof retry, discard and pending states are same guarded task; no auth redesign — PARTIAL (mode binding only).
- [ ] `P-W-broadcasts` — Broadcast hub — WR-025: BroadcastHub; non-guardian; announcement redirects thread — UNREVIEWED.
- [ ] `P-W-school-calendar` — School year/calendar settings — WR-026: SchoolCalendar; school.manage — UNREVIEWED.
- [ ] `P-W-classes` — Class/enrollment workspace — WR-027: ClassWorkspace; authorized school/enrollment/academic — UNREVIEWED.
- [ ] `P-W-curriculum` — Teacher curriculum catalog and lesson list — Curriculum.tsx:121–169; subject/offering scope, create lesson task (canPlan); admin-only legacy subject edit not counted without a reachable entry — PARTIAL (mode binding only).
- [ ] `P-W-curriculum-guardian` — Guardian subject overview — Curriculum.tsx:108–120; child/enrollment scope — PARTIAL (mode binding only).
- [ ] `P-W-curriculum-history` — Guardian subject lesson history — selected offering; existing back action and list — PARTIAL (mode binding only).
- [ ] `P-W-lesson-detail` — Lesson detail — Curriculum.tsx:102–106,265–305; teacher/guardian, embedded permission-gated edit and publish preview — PARTIAL (mode binding only).
- [ ] `P-W-stops` — Enrollment stop queue — StopQueue.tsx:19–46; guardian request form/list and staff queue; student/status filters — PARTIAL (mode binding only).
- [ ] `P-W-stop-detail` — Enrollment stop detail — StopQueue.tsx:25–32,47+; selected request and permission-gated decision/withdrawal — PARTIAL (mode binding only).
- [ ] `P-W-evaluations` — Evaluation list — Evaluations.tsx:50–80; staff/guardian scoped lists; existing create draft task (canGrade) — PARTIAL (mode binding only).
- [ ] `P-W-evaluation-detail` — Evaluation detail — Evaluations.tsx:147–220; selected record, inline draft/edit/publish/correct/history regions gated by rights — PARTIAL (mode binding only).
- [ ] `P-W-exams` — Exam list — Exams.tsx:49–76; teacher/guardian, groups and create task (canPlan) — PARTIAL (mode binding only).
- [ ] `P-W-exam-detail` — Exam detail — Exams.tsx:77–112; selected record, guardian result, inline schedule edit/review and marks roster (ExamMarks.tsx) — PARTIAL (mode binding only).
- [ ] `P-W-fees` — Fee tariff and automatic billing settings — FeeSettings.tsx:30–159; AutomaticBilling.tsx; tariffs tab and automatic settings section — PARTIAL (mode binding only).
- [ ] `P-W-fee-payer` — Payer selection/editor — FeeSettings.tsx:30–72,121–195; payer tab and selected student form, existing capability/exit guards — PARTIAL (mode binding only).
- [ ] `P-W-finance-staff` — Staff finance overview — FinanceReports.tsx:55–193; staff scope, summaries and statement, filters/export; existing capabilities — PARTIAL (mode binding only).
- [ ] `P-W-finance-guardian` — Guardian finance overview — FinanceReports.tsx:55–156; payer scope, preview invoices and history disclosure, month/child filters — PARTIAL (mode binding only).
- [ ] `P-W-grading` — Gradebook inbox — Gradebook.tsx:95–114; teacher class scope — PARTIAL (mode binding only).
- [ ] `P-W-grading-roster` — Gradebook work roster — Gradebook.tsx:89–94,138–284; selected work, bulk/individual grade tasks, existing exit guard — PARTIAL (mode binding only).
- [ ] `P-W-homework` — Homework list — Homework.tsx:83–120; teacher/guardian scoped groups, create task (canPlan) — PARTIAL (mode binding only).
- [ ] `P-W-homework-detail` — Homework detail — Homework.tsx:122–152; selected work, child result/chat, teacher inline editor and gradebook link — PARTIAL (mode binding only).
- [ ] `P-W-family-finance` — Family finance list — FamilyFinance.tsx:29–95; family absent, admin month/search and all/open invoice links — PARTIAL (mode binding only).
- [ ] `P-W-family-finance-detail` — Family finance detail — FamilyFinance.tsx:56–81; family selected, child rows with payer/issue/invoice links, pagination state — PARTIAL (mode binding only).
- [ ] `P-W-invoice-list` — Invoice list — InvoiceDetails.tsx:30–132; staff/guardian scoped lists, no invoice ID; same page filter state — PARTIAL (mode binding only).
- [ ] `P-W-invoice-detail` — Invoice document — InvoiceDetails.tsx:30–173; selected invoice, guardian vs staff document, inline correction panel and payment/PDF/receipt links — PARTIAL (mode binding only).
- [ ] `P-W-issue-invoices` — Invoice issue task — IssueInvoices.tsx:32–147; monthly/custom/manual selection, preview/review and confirmed receipt, inline payer repair; single existing task — PARTIAL (mode binding only).
- [ ] `P-W-message-reports` — Message moderation reports — WR-039: ReportQueue; moderation — UNREVIEWED.
- [ ] `P-W-news` — School news list — WR-040 `SchoolPublishing.tsx:110–132,162–184`; feed/managed is same list filter; authorized roles — PARTIAL (mode binding only).
- [ ] `P-W-news-detail` — News detail — `SchoolPublishing.tsx:153–161`; selected news — PARTIAL (mode binding only).
- [ ] `P-W-news-create` — News creation editor — `SchoolPublishing.tsx:122,151–152,172`; canWrite/new — PARTIAL (mode binding only).
- [ ] `P-W-news-edit` — News editing — `SchoolPublishing.tsx:154–158`; selected and record.canEdit — PARTIAL (mode binding only).
- [ ] `P-W-notifications` — Notification center — WR-041: NotificationCenter; authenticated; selected notice mode pending — UNREVIEWED.
- [ ] `P-W-oversight` — Class monitor — class list — AdminClassMonitor.tsx:263–316; no classId; year/search/date filter states; WR-042 admin attendance+academics gate — PARTIAL (mode binding only).
- [ ] `P-W-oversight-class` — Class monitor — class dashboard — AdminClassMonitor.tsx:107–205,319–324; classId selected; seven section tabs are regions — PARTIAL (mode binding only).
- [ ] `P-W-oversight-student` — Class monitor — student profile — AdminClassMonitor.tsx:207–262,317–319; studentId selected; read-only attendance/exams/homework/activity/evaluation panels — PARTIAL (mode binding only).
- [ ] `P-W-receipts` — Payment history/reconciliation — Reconciliation.tsx; list without selected receipt, authorized filters/record payment link — PARTIAL (mode binding only).
- [ ] `P-W-cashbook` — Cashbook — WR-043: Cashbook view=cashbook; finance read/post — UNREVIEWED.
- [ ] `P-W-receipt-detail` — Receipt document — ReceiptDetails.tsx:19–65,78–214; staff/guardian document, staff inline correction/refund/history by canPost — PARTIAL (mode binding only).
- [ ] `P-W-payment` — Basic invoice payment — RecordPayment.tsx:21–58,73–138; invoice ID and !advanced, simple existing confirm and exit guard — PARTIAL (mode binding only).
- [ ] `P-W-payment-advanced` — Advanced record payment — RecordPayment.tsx:54–57,139+; advanced or no invoice ID, multi-allocation/overpayment preview and confirm — PARTIAL (mode binding only).
- [ ] `P-W-report` — Academic report — AcademicReport.tsx:47–90; teacher period/pupil search and report, guardian year selection; source links and filter states belong to same report — PARTIAL (mode binding only).
- [ ] `P-W-stop-reviews` — Stop financial review queue — StopReview.tsx:21–43; no review ID, staff filter/list — PARTIAL (mode binding only).
- [ ] `P-W-stop-review-detail` — Stop financial review detail — StopReview.tsx:44–158; selected review, inline refund/resolution preview/confirm gated by rights — PARTIAL (mode binding only).
- [ ] `P-W-timetable` — Timetable — admin class picker — Timetable.tsx:129–151; admin without classId; WR-047 school.manage or academics.supervise — PARTIAL (mode binding only).
- [ ] `P-W-timetable-admin-week` — Timetable — admin class week — Timetable.tsx:157–192; classId selected; week/date filters are states — PARTIAL (mode binding only).
- [ ] `P-W-timetable-teacher` — Timetable — teacher week — Timetable.tsx:36–76,157–192; no admin editor or child picker — PARTIAL (mode binding only).
- [ ] `P-W-timetable-guardian` — Timetable — guardian child week — Timetable.tsx:59–75,153–192; authorized child scope/date sheet — PARTIAL (mode binding only).
- [ ] `P-W-timetable-build` — Timetable — admin build editor — Timetable.tsx:180–188; TimetableEditor.tsx:34–250; no initial slot, queue/review/save regions — PARTIAL (mode binding only).
- [ ] `P-W-timetable-edit` — Timetable — admin occurrence editor — Timetable.tsx:180–188; TimetableEditor.tsx:34–250; initial slot/date, single/future scope and cancel confirmation; rooms editor is inline region — PARTIAL (mode binding only).
- [ ] `P-W-updates` — Communication feed — WR-048: CommunicationFeed; authenticated — UNREVIEWED.
- [ ] `P-W-import` — Family import wizard — WR-049 FamilyImport.tsx:80–279; stage 1 file/resume, 2 mapping, 3 review/row decisions, 4 receipt; one task with four stages; existing invitations destination. D04/CR-13 pending-slot slice corrected — PARTIAL (mode binding only).

#### Android (source-bound entries)
- [ ] `P-A-home-admin` — Administrator Home — SchoolWorkspace:SchoolTabs→SchoolHomeScreen→AdminHome; admin — UNREVIEWED.
- [ ] `P-A-home-teacher` — Teacher Home — SchoolTabs→SchoolHomeScreen→TeacherHome; teacher — UNREVIEWED.
- [ ] `P-A-home-guardian` — Guardian Home — SchoolTabs→SchoolHomeScreen→GuardianHome; guardian — UNREVIEWED.
- [ ] `P-A-families` — Student directory — AK-073 `FamiliesScreen` mode=students; admin rights.students; list/search/filter — UNREVIEWED.
- [ ] `P-A-family-directory` — Family group directory — AK-073 `FamiliesScreen` mode=families→RecordPicker; admin — UNREVIEWED.
- [ ] `P-A-ungrouped-guardians` — Ungrouped guardian directory — AK-073 `FamiliesScreen` mode=guardians&&forStudent==null→RecordPicker ungrouped — UNREVIEWED.
- [ ] `P-A-guardian-link-picker` — Guardian selection for student relationship — AK-073 `FamilyRecord` pickGuardian sets forStudent, mode=guardians; RecordPicker — UNREVIEWED.
- [ ] `P-A-daily-attendance` — Daily attendance — SchoolTabs:Attendance→DailySheetScreen; teacher — UNREVIEWED.
- [ ] `P-A-children` — Children root and selected-child action groups — `FamiliesScreen.kt:369–470`; one scoped page, authorized picker, directory loading/forbidden/error/empty, offline-drafts entry and child actions; guardian — PARTIAL (mode binding only).
- [ ] `P-A-inbox` — Message inbox — SchoolTabs:Messages→ThreadInbox; all — UNREVIEWED.
- [ ] `P-A-events-calendar` — Events/calendar — `SchoolWorkspace.kt:868,878` and `SchoolPublishing.kt:96–166`; root embedded and standalone same feed (month/day/class/managed filters), all eligible — PARTIAL (mode binding only).
- [ ] `P-A-more` — More navigation — SchoolTabs:More→SchoolManagement; admin/teacher; not guardian tabs — UNREVIEWED.
- [ ] `P-A-account` — Account settings — AD-002: AccountScreen; all — UNREVIEWED.
- [ ] `P-A-profile` — Own profile — AD-003: ProfileScreen !editing && childId==null; all — UNREVIEWED.
- [ ] `P-A-profile-edit` — Personal profile editor — AD-003: ProfileScreen editing→PersonalProfileForm; all where personal data exists — UNREVIEWED.
- [ ] `P-A-child-profile` — Child profile — AD-003: ProfileScreen childId!=null&&!editing; guardian — UNREVIEWED.
- [ ] `P-A-child-profile-edit` — Child profile editor — AD-003: ProfileScreen childId!=null&&editing; guardian — UNREVIEWED.
- [ ] `P-A-security` — Account security combined — AD-004 SecurityScreen action=null; both email/password form sections. — PARTIAL (mode binding only).
- [ ] `P-A-email-change` — Change email — AD-005 SecurityScreen action=email; email change form and sent feedback. — PARTIAL (mode binding only).
- [ ] `P-A-password-change` — Change password — AD-005 SecurityScreen action=password; credential form; standalone post-change confirmation separately. — PARTIAL (mode binding only).
- [ ] `P-A-directory` — Contact directory — AD-006: DirectoryScreen current==null; all — UNREVIEWED.
- [ ] `P-A-first-message` — First contact message composer — AD-006: DirectoryScreen current!=null→FirstContactMessage; authorized — UNREVIEWED.
- [ ] `P-A-updates` — Communication feed — AD-007: CommunicationFeed; authenticated — UNREVIEWED.
- [ ] `P-A-thread` — Conversation detail — AD-008: ThreadScreen; all; split variant — UNREVIEWED.
- [ ] `P-A-message-reports` — Message moderation reports — AD-009: ReportQueue; moderation — UNREVIEWED.
- [ ] `P-A-bank` — Bank settings — BankSettings.kt:99–196; edit, proposal review, password/proof retry, discard and pending states are same guarded task; no auth redesign — PARTIAL (mode binding only).
- [ ] `P-A-fees` — Fee tariff and automatic billing settings — FeeSettings.kt:33–96; AutomaticBillingPanel; tariffs tab and automatic settings section — PARTIAL (mode binding only).
- [ ] `P-A-fee-payer` — Payer selection/editor — FeeSettings.kt:33–65,97+; payer tab and selected student form, existing capability/exit guards — PARTIAL (mode binding only).
- [ ] `P-A-issue-invoices` — Invoice issue task — IssueInvoices.kt:51–175; monthly/custom/manual selection, preview/review and confirmed receipt, inline payer repair; single existing task — PARTIAL (mode binding only).
- [ ] `P-A-family-finance` — Family finance list — FamilyFinanceScreen.kt:25–97; family absent, admin month/search and all/open invoice links — PARTIAL (mode binding only).
- [ ] `P-A-family-finance-detail` — Family finance detail — FamilyFinanceScreen.kt:54–85; family selected, child rows with payer/issue/invoice links, pagination state — PARTIAL (mode binding only).
- [ ] `P-A-invoice-list` — Invoice list — InvoiceDetails.kt:82–136; staff/guardian scoped lists, no invoice ID; same page filter state — PARTIAL (mode binding only).
- [ ] `P-A-invoice-detail` — Invoice document — InvoiceDetails.kt:137–247; selected invoice, guardian vs staff document, inline correction panel and payment/PDF/receipt links — PARTIAL (mode binding only).
- [ ] `P-A-payment` — Basic invoice payment — RecordPayment.kt:47–74,95–163; invoice ID and !advanced, simple existing confirm and exit guard — PARTIAL (mode binding only).
- [ ] `P-A-payment-advanced` — Advanced record payment — RecordPayment.kt:60–70,167–245; advanced or no invoice ID, multi-allocation/overpayment preview and confirm — PARTIAL (mode binding only).
- [ ] `P-A-receipt-detail` — Receipt document — ReceiptDetails.kt:39–123,139–249; staff/guardian document, staff inline correction/refund/history by canPost — PARTIAL (mode binding only).
- [ ] `P-A-reconciliation` — Payment history/reconciliation — Reconciliation.kt:24–54; list without selected receipt, authorized filters/record payment link — PARTIAL (mode binding only).
- [ ] `P-A-cashbook` — Cashbook — Reconciliation.kt:34 CashbookPanel tab; existing cash movement/correction forms; mode binding only — PARTIAL (mode binding only).
- [ ] `P-A-finance-staff` — Staff finance overview — FinanceReports.kt:108–285; staff scope, summaries and statement, filters/export; existing capabilities — PARTIAL (mode binding only).
- [ ] `P-A-finance-guardian` — Guardian finance overview — FinanceReports.kt:108–158; payer scope, preview invoices and history disclosure, month/child filters — PARTIAL (mode binding only).
- [ ] `P-A-stops` — Enrollment stop queue — StopQueue.kt:35–73; guardian request form/list and staff queue; student/status filters — PARTIAL (mode binding only).
- [ ] `P-A-stop-detail` — Enrollment stop detail — StopQueue.kt:74–; selected request and permission-gated decision/withdrawal — PARTIAL (mode binding only).
- [ ] `P-A-stop-reviews` — Stop financial review queue — StopReview.kt:36–74; no review ID, staff filter/list — PARTIAL (mode binding only).
- [ ] `P-A-stop-review-detail` — Stop financial review detail — StopReview.kt:75–220; selected review, inline refund/resolution preview/confirm gated by rights — PARTIAL (mode binding only).
- [ ] `P-A-broadcasts` — Broadcast hub — AD-019: BroadcastHub announcement=null non-guardian; non-guardian — UNREVIEWED.
- [ ] `P-A-notifications` — Notification center — AD-020: NotificationCenter; authenticated — UNREVIEWED.
- [ ] `P-A-unavailable` — Resource unavailable/recovery — AD-021 SchoolWorkspace.kt:705–714 ResourceUnavailable(retry), AsyncSurface Forbidden/back or Error/retry; no protected content — PARTIAL.
- [ ] `P-A-publication` — News feed — AD-022 `SchoolWorkspace.kt:656,718,842,867` → `SchoolPublicationScreen` News; feed/managed same list filter — PARTIAL (mode binding only).
- [ ] `P-A-news-detail` — News detail — `SchoolWorkspace.kt:394,836`; `SchoolPublishing.kt:132–142` selected News — PARTIAL (mode binding only).
- [ ] `P-A-news-create` — News editor create — `SchoolWorkspace.kt:656`; `SchoolPublishing.kt:144` creating&&canCompose — PARTIAL (mode binding only).
- [ ] `P-A-news-edit` — News editor edit — `SchoolPublishing.kt:137–140` selected News and canEdit — PARTIAL (mode binding only).
- [ ] `P-A-event-detail` — Event detail — `SchoolWorkspace.kt:395,837`; `SchoolPublishing.kt:132–142` selected Events — PARTIAL (mode binding only).
- [ ] `P-A-event-create` — Event editor create — `SchoolWorkspace.kt:838`; `SchoolPublishing.kt:144` creating&&canCompose — PARTIAL (mode binding only).
- [ ] `P-A-event-edit` — Event editor edit — `SchoolPublishing.kt:137–140` selected Events and canEdit — PARTIAL (mode binding only).
- [ ] `P-A-school-calendar` — School calendar settings — AD-023: CalendarScreen; school — UNREVIEWED.
- [ ] `P-A-enrollment` — Enrollment — AD-024: EnrollmentScreen; school/students — UNREVIEWED.
- [ ] `P-A-attendance-review` — Supervisor attendance review — AD-025: SupervisorAttendanceScreen; attendance — UNREVIEWED.
- [ ] `P-A-staff-attendance` — Staff attendance history — AD-026: AttendanceHistoryScreen child=null; teacher/attendance — UNREVIEWED.
- [ ] `P-A-child-attendance` — Child attendance history — AD-026: AttendanceHistoryScreen child!=null; guardian — UNREVIEWED.
- [ ] `P-A-offline-attendance` — Offline attendance — AK-021 OfflineAttendanceScreen list, loading/empty, retry and purge confirm; offlineOnly and authorized workspace variants share owner. Selected roster and excuse below. — PARTIAL (mode binding only).
- [ ] `P-A-offline-roster` — Cached attendance roster — AK-021 CachedAttendanceEditor selected sheet, readonly/locked row modes and unsent status — PARTIAL.
- [ ] `P-A-offline-excuse` — Cached child excuse — AK-021 CachedAttendanceEditor selected excuse reason; draft preservation and reconnect — PARTIAL.
- [ ] `P-A-excuse` — Child excuse — AD-028: FamilyExcuseScreen; guardian — UNREVIEWED.
- [ ] `P-A-oversight` — Class monitor — class list — AdminClassMonitorScreen.kt:94–185; no classroom; year/search; SchoolWorkspace.kt:441,467,603 legacy admin dispatch — PARTIAL (mode binding only).
- [ ] `P-A-oversight-class` — Class monitor — class dashboard — AdminClassMonitorScreen.kt:136–152; classroom selected; section tabs are regions — PARTIAL (mode binding only).
- [ ] `P-A-oversight-student` — Class monitor — student profile — AdminClassMonitorScreen.kt:128–135; student selected; pupil section tabs are regions — PARTIAL (mode binding only).
- [ ] `P-A-curriculum` — Teacher curriculum catalog and lesson list — CurriculumScreen.kt:94–231; subject/offering scope, create lesson task (canPlan); admin-only legacy subject edit not counted without a reachable entry — PARTIAL (mode binding only).
- [ ] `P-A-curriculum-guardian` — Guardian subject overview — CurriculumScreen.kt:113–158; child/enrollment scope — PARTIAL (mode binding only).
- [ ] `P-A-curriculum-history` — Guardian subject lesson history — selected offering; existing back action and list — PARTIAL (mode binding only).
- [ ] `P-A-lesson-detail` — Lesson detail — CurriculumScreen.kt:104–116,312–360; teacher/guardian, embedded permission-gated edit and publish preview — PARTIAL (mode binding only).
- [ ] `P-A-homework` — Homework list — HomeworkScreen.kt:137–204; teacher/guardian scoped groups, create task (canPlan) — PARTIAL (mode binding only).
- [ ] `P-A-homework-detail` — Homework detail — HomeworkScreen.kt:205–239; selected work, child result/chat, teacher inline editor and gradebook link — PARTIAL (mode binding only).
- [ ] `P-A-grading` — Gradebook inbox — GradebookScreen.kt:109–132; teacher class scope — PARTIAL (mode binding only).
- [ ] `P-A-grading-roster` — Gradebook work roster — GradebookScreen.kt:109–129,171–355; selected work, bulk/individual grade tasks, existing exit guard — PARTIAL (mode binding only).
- [ ] `P-A-academic-work` — Teacher teaching log — TeachingActivityScreen.kt:87–149; teaching mode, inline create/edit — PARTIAL (mode binding only).
- [ ] `P-A-activity-list` — Assessed activity list — ActivityWork.kt:43–83; activity mode or guardian, scoped list, teacher create task — PARTIAL (mode binding only).
- [ ] `P-A-activity-detail` — Activity detail — ActivityWork.kt:43–61,103–160; selected activity, guardian score or staff roster/mark editor — PARTIAL (mode binding only).
- [ ] `P-A-report` — Academic report — AcademicReportScreen.kt:85–105; teacher period/pupil search and report, guardian year selection; source links and filter states belong to same report — PARTIAL (mode binding only).
- [ ] `P-A-evaluations` — Evaluation list — EvaluationScreen.kt:80–140; staff/guardian scoped lists; existing create draft task (canGrade) — PARTIAL (mode binding only).
- [ ] `P-A-evaluation-detail` — Evaluation detail — EvaluationScreen.kt:236–322; selected record, inline draft/edit/publish/correct/history regions gated by rights — PARTIAL (mode binding only).
- [ ] `P-A-exams` — Exam list — ExamScreen.kt:82–151; teacher/guardian, groups and create task (canPlan) — PARTIAL (mode binding only).
- [ ] `P-A-exam-detail` — Exam detail — ExamScreen.kt:154–192; selected record, guardian result, inline schedule edit/review and marks roster (ExamMarksScreen.kt) — PARTIAL (mode binding only).
- [ ] `P-A-timetable` — Timetable — admin class picker — TimetableScreen.kt:175–205; no classId; SchoolWorkspace.kt:475,750 gate/dispatch — PARTIAL (mode binding only).
- [ ] `P-A-timetable-admin-week` — Timetable — admin class week — TimetableScreen.kt:207–278; selected class, date/week filters — PARTIAL (mode binding only).
- [ ] `P-A-timetable-teacher` — Timetable — teacher week — TimetableScreen.kt:138–175,207–278; no admin editor or child picker — PARTIAL (mode binding only).
- [ ] `P-A-timetable-guardian` — Timetable — guardian child week — TimetableScreen.kt:138–185,207–278; authorized child scope — PARTIAL (mode binding only).
- [ ] `P-A-timetable-build` — Timetable — admin build editor — TimetableScreen.kt:247–255; TimetableEditor.kt:39–267; no slot, queue/review/save regions — PARTIAL (mode binding only).
- [ ] `P-A-timetable-edit` — Timetable — admin occurrence editor — TimetableScreen.kt:255–270; TimetableEditor.kt:39–267; slot and date, scope/cancel regions; RoomsEditor inline at 268–297 — PARTIAL (mode binding only).
- [ ] `P-A-invitations` — Guardian invitations — AD-038/AK-059 GuardianInvitationsScreen:123–228; list, invitationId target filter, batch recipient selection/pagination/send receipt, inline reissue; one workspace with regions, permission/retry/empty state preserved — PARTIAL.
- [ ] `P-A-import` — Family import wizard — AD-039 ImportScreen.kt:72–265; stages 1–4, saved-job resume, file picker, mapping, review/row decisions, receipt/invitations; one task. Existing SchoolStepCaption, SchoolToggleRow, SchoolSubmit calls identified — PARTIAL (mode binding only).
- [ ] `P-A-assignments` — Class assignment workspace — AD-040 StaffAssignmentsScreen.kt:70–168,399–539; assigning=true, existing year/class, dated assignments and replacement/end/revoke/substitute — PARTIAL (mode binding only).
- [ ] `P-A-staff-profiles` — Staff profiles workspace — StaffAssignmentsScreen.kt:113–167,355–398; assigning=false, selected profile/lifecycle and direct-create modes — PARTIAL (mode binding only).
- [ ] `P-A-staff-provision` — Staff provisioning-only — StaffAssignmentsScreen.kt:72–80; !canEditStaff, DirectStaffAccountForm teacher,false — PARTIAL (mode binding only).
- [ ] `P-A-staff-create` — Staff account creation — StaffAssignmentsScreen.kt:126–144,260–354; teacher/admin and permission-gated role choice — PARTIAL (mode binding only).
- [ ] `P-A-staff-existing-admin` — Existing-account admin grant — StaffAssignmentsScreen.kt:133–142; ExistingAdminAccount when newStaff=existing — PARTIAL (mode binding only).
- [ ] `P-A-student-profile` — Student record — AD-041/AK-073 `FamiliesScreen` target!=null mode=students→FamilyRecord; profile form and enrollment/finance/stop links — UNREVIEWED.
- [ ] `P-A-guardian-profile` — Guardian record — AD-041/AK-073 `FamilyRecord` mode=guardians; profile/relationship editor/invite/confirmations — UNREVIEWED.
- [ ] `P-A-family-group` — Family group detail — AD-041/AK-074 `FamilyGroupScreen` group!=null; inline edit/attach/create member tasks — UNREVIEWED.
- [ ] `P-A-family-wizard` — New family wizard — AD-041/AK-075 `FamilyWizard` wizard branch; five existing stages 0–4, review toggle, previous/next/save — UNREVIEWED.
- [ ] `P-A-tasks` — School tasks — AD-042: AdminTasksScreen; admin — UNREVIEWED.
- [ ] `P-A-queue` — School work queue — AD-043: SchoolWorkQueueScreen; admin — UNREVIEWED.
- [ ] `P-A-sign-in` — Sign-in — SignInScreen.kt IdentityScreen session==null, SignInScreen: settings, 56 seal, email/password, pending/error, browser RecoveryLink; browser recovery not separate native page. — PARTIAL (mode binding only).
- [x] `P-A-password-changed` — Password changed confirmation — Android / public / AK-067 `SignInScreen.kt:IdentityScreen`, `session == null && model.passwordChanged` — STATIC_FIXED (all applicable static clauses reconciled; runtime pending).
  - [x] D01/D02/D15/D17: native page title 28/36sp/700 (`SchoolTheme.headlineMedium`), one semantic heading and polite status, single vertical scroll, top-centered max420dp, 16dp logical outer inset, 12dp gap, `safeDrawingPadding().imePadding()` at standalone owner; no tabs or duplicate title. `MainActivity` provides active `SchoolTheme` and background Surface, `InterfaceLanguageProvider` provides locale/RTL/LTR. Title and action unrestricted by maxLines/fixed height. D17 sign-in seal/fields not applicable to this distinct confirmation mode.
  - [x] D04/D20: one full-width primary `SchoolButton`, native Button semantics/indication, min48dp height, Material labelLarge 14/20sp/500; primary/onPrimary light and dark token pairs; corrected original shared Button content padding to 16dp horizontal / retained 8dp vertical in all three variants (RED 0/3 explicit bindings, GREEN 3/3). This synchronous continue action has no pending/disabled/read-only/invalid/selected input states (source-backed N/A); no additional actions or overlay. D15 runtime actual hit geometry, focus, font scaling and screen reader behavior still required.
  - [x] D11/D19/D21: `IdentityViewModel.changePassword` sets passwordChanged only after existing repository confirmation and clears session; sole action `continueToSignIn` clears flag, no protected workspace or fabricated success. `res/values{,-de}/account_security.xml` both exact localized success/action strings. No new copy, state or behavior. Evidence: prior exact source `697bbd4e653a567b66a16eb768d367a81aecb186` + containing commit's SchoolControls change; 12/12 executable source predicates, reviewed actual locale/provider/theme/callback; UI-T03-10, UI-T06-01, UI-T12-05 and all applicable frozen runtime obligations remain unrun by this audit.
- [ ] `P-A-invite-landing` — Invitation landing — InvitationScreens.kt:64–110 InvitationLanding !open/token-invalid/completed; callback dispatched by IdentityScreen. — PARTIAL (mode binding only).
- [ ] `P-A-invite-existing` — Accept invitation existing account — InvitationLanding open&&existing; email/password, original Submit, close. — PARTIAL (mode binding only).
- [ ] `P-A-invite-new` — Accept invitation new password — InvitationLanding open&&!existing; proof/new/repeat, existing-account switch, Submit. — PARTIAL (mode binding only).
- [x] `P-A-upgrade-required` — Mandatory version upgrade — Android / public / AK-069 `ReleaseVersionGate`, current version below validated minimum — STATIC_FIXED (all applicable static clauses reconciled; runtime pending).
  - [x] D01/D02/D15/D17: mandatory branch is centered bounded max420dp, 16dp inset, single scroll, 12dp gap, safeDrawingPadding once, one heading 28/36sp/700, localized version title and `RecordValues.isolate` FSI/PDI version name. `MainActivity`/InterfaceLanguageProvider inherited active background, locale/RTL/LTR; no private content or tabs when mandatory; no input/IME or sign-in seal required. No fixed text heights or truncation. Optional update stays existing in-page region, not counted here.
  - [x] D04/D20: one full-width primary SchoolButton with >=48dp native hit/visible height, 16dp horizontal padding and native labelLarge14/20/500, full native shape and Material semantics/indication; same primary/onPrimary token pair, no asynchronous busy or other unsupported control states. Existing synchronous launch, no added request or retry lifecycle. D11/D19/D20 failed external launch: original live region and existing localized browser fallback copy, corrected original Text to error foreground and bodyMedium14/20sp (Arabic21sp). RED missing semantic style -> GREEN exact role, error/canvas opaque contrast 6.83:1 / 11.03:1. Both default Arabic and German strings verified in values{,-de}/strings.xml.
  - [x] D17/D21: original validated version range, exact download URL and SHA pattern, actual minimum gate, original ACTION_VIEW target, existing catch/policy and optional content branch unchanged. No fake success, no protected view on mandatory mode; actual failure reveals existing recovery instruction. Source evidence `867c9e9033883009d646e62f188b2d920118e43f` + containing commit's exact Text change; 12/12 executable checks. UI-T09-09/10/11, UI-T11-09, UI-T12-05 and all applicable frozen runtime/device assertions remain pending.

## Declaration crosswalk — Web (51)

- [ ] WR-001 — `[locale]/account/preferences/page.tsx` — PreferencesPage -> AccountPreferences (page/variant)
- [ ] WR-002 — `[locale]/account/profile/page.tsx` — ProfilePage -> ProfileEditor (page/variant)
- [ ] WR-003 — `[locale]/account/security/[action]/page.tsx` — EmailActionPage -> EmailAction (page/variant)
- [ ] WR-004 — `[locale]/account/security/page.tsx` — SecurityPage -> AccountSecurity (page/variant)
- [ ] WR-005 — `[locale]/account/sign-in/page.tsx` — SignIn -> SignInForm; RecoveryLink; OptionalInstallLink (page/variant)
- [ ] WR-006 — `[locale]/directory/page.tsx` — DirectoryPage -> ContactDirectory (page/variant)
- [ ] WR-007 — `[locale]/install/page.tsx` — InstallSchoolApp (page/variant)
- [ ] WR-008 — `[locale]/invite/page.tsx` — Invite -> InvitationLanding (page/variant)
- [ ] WR-009 — `[locale]/layout.tsx` — LocaleLayout; viewport; metadata (shell/dispatch)
- [ ] WR-010 — `[locale]/open-notice/[id]/page.tsx` — OpenSchoolNotice (redirect)
- [ ] WR-011 — `[locale]/open/[kind]/[id]/page.tsx` — SchoolResourceLanding (page/variant)
- [ ] WR-012 — `[locale]/page.tsx` — Launch (redirect)
- [ ] WR-013 — `[locale]/school/[tab]/page.tsx` — SchoolPage; tabs; HomeGreeting; SchoolHome; Families; Children; DailyAttendance; CommunicationHub; SchoolPublishing; MoreGroup (shell/dispatch)
- [ ] WR-014 — `[locale]/school/children/[childId]/attendance/page.tsx` — ChildAttendancePage -> AttendanceHistory (page/variant)
- [ ] WR-015 — `[locale]/school/children/[childId]/excuse/page.tsx` — ChildExcusePage -> FamilyExcuse (page/variant)
- [ ] WR-016 — `[locale]/school/home/queues/[key]/page.tsx` — WorkQueuePage -> WorkQueue (page/variant)
- [ ] WR-017 — `[locale]/school/home/tasks/page.tsx` — TasksPage -> AdminWork (page/variant)
- [ ] WR-018 — `[locale]/school/layout.tsx` — SchoolLayout@10 (shell/dispatch)
- [ ] WR-019 — `[locale]/school/loading.tsx` — LoadingSchoolRoute@2 (shell/dispatch)
- [ ] WR-020 — `[locale]/school/more/academics/page.tsx` — AcademicWorkPage -> TeachingActivity (page/variant)
- [ ] WR-021 — `[locale]/school/more/assignments/page.tsx` — AssignmentPage -> StaffProvisionOnly; StaffAssignments; StaffWorkspace (page/variant)
- [ ] WR-022 — `[locale]/school/more/attendance/history/page.tsx` — StaffAttendanceHistoryPage -> AttendanceHistory (page/variant)
- [ ] WR-023 — `[locale]/school/more/attendance/page.tsx` — AttendanceReviewPage (redirect)
- [ ] WR-024 — `[locale]/school/more/bank/page.tsx` — SchoolBankPage -> FinanceNavigation; BankSettings (page/variant)
- [ ] WR-025 — `[locale]/school/more/broadcasts/page.tsx` — BroadcastPage -> BroadcastHub (page/variant)
- [ ] WR-026 — `[locale]/school/more/calendar/page.tsx` — CalendarPage -> SchoolCalendar (page/variant)
- [ ] WR-027 — `[locale]/school/more/classes/page.tsx` — ClassesPage -> ClassWorkspace (page/variant)
- [ ] WR-028 — `[locale]/school/more/curriculum/page.tsx` — CurriculumPage -> Curriculum (page/variant)
- [ ] WR-029 — `[locale]/school/more/enrollment-stops/page.tsx` — EnrollmentStopsPage -> StopQueue (page/variant)
- [ ] WR-030 — `[locale]/school/more/evaluations/page.tsx` — EvaluationsPage -> Evaluations (page/variant)
- [ ] WR-031 — `[locale]/school/more/events/page.tsx` — PublishingPage (redirect)
- [ ] WR-032 — `[locale]/school/more/exams/page.tsx` — ExamPage -> Exams (page/variant)
- [ ] WR-033 — `[locale]/school/more/fee-settings/page.tsx` — FeeSettingsPage -> FinanceNavigation; FeeSettings (page/variant)
- [ ] WR-034 — `[locale]/school/more/finance-reports/page.tsx` — FinanceReportsPage -> FinanceNavigation; FinanceReports (page/variant)
- [ ] WR-035 — `[locale]/school/more/grading/page.tsx` — GradebookPage -> Gradebook (page/variant)
- [ ] WR-036 — `[locale]/school/more/homework/page.tsx` — HomeworkPage -> Homework (page/variant)
- [ ] WR-037 — `[locale]/school/more/invoices/page.tsx` — InvoicesPage -> FinanceNavigation; FamilyFinance; InvoiceDetails (page/variant)
- [ ] WR-038 — `[locale]/school/more/issue-invoices/page.tsx` — IssueInvoicesPage -> FinanceNavigation; IssueInvoices (page/variant)
- [ ] WR-039 — `[locale]/school/more/message-reports/page.tsx` — MessageReportsPage -> ReportQueue (page/variant)
- [ ] WR-040 — `[locale]/school/more/news/page.tsx` — PublishingPage -> SchoolPublishing (page/variant)
- [ ] WR-041 — `[locale]/school/more/notifications/page.tsx` — NotificationsPage -> NotificationCenter (page/variant)
- [ ] WR-042 — `[locale]/school/more/oversight/page.tsx` — OversightPage -> AdminClassMonitor (page/variant)
- [ ] WR-043 — `[locale]/school/more/receipts/page.tsx` — ReceiptsPage -> ReceiptDetails; FinanceNavigation; Cashbook; Reconciliation (page/variant)
- [ ] WR-044 — `[locale]/school/more/record-payment/page.tsx` — PaymentPage -> FinanceNavigation; RecordPayment (page/variant)
- [ ] WR-045 — `[locale]/school/more/reports/page.tsx` — AcademicReportPage -> AcademicReport (page/variant)
- [ ] WR-046 — `[locale]/school/more/stop-reviews/page.tsx` — StopReviewsPage -> FinanceNavigation; StopReview (page/variant)
- [ ] WR-047 — `[locale]/school/more/timetable/page.tsx` — TimetablePage -> Timetable (page/variant)
- [ ] WR-048 — `[locale]/school/more/updates/page.tsx` — UpdatesPage -> CommunicationFeed (page/variant)
- [ ] WR-049 — `[locale]/school/students/import/page.tsx` — FamilyImportPage -> FamilyImport (page/variant)
- [ ] WR-050 — `[locale]/staff/access/page.tsx` — StaffAccessPage (redirect)
- [ ] WR-051 — `[locale]/staff/invitations/page.tsx` — FormerInvitationPage (redirect)

## Declaration crosswalk — Android WorkspacePage (43)

- [ ] AD-001 — Tabs — SchoolTabs; SchoolShell
- [ ] AD-002 — Account — AccountScreen
- [ ] AD-003 — Profile — ProfileScreen
- [ ] AD-004 — Security — SecurityScreen
- [ ] AD-005 — Credential — SecurityScreen
- [ ] AD-006 — Directory — DirectoryScreen
- [ ] AD-007 — Updates — CommunicationFeed
- [ ] AD-008 — Thread — ThreadScreen; Conversation
- [ ] AD-009 — MessageReports — ReportQueue
- [ ] AD-010 — Bank — BankSettings
- [ ] AD-011 — FeeSettings — FeeSettings
- [ ] AD-012 — IssueInvoices — IssueInvoices
- [ ] AD-013 — Invoices — InvoiceDetails; FamilyFinanceScreen
- [ ] AD-014 — Payment — RecordPayment
- [ ] AD-015 — Receipts — ReceiptDetails; CashbookPanel; Reconciliation
- [ ] AD-016 — FinanceReport — FinanceReports
- [ ] AD-017 — Stops — StopQueue; StopRequest
- [ ] AD-018 — StopReviews — StopReview
- [ ] AD-019 — Broadcasts — BroadcastHub
- [ ] AD-020 — Notifications — NotificationCenter
- [ ] AD-021 — ResourceUnavailable — SchoolWorkspaceContent existing recovery branch
- [ ] AD-022 — Publication — SchoolPublicationScreen
- [ ] AD-023 — Calendar — CalendarScreen
- [ ] AD-024 — Enrollment — EnrollmentScreen
- [ ] AD-025 — AttendanceReview — SupervisorAttendanceScreen
- [ ] AD-026 — AttendanceHistory — AttendanceHistoryScreen
- [ ] AD-027 — OfflineAttendance — OfflineAttendanceScreen
- [ ] AD-028 — Excuse — FamilyExcuseScreen
- [ ] AD-029 — AcademicMonitor — AdminClassMonitorScreen
- [ ] AD-030 — Curriculum — CurriculumScreen
- [ ] AD-031 — Homework — HomeworkScreen
- [ ] AD-032 — Gradebook — GradebookScreen
- [ ] AD-033 — AcademicWork — TeachingActivityScreen; ActivityWork
- [ ] AD-034 — Report — AcademicReportScreen
- [ ] AD-035 — Evaluations — EvaluationScreen
- [ ] AD-036 — Exams — ExamScreen; ExamMarksScreen
- [ ] AD-037 — Timetable — TimetableScreen; TimetableEditor
- [ ] AD-038 — Invitations — GuardianInvitationsScreen
- [ ] AD-039 — Import — ImportScreen
- [ ] AD-040 — Assignments — StaffAssignmentsScreen
- [ ] AD-041 — Family — FamilyWorkspace; FamiliesScreen; FamilyGroupScreen; FamilyWizard
- [ ] AD-042 — AdminTasks — AdminTasksScreen
- [ ] AD-043 — Queue — SchoolWorkQueueScreen

## Root variant crosswalk (14 seeds)

- [x] W-ROOT-home — WR-013 SchoolHome/HomeGreeting; all; persona branches AdminWork, TeacherHome, GuardianHome; asOf and scope are states. DISPATCH_BOUND only; page predicates remain open.
- [x] W-ROOT-students — WR-013 Families; admin with placement; student/family selection and embedded invitation workspace conditional on batchId/invite. DISPATCH_BOUND only; page predicates remain open.
- [x] W-ROOT-attendance — WR-013 Attendance; teacher; class/date/roster modes, not additional routes. DISPATCH_BOUND only; page predicates remain open.
- [x] W-ROOT-children — WR-013 Children; guardian; selected child/scope, links to child modes. DISPATCH_BOUND only; page predicates remain open.
- [x] W-ROOT-messages — WR-013 CommunicationHub/ThreadInbox; all; thread and admin broadcast-compose; legacy feed/calendar/broadcast redirects. DISPATCH_BOUND only; page predicates remain open.
- [x] W-ROOT-calendar — WR-013 SchoolPublishing event embedded; all; selected UUID/create permission, day/filter states. DISPATCH_BOUND only; page predicates remain open.
- [x] W-ROOT-more — WR-013 More; admin/teacher, capability-filtered sections; guardian redirects preferences. DISPATCH_BOUND only; page predicates remain open.
- [x] A-ROOT-home — SchoolShell.tabsFor/SchoolWorkspace.SchoolTabs/SchoolHomeScreen; all; AdminHome/TeacherHome+HomeUpdates/GuardianHome. DISPATCH_BOUND only; page predicates remain open.
- [x] A-ROOT-students — SchoolTabs.FamiliesScreen; admin with rights.students; enrollment/import/payer/invoice/stop actions retain capability gates. DISPATCH_BOUND only; page predicates remain open.
- [x] A-ROOT-attendance — SchoolTabs.DailySheetScreen; teacher; class/date/reselection, offline/history navigation. DISPATCH_BOUND only; page predicates remain open.
- [x] A-ROOT-children — SchoolTabs.ChildrenScreen; guardian; selected scope and actual child action callbacks. DISPATCH_BOUND only; page predicates remain open.
- [x] A-ROOT-messages — SchoolTabs.ThreadInbox; all; thread, directory, admin compose menu/broadcast. DISPATCH_BOUND only; page predicates remain open.
- [x] A-ROOT-calendar — SchoolTabs.SchoolPublicationScreen event embedded; all; selection and event actions. DISPATCH_BOUND only; page predicates remain open.
- [x] A-ROOT-more — SchoolTabs.SchoolManagement; admin/teacher; rights-gated school, finance, moderation and offline entries; no guardian tab. DISPATCH_BOUND only; page predicates remain open.

## Latest checkpoint

- 2026-12-14: previous exact-head `cc50cea09589147d08811af79ae80f9dd2b536d0` read back (offline connection closure; 56/56 protected and 8/8 frozen blobs). OF-001/003 focused partial batch: RED 0/18, GREEN 18/18 executable source predicates; platform dataset copied verbatim from OF-005 (same existing Shell classifier), immediate localized structural title/actions, original recovery primary/secondary and destructive lock roles, three-line record row title/date isolation/actual existing confirmed timestamp, row/support typography, native picker min52/56, label gap8, field horizontal14/16 and textarea min112; save feedback success/error foreground from actual existing write result. Existing leave/path/authorization/reconnect and lock confirmation/persistence sequences retained, no network/cache/storage changes. Connection selectors extended without changing connection cascade. Initial neutral/system-theme offline fallback retained. D11 pending/slow/authorized refresh and CR-13 actual pending geometry, confirmation equivalence, selected mode full clause review remain open; no page promoted. 3/215 provisional (1.40%), Web 1/108, Android 2/107. No local compile, runtime or device acceptance. Evidence prior SHA + containing commit; read back next.

- 2026-12-14: previous exact-head `2970316870422e241696ee3e770f8e623f928e5c` error-role read-back verified, 56/56 protected and 8/8 frozen blobs matched; preceding `867c9e...` automatic CI cancelled when superseded, no pass claim. OF-001/005 source RED 0/10 required bindings, GREEN 18/18 combined predicates: original offline CSS geometry, safe horizontal insets, platform typography and palette roles, primary/secondary retry/back and pressed/focus, real localized/public markup and original recovery handlers. `connection.mjs` presentation-only platform dataset uses exact current Shell adapter expression; existing neutral default kept when adapter not available; no cached asset list, recovery/storage/network/logic changes. 14/14 opaque label-pair contrasts >=4.5 (min 5.09:1). First Web page `P-W-offline-connection` static closed; Web 1/108, Android 2/107, total 3/215 (1.40% provisional). Remaining offline attendance pages not promoted, their adapter and state-specific rules still require review. Read back candidate next, then OF-002/003. No local compile, runtime/device acceptance for containing commit.

- 2026-12-14: previous exact-head `867c9e9033883009d646e62f188b2d920118e43f` read-back confirmed all three SchoolButton padding bindings and first checked named page; 56/56 protected and 8/8 frozen blob identities matched. AK-069 mandatory upgrade branch reconciled across D01/D02/D04/D11/D15/D17/D19/D20/D21 and actual conditional error. Original failure Text inherited generic body/ink; now explicit error semantic foreground and supporting bodyMedium, retaining polite status, existing localized recovery instruction and original failure predicate. RED missing role / GREEN 12/12 combined source predicates, opaque error/canvas light/dark contrast 6.83:1 / 11.03:1; only that Text declaration changed; version policy, validation, destination, optional content unchanged. `P-A-upgrade-required` static closed; Web 0/108, Android 2/107, total 2/215 (0.93% provisional). No local compile or rendered/runtime evidence for containing commit. Next OF-004/005 after exact candidate read-back.

- 2026-12-14: previous exact-head `697bbd4e653a567b66a16eb768d367a81aecb186` row/compact/supporting candidate read-back 10/10 executable predicates (platform row/compact variables, wrap owner, supporting role, toolbar and shell owners, removal of superseded overrides); 56/56 protected baseline blob identities and 8/8 frozen manifest blobs verified. Automatic [Performance regression](https://github.com/ahmedmohameda7222-ship-it/Madrasty-el-arabia/actions/runs/49183475623) and [Native reference parity](https://github.com/ahmedmohameda7222-ship-it/Madrasty-el-arabia/actions/runs/49183475573) concluded success at that SHA; other two skipped. New D04 shared `SchoolButton` original Material calls now explicitly bind 16dp horizontal padding (existing Material default 24dp; preserve vertical 8dp) for primary/secondary/destructive, RED 0/3 -> GREEN 3/3. First complete named static page `P-A-password-changed`: 12/12 source predicates and individual evidence above. No local checkout, compile, runtime/device claim for new commit; ordinary CI may run. Inventory unchanged: Web 0/108, Android 1/107, total 1/215 (0.47% provisional, denominator pending). Next exact owner AK-069 ReleaseVersionGate after read-back. Reopen this page if subsequent shared changes invalidate its evidence.

- 2026-12-14: D01 row/compact/supporting source slice: actual ThreadInbox row title and ContactDirectory person/office rows follow platform row tokens 17/23/600 iOS and 16/24/600 Android; long primary names wrap rather than clamp/ellipsis, no fixed height added. ContactDirectory contexts/labels use platform and Arabic supporting tokens. Existing thread toolbar h2 and Shell collapsed duplicate title map compact tokens 17/23/600 or 22/28/600; contact dialog still supplies full title and accessible route, collapsed duplicate remains aria-hidden. Removed four superseded declarations/overrides (including duplicate weight and narrow inbox title rule), no new selector or render behavior. Original source checks 10 edits plus two shared token insertions, candidate read-back pending; no rendered layout claim. Next: continue effective title-role classification and D04–D22 actual consumer assertions. Prior commit Android CI 49183308269 in progress when last read; 108/107 provisional, zero fully certified.

- 2026-12-14: 14/14 root dispatch seeds source-bound against WR-013, SchoolHome, CommunicationHub, SchoolShell.tabsFor, SchoolWorkspace.SchoolTabs/SchoolManagement and SchoolHomeScreen. No new named-page count or full page certification. D01: source RED/GREEN 10/10 original declaration corrections (5 large title sites and 5 supporting sites); shared large-title size/line values beside existing supporting variables in school.css, default 34/41, Android 32/40; weight 700, relative units. Child identity, home updates, calendar agenda and effective inbox preview supporting size/line/400 follow existing platform and Arabic tokens. Preserve original selector scopes, title opacity, wrapping and clamping; generic heading role classification, narrow-width variants and runtime measurement remain open. No additive override. Exact-head Android unit tests/debug build succeeded at `80e57fc9348482eba26171c3c13613e256fe1f55` [run 49182441218](https://github.com/ahmedmohameda7222-ship-it/Madrasty-el-arabia/actions/runs/49182441218) and `e84f2e1a61b33a5b31a24746470f5c6a31ea1299` [run 49182816023](https://github.com/ahmedmohameda7222-ship-it/Madrasty-el-arabia/actions/runs/49182816023); the latter performance run 49182816079 was queued when inspected. New candidate CI not yet verified. 108 Web + 107 Android provisional; zero named pages certified.

- 2026-12-14: source-bound invitation workspace and unavailable/update modes. WR-011 SchoolResourceLanding has only redirect/notFound (no custom page); WR-019 LoadingSchoolRoute is a transient fallback. WR-013 InviteWorkspace is appended to Families for batchId/invite query, not separate named page; AD-038 batch and reissue are regions of GuardianInvitationsScreen. Ruling: no extra page count for filter/detail region or framework error; 108 Web + 107 Android provisional, zero certified. D04/CR-13 WF-053 four actual async callsites lacked reserved slot: recipient pagination, batch send, list pagination, reissue. RED 4/GREEN 4; presentation-only pendingAction identifies actual control, all original shared pending/selection/revision/handler guards preserved, localized loading for reads and pending for writes. AK-069 mandatory version gate RED 3/GREEN 3 title 28/36/700, gap12 and shared primary button; optional banner unchanged, no version or URL logic edits. Prior password-confirmation placement anchor corrected from AK-066 to AK-067. Source-only, CI evidence pending at containing commit. Next as above.

- 2026-12-14: previous exact-head `389a84c43b6154a94458c395439ee6a338aaeecb` offline CSS 5/5 reread; automatic Performance regression run 49182257650 queued, other workflows skipped. D01/D02/D04/D15/D17 STATIC_FIXED AK-067 password-changed standalone view: RED 6/GREEN 6 compact 16dp inset, bounded centered 420dp, vertical reflow, headlineMedium 28/36/700, heading + existing polite feedback, shared primary button with same continue callback. No credential/session change. Owner approved CI rather than local Git; Ruling: add only a same-repo PR branch-specific `static-audit-android` compile/unit job to existing native-reference-parity workflow, exact PR head checkout, read-only permissions, existing pinned SDK/Java/Gradle commands and retry script. No emulator, deployment, release, broad manual CI dispatch, existing job edits or test weakening. CI pending until exact-head successful. This is verification infrastructure, not runtime acceptance. No named pages certified. Evidence at containing commit.

- 2026-12-14: previous exact-head `6e9d755f19ba5960c9083db63ab9139d15067c6b` automatic [Performance regression](https://github.com/ahmedmohameda7222-ship-it/Madrasty-el-arabia/actions/runs/49177995157) succeeded including pnpm check:types, pnpm build:web, domain-regression policy/finance/school/academics/communication and browser integration jobs. Supersedes older policy failure only for that head. Other workflows skipped; Android compile not verified. Owner authorized CI in lieu of local Git; use ordinary automated checks, no broad manual runtime acceptance. Bound 23 existing public/security/offline rows and four selected cached-record modes; provisional 108 Web + 107 Android named entries, zero fully certified, denominator still open. D01/D17 OF-001 offline CSS RED 5/GREEN 5: inset.android light token #EDF2EF (formerly tonalSurface #E8EEEB), page/section titles 28/34/700 and 22/28/600, button/link weight 600. Ruling: preserve existing Android-neutral standalone palette and network-independent font fallback; no additional fetch, no HTML/script/service-worker or storage changes. No runtime evidence for containing commit. Next as above.

- 2026-12-14: class monitor and timetable source branches bound at `1a8456d0c72c005edb2d4d2fae39dbf569f71fcc`: three monitor views per platform (class list, dashboard, pupil profile); six timetable modes per platform (admin picker/week/build/occurrence edit, teacher week, guardian week). Section tabs, scopes, queue/review/cancel/date and inline rooms editing remain regions. Admin oversight and timetable route capability gates read on Web and native workspace; legacy academic admin redirects not counted again. Provisional 106 Web + 105 Android unique named rows; zero certified. D04/CR-13/D19 STATIC_FIXED: Web TimetableEditor preview requests POST /school/timetable/preview for validation only, not a save; switched preview NativeButton busy status from common.pending to common.loading (RED 1/GREEN 1); save/cancel status and request/operation lock unchanged. Android SchoolSubmit has a reserved slot but uses default pending copy; remains open. No compile/render/runtime acceptance. Evidence at containing commit.

- 2026-12-14: D04/CR-13/D19 read-action status correction at `a28aef535a10a91d09177b92cb03e8f24c2747a5`. Six pagination callsites in academic `shared.tsx`, `Curriculum.tsx` (2), `TeachingActivity.tsx`, `Families.tsx`, `FamilyGroups.tsx` incorrectly announced saving; switched only those existing NativeButton busyLabel values to dictionary.loading (existing Arabic/German loading strings). JS predicate on NativeButton lines containing the actual more handler: RED 6 pending, GREEN 0 pending / 6 loading; exactly six lines changed; saving actions untouched. No new strings, handlers, workflow or runtime claim. Inventory unchanged: 99 Web + 98 Android provisional, zero certified. Evidence at containing commit.

- 2026-12-14: Staff and Import owner branches bound at `92a5a8594bad4ddfb9f96b67b0c527023e354b81`; provisional 99 Web + 98 Android named rows, not final denominator. Staff profile/list inline edit and lifecycle regions retained; create/existing-account flows separately bound. Import 4 sequential stages count as one wizard. D04/CR-13 STATIC_FIXED (bounded): WF-074 StaffAssignments ProfileForm/AssignmentForm save (2); WF-076 StaffWorkspace profile save and lifecycle confirm (2); WF-068 FamilyImport upload/mapping/commit (3). Original label, form/click type, handler, validation, disabled and revision guards retained. Import already has shared pending state used for history/resume/reinspection/row decisions; Ruling: identify only the three stage submit actions with presentation-only pendingAction, reserve independent slots, retain global fallback status for other operations, hide duplicate progress semantics during active stage action. No change to request lifecycle, stage progression, file parsing, review, commit, permissions or API. RED 7 missing reserved slots; GREEN 7 callsite bindings + exclusive fallback predicate. Staff predicate initially incorrectly counted existing AssignmentCard save as a new replacement; corrected verification to require delta +2 and zero old callsites, no source change for the predicate fix. Existing Android Import SchoolStepCaption/SchoolToggleRow/SchoolSubmit present (source evidence only); Android staff lifecycle dialog and remaining controls open. No compilation or runtime acceptance. Evidence at containing commit.

- 2026-12-14: Finance actual owner branches bound at `fb08b51a6c11816c65ef6615b2453d31fc5efbb6`; provisional 96 Web + 94 Android named rows (no certified pages). Basic/advanced payment and family/review detail split; tariff/automatic and payer modes bound; preview/review, receipt history and inline forms remain regions of original task. D04/CR-13 STATIC_FIXED: WF-036 FinanceReports CSV export (payer and staff), WF-045 StopReview RefundForm/ResolutionForm confirm, AK-043 FinanceReports ExportStatement. Original handlers, validation, disabled and revision guards retained; use NativeButton/SchoolButton with 20+8 reserved slot and localized existing loading (export) or pending (save) status. Native export still launches original CreateDocument and retains request lifetime/actor checks, no storage/network changes. Source predicate RED 4 Web + 1 Android, GREEN 5/5. No runtime, compilation or manual CI. Evidence at containing commit. Next as above.

- 2026-12-14: source-bound academic list/detail/roster branches at `8f9b1f8d2ba44a9367aeab5bb9f2f470c6269225`. Provisional 91 Web + 88 Android named rows; inline forms and filter states remain regions, not invented pages. Admin subject editing reachability, monitor/timetable and internal task variants remain pending. D04/CR-13 STATIC_FIXED (bounded slice): six academic async callsites lacked reserved busy indicator: WF-010 shared AcademicPageItems pagination, WF-003 Curriculum catalog/program pagination and publish confirmation, WF-005 ExamMarks batch publish, WF-009 TeachingActivity plan pagination. Existing NativeButton with localized dictionary.pending, original label/handler/type, busy guard preserved by NativeButton disabled=disabled||busy, separate revision guard retained on ExamMarks. Exact callsite predicates RED 6, GREEN 6; source-only. No API/request, validation or workflow changes. No local compilation (Git DNS still fails exit 128); no runtime or CI acceptance. No named page certified. Evidence at containing commit.

- 2026-12-13: previous exact verified head `07afe287aca62d96c82dda0088bc8c22568e7327` (Compose slots re-read 2/2; 66 Web + 67 Android initial entry rows, unique IDs). Family-owner binding expands actual list/detail/wizard branches; inline task forms stay under their containing page and five sequential wizard steps are one page, not five pages. AD-041 FamilyWorkspace is a wrapper, not a duplicate page. Source-only D01 palette/contrast checks passed; 9 Web family pending callsites corrected. Final denominator still unbound, 0 named pages fully certified. Evidence at containing commit. No local compile, runtime/device or CI run.

- 2026-12-13: all 48 Web route declarations and Android root/workspace dispatch read at `283112ae077fec88fcb833131557daf188780445`; 66 Web and 67 Android source-bound entry/mode rows added (not final denominator, no page closed). Actual mode expansion remains open. Prior Android button/PDF batch independently re-read at that SHA; exact disabled pairs 3/3 and PDF slot predicate passed; protected/frozen guard 56/56 and 8/8. This batch maps two used Material slots in SchoolTheme (RED 0/2 -> GREEN 2/2), source-only. Evidence for edits is containing commit; no compilation, rendered or CI claims.

- 2026-12-13: Android shared filled-button disabled-pair and Finance PDF pending-slot static slice. Prior exact verified branch HEAD `923ec75e925c4e620604fee8804d61f1696fe8e6`: six corrected CSS blobs read back, 16 zero-tracking replacements, protected 56/56 and frozen 8/8 at candidate tree. Current batch source evidence in containing commit; JS RED/GREEN verified before commit; no compilation/device/CI claims. Next: continue inventory, D01 effective type roles and contrast, then remaining control states. No named-page completion promoted.

- 2026-12-13: D01.2 negative-tracking slice; inspected pinned source, actual consumers, placement IDs and CSS import order in `[locale]/layout.tsx`. Local `git ls-remote` exit 128 (DNS github.com), so GitHub connector + executable JS source predicates only; no local build or CSS render. 56 protected paths mapped from placement rows; 8/8 frozen blobs matched at parent. Last independently read head before this atomic batch: `dd7a7e17b984785836c695969788d4f165dd4d13`; evidence for the corrections is the containing commit (self-SHA cannot be embedded). No named pages closed; denominator pending. Next as above.

- 2026-12-13: PR #51 consolidated into `825fa909490c239b0f228caf82fd19c29b9809ef`, exact tree confirmed; static-only branch initialized with this compact progress file. Frozen manifest 8/8 matches; 56 protected paths present. No product file edits, no page/requirement completion promoted, no fresh build or acceptance run. Next action above.

- 2026-12-13: prior exact verified head `f10745aa280ef45e1f8e4b7dc249775de0f037ee` (fourth batch read-back: pending-label callsites 3/5/2 including existing wizard, original changing label absent). Children scoped page (not one per selected child), Web profile and publication branch modes, Android publication branch modes bound; feed/managed and calendar filters remain states; embedded and standalone event feed counted once. Provisional named rows 82 Web + 79 Android; denominator pending, no whole page certified. D01 section headings corrected at original owner; RED/GREEN 4/4. Evidence at containing commit. No local compilation or runtime acceptance.

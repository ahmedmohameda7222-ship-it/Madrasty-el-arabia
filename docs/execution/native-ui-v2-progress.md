# Native UI V3 — Progress and session handoff

**Design approval:** owner instructed “Tmam start” following the V3 approval/plan prompt on 2026-12-11; V3 approved collectively for plan publication. **Execution approval: GRANTED 2026-12-12; see current owner ruling below.** No product code, real application tests, compatibility probes, device review, merge or deployment authorized/executed in this planning phase. The frozen documents retain their original status language as historical provenance; this ledger records later owner decision without modifying their original bytes.

- Baseline main: `1821d9f47fffa7729badf8465ed875225d442163`, tree `9c6ee27f034665ed63cc33caff52e901681097c7`.
- Feature branch: `feat/native-ui-v3-2026-12-11`. Frozen-design commit: `20fb2f01394b726a79b81417cde1e5593c90570d` (8 exact V3 files, byte-identical verified Git blobs).
- Plan: `docs/superpowers/plans/2026-12-11-native-ui-v2.md`; task registry and consumer bindings next to it. Scope: D01–D22, B00–B10, 48 task cards, 130 scenario owners, 276 consumer/copy row bindings, 56 protected rows, 175 numbered trace records + 12 additional areas, 250 static scene seeds, 181 consumer-region seeds, 16 VR targets, 6 compatibility gates.
- Branch protection: classic read returned 403; rulesets returned empty list, not proof of no required checks. Merge policy UNKNOWN, must verify at B00/final.
- Existing authenticated native runner hardcodes legacy AuthenticatedJourneyTest. B00-04 must bind V3 class/method selector safely and test it; new CI workflow is a planning requirement, not currently executed.
- Original missing Placement JSON not recovered; reconstructed file lookup from verified Markdown included in V3 screen catalog.

## Batch state

| Batch | State | Next gate |
|---|---|---|
| B00 | SUPERSEDED — not passed | Affected checks incorporated into B01–B10; archive PR #49 |
| B01 | IMPLEMENTED_UNVERIFIED | Rendered design tokens/typography/icon states |
| B02 | IN_PROGRESS | Shell/navigation/guard and inset integration |
| B03 | NOT_STARTED | Controls/grouped rows/hit targets |
| B04 | NOT_STARTED | Forms/overlays/busy and preservation rechecks |
| B05 | NOT_STARTED | Motion/gesture and fallback evidence |
| B06 | NOT_STARTED | Actual loading/feedback/offline branches |
| B07 | NOT_STARTED | Calendar/dense/finance/academic consumers and rechecks |
| B08 | NOT_STARTED | Chat/media consumers and rechecks |
| B09 | NOT_STARTED | Every remaining consumer, scene, visual and physical/performance evidence |
| B10 | NOT_STARTED | Single-candidate full applicable tests and mandatory checks |

**Counters:** application tests run 0; compatibility gates run 0/6; actual scene captures 0; visual targets independently accepted 0/16; product tasks accepted 0. Planning file/hash/structure validation is not application test evidence.

## Next exact step

B01-01: run focused UI-T01-01 dark New Chat color RED on real isolated browser; then correct only the affected approved semantic colors; continue remaining B01 assertions. No product code changed at this checkpoint.

## Append-only checkpoint template

```
UTC timestamp:
Owner execution approval reference:
Task / Batch / status:
Branch / tested SHA / clean or unrelated changes:
Actual permitted file IDs / exact paths and regions:
Fixture / scene / platform instances:
RED or BASELINE_PASS evidence (command, observed result, run ID):
GREEN / cumulative regression / build evidence:
Visual/motion/physical review, reviewer, exact artifact digest:
Trace record and consumer instance closure:
Cross-phase pending IDs / blockers:
Commit / CI exact run IDs and statuses:
Next ready task / exact resume action:
```

Never overwrite earlier evidence or claim completion from source inspection alone. Update this ledger and task-instance evidence after each verified slice; use actual commits and output, not expected future results. Plan publication and approval are distinct from implementation, acceptance and release.


## Owner execution ruling — 2026-12-12 (PR #50)
The owner approved implementation and explicitly removed B00 as a standalone prerequisite; its historic evidence remains on closed, unmerged PR #49 at 1d9799a1700abfb8fadd55ff2fcef626f14f0068. This limited execution-order ruling overrides contradictory B00-entry, branch-name and approval-pending text in the original plan, AGENTS, workflow and registries; it does not change design decisions, acceptance assertions, required coverage, protected paths, or release gates. Start B01 now on `feat/native-ui-v3-implementation-2026-12-12` from exact approved plan SHA 647d79d5431e1208d794f51da674afb94a11101f; the 20-file original packet remains in history. Do not copy the large B00 QA framework or repeat a global preflight. Use existing isolated fixture/CI infrastructure and smallest task-specific tests; record affected source/fixture, capture necessary original baseline before changes (use pinned main or archived evidence if already affected), verify G1–G6 only before dependent optional features. Preserve all D01–D22, exact tokens, placement, all applicable 130 cases/consumer bindings and scene coverage; B09 integrates and reconciles remaining coverage, B10 tests one final candidate. Focused RED→GREEN before/after each change, cumulative related tests at each batch, no fake passes, no change to backend/auth/permissions/API, no merge/deploy. Independent visual and physical-device acceptance remain pending until genuinely verified or owner-adjudicated as permitted by the frozen design. Record brief evidence and exact next task in the dedicated progress ledger after each slice. B00 is SUPERSEDED, not PASS.

### B01-01 checkpoint
- Source: `apps/web/src/app/native-polish.css` `.comms-hub .final-new-chat` uses hardcoded white; `school.css` dark `--on-primary` differs from frozen #07382E. Existing guardian-de fixture, real /de/school/messages and accessible New Chat link. First focused test committed; CI results pending. Scope is one UI-T01-01 consumer, not full case acceptance. Next: read exact RED, implement minimal semantic mapping, run GREEN and continue remaining B01-01 cases. Local checkout/physical devices/independent reviewer unavailable; required CI and real acceptance remain open.


## Owner execution authority — 2026-12-12, implementation-first (PR #50)
The latest owner directive supersedes historical B00 and per-task TDD/runtime scheduling for this implementation stage only. B00 remains SUPERSEDED, not passed. Implement all 41 authorized production cards in existing order, including B09 production work, with focused static source/diff review; no new tests, runtime campaigns, manual CI triggers/polling, merge or deployment. Existing tests, required checks, frozen documents, 56 protected file IDs and business behavior remain unchanged. Runtime/acceptance verification, B09-04/B09-05/B10-01 QA and defect correction are QA_PENDING_CODEX. Do not mark unverified work passed.

### B01-01 — IN_PROGRESS: shared palette checkpoint
- Base: `b6215bb1662cf5e09cbc5535333eca8e667e0def`. Changed only authorized CS-002, CS-003, AK-089 and the two progress ledgers. D01/D20 semantic palette definitions, base focus outline and existing web platform palette overrides aligned; New Chat foreground now uses the existing on-primary variable; Android existing Material scheme and scoped palette values aligned to the frozen pairs. Theme selection, component APIs and behavior are unchanged. Static diff only; no runtime validation performed.
- UI-T01-01: owner reports prior Chromium/WebKit RED (#FFFFFF instead of #07382E); existing test retained, not rerun. This is not a full-case pass. UI-T01-03 and UI-T01-12 remain open. No acceptance or compatibility gates claimed.
- Remaining B01-01: inspect and migrate actual shared control states/boundaries in school CSS, scoped shell/NativePolish/SchoolWorkspace, calendar local palette, staff and finance controls; inspect theme continuity and existing callers, then finish the remaining consumer bindings. No new runtime architecture. Continue with CS-009 Calendar.module.css palette and control-boundary mappings against D01, then CS-010, CS-006 and shared consumers. Inspect each applicable source/record before edits.
- Verification: QA_PENDING_CODEX. Frozen specification/plan retrieved from pinned HEAD, but complete line-by-line normative review and all consumer reconciliation remain outstanding; do not infer full coverage from retrieval.
- Commit checkpoint: the commit containing this ledger entry (parent `b6215bb1662cf5e09cbc5535333eca8e667e0def`).

### B01-01 — IN_PROGRESS: calendar/staff/finance semantic consumers
- Parent `186b5b87794cac8dea2c656a512dc52c581bac56`. CS-009 removes independent calendar palette; uses shared theme colors, status pairs and functional outlines (calendar event markers retain existing category distinctions: teaching primary, additional success, closure error, class scope warning). Existing calendar DOM, date semantics, callbacks, control sizes and modal behavior remain untouched; grid/selection geometry and overlay migration remain B03/B04/B07 work. CS-010 staff control palette, status, avatar and field outline mappings; CS-006 finance selection/status/field/error/focus/switch colors; CS-003 shared field boundaries and primary pressed/disabled auth colors. No new tests or runtime execution.
- Static check: existing Calendar/Staff call sites and shared CSS selectors inspected; no TSX/Kotlin API or data flow change in this slice. Remaining: actual shared control consumers and focus/disabled variants, native PolishRow selection colors/indicators and shell theme-color/first-paint behavior, inspect other applicable B01-01 records. Later owner integration cards retain complete consumer scope. No acceptance passed; QA_PENDING_CODEX. Next: read exact Shell theme effect and native theme wrappers/PolishRow consumers; migrate frozen theme continuity and shared color state defects without changing navigation or domain logic. Commit checkpoint is commit containing this entry.

### B01-01 — IN_PROGRESS: theme continuity and native selected text
- Parent `d58fdb0e8b66bd0731eed856e917fe27475b2951`. WU-013 emits existing server-resolved theme preference as a shell data attribute. CS-003/CS-002 root theme selectors use existing hydrated document attribute first, and server-rendered shell preference before hydration through :has() inside forgiving :is(); existing layout-effect and media listeners remain intact. Existing :has() use was inspected in CSS; unsupported-selector fallback retains the hydrated document path. No new theme storage, route or draft lifecycle change. Platform detection/chrome metadata still use the existing hydration path; initial frame, public/offline and cross-browser continuity remain unverified.
- AK-089 removes duplicate workspace palette copy after static equality comparison of all overridden fields with light/dark parent values; existing shape override and outer theme priority retained. AK-084 selected row headline/support text use onSecondaryContainer, with unselected Text defaults preserved. Actual icon/indicator and all selected consumers still require review; no runtime parity claim.
- Static review only; no acceptance passed; QA_PENDING_CODEX. Next: finish B01-01 shared control state, outline and theme consumers (including SchoolWorkspace, selected/pressed/disabled variants and native leading/trailing content), reconcile case bindings UI-T01-01/03/12 and then continue B01-02. Do not start new planning or testing.
- Commit checkpoint: commit containing this entry.

### B01-01 — IN_PROGRESS: shared web conversation and hero semantic palette
- Parent `0dc95364ae1845c2367ec81a3a03b44a2bfb9431`. CS-003/CS-002 conversation canvas, bubble and per-side timestamp colors now use frozen D01 chat tokens rather than separate light/dark thread palettes. Incoming and outgoing text remain readable without timestamp opacity; thread timestamp is 12px. Recording dot/discard and existing account-scoped chat navigation badge use error and primary/onPrimary respectively. Guardian hero and its action use the existing shared primary and card/ink pairs rather than role-specific hardcoded red/white; existing hero layout, chat pattern, scroll mechanics, message actions and callbacks retained. No claim of complete communication or hero consumer migration; native conversation, all status/selection/disabled/focus consumers and remaining bindings still open.
- Static scope/diff check only; QA_PENDING_CODEX. Next: finish B01-01 shared control states, native consumers and source reconciliation for UI-T01-01/03/12 before B01-02. Browser first-frame/platform, contrast, keyboard focus, and actual app behavior remain unverified. Complete normative review and full 41-card implementation are outstanding. No new tests, runtime runs or changes to protected paths. Commit checkpoint: commit containing this entry.

### B01-01 — IN_PROGRESS: shared control state colors
- Parent `b2b0b49e054f5c58bd955058b06565514cb7b76e`. CS-003 shared secondary/pressed/hover/disabled colors, actual auth alert color, communication/family avatar and selected control pairs, chat send/attachment/reaction disabled colors and unread count, focused semantic outline; CS-002 existing scope focus 2px/2px and learning field controlOutline. Existing disabled attributes, callbacks, authorization and focus/scroll behavior unchanged. Existing role/platform specificity and other feature CSS still need complete reconciliation; selected state indicators, busy geometry and touch sizing remain open under applicable cards. No new state lifecycle or new tests.
- Static diff and authorized path review only; QA_PENDING_CODEX. Next: finish remaining B01-01 actual native/feature consumers and case binding reconciliation (UI-T01-01/03/12), then B01-02. Full frozen design/plan line-by-line review and all downstream task implementation remain outstanding. No acceptance passed, no runtime or visual parity claim. Commit checkpoint: commit containing this entry.

### B01-01 — IMPLEMENTED_UNVERIFIED (owned foundation slice)
- Parent `da2b1c46914b0d91d3e2bd619e21c5dae5631e8d`. AK-089 fills native secondary/tertiary, inverse, surface-container and error content slots with D01 pairs. AK-084 uses ListItem semantic colors for all content slots and a passive RadioButton marker for selectable rows; existing trailing content and single parent click retained. AK-064 workspace already inherits the scheme without local color constants; no changes needed in that region. CS-002/003 shared selected/focus/voice colors, CS-006 finance switch contrast and disabled pair, CS-009 calendar field/grid outlines and disabled/hover, CS-010 pointer-only hover. All nine authorized files reviewed across checkpoint slices. UI-T01-01/03/12 source mappings implemented at owned shared consumers; dependent feature-specific consumers (including native chat, shell geometry and selection) remain assigned to their registry cards. No runtime, computed contrast, first-frame, physical or compatibility pass claimed. First-render fallback still depends on browser :has support or existing hydration. QA_PENDING_CODEX. Ruling: use existing Material passive radio indicator for selectable PolishRow rather than introducing a new icon asset; review merged semantics/geometry in Codex QA. Next B01-02: inspect actual text/icon roles and implement shared typography + semantic icons. Commit containing this entry is checkpoint.

### B01-02 - IMPLEMENTED_UNVERIFIED (d47791f81e8781a2a5ee6fc9e6b1004d437ae643)
- UI-T01-09/10. CS-003/004 shared relative body, title, button, navigation and supporting roles, retained IBM Plex Arabic. WU-001/005 hidden decorative SVG and 16px chevrons, retained semantic direction and assets. AK-089 Material typography, Arabic supporting line from localized configuration, AK-088 navigation and supporting styles. AK-001 and WU-008 already provide locale and label context. Local web check:types, both PostCSS parses and Android compileDebugKotlin passed. QA_PENDING_CODEX for actual computed cascade, scaling, glyphs, directional icons, accessible names and screenshots. B00 cancelled. Next B01-03.

### B01-03 - IMPLEMENTED_UNVERIFIED (005f921351fba27b245ccbd8ade318acdf4bc662)
- UI-T01-02/04. WU-011/WF-073 and AK-087/077 use shared 24 radius and 20 padding, role artwork and actions preserved. WF-002/AK-005 share offering selection within each platform. WF-034 finance links retain scoped queries and aria-current with visible marks. AK-042 adds a passive selected marker to month chips. Android compileDebugKotlin and web check:types passed. QA_PENDING_CODEX for per-role layout, zoom, selected semantics, compact finance and feature CSS overrides. Next B02-01.


### B02-01 — IN_PROGRESS: resume WIP, presentation modes and safe-area correction
- Parent `551dd49fe23c0897a1e0625b89fc96acc4467f33`. Owner implementation-first authority remains binding. WU-013: distinguish standalone existing profile links/settings-only headers from root account menu; close account dialog on pathname change and restore account trigger focus after role chooser. Publish actual tab visibility to CSS. CS-003/CS-002: no-tab scroll pane uses bottom safe area rather than reserved iOS pill clearance; thread retains composer-owned inset. AK-064/088 and permitted ScreenMode.kt: bind explicit presentation kind to existing WorkspacePage dispatch, retain stable browse frame for mounted editor registration, distinguish notification callers by their presentation kind, supply mode to thread without changing stack or callbacks. AK-042 hides existing parent finance secondary selector in hidden-nav task/account contexts; callbacks and tab selection are unchanged.
- Static inspection: WIP diff, D02/D03/D15/D21, placement rows, exact B02-01 allowlist, actual Shell and native Workspace dispatch, shared finance tabs, SchoolLink, SecurityPage and existing chat/finance owners inspected. All touched production paths are in B02-01; no tests, CI triggers/polling, protected paths, auth, business or routing logic changed. QA_PENDING_CODEX; no compilation, visual, physical or acceptance pass claimed. GitHub connector does not expose local/uncommitted work; no local checkout/network or independent subagent available.
- Remaining B02-01: finish exact web notification caller classification, actual root collapse/compact contextual header, first-contact composer mode, remaining authorized inset and scroll owners, account/security and other active editor bindings; do not broaden later-task ownership. Next: review actual root heading/scroll owners (SchoolTabs/SchoolHome, WR-013, WU-013) and finish header/scroll presentation. Then B02-02 only after B02-01 production scope is reconciled. This commit is a partial checkpoint, not a task pass.


### B02-01 — IN_PROGRESS (second implementation slice)
- Parent: `fc7f167d6fa2db2009d766de79bd3b283d40c208`. CS-003: existing rendered first-contact composer hides main navigation at every width. WU-013/ScreenMode: existing admin broadcast-compose route enters task mode; mounted editor cannot override account/thread/public/media/offline mode. AK-088/AK-064: native Material medium app bar for Home, Students, Messages and More; existing actions and tab scroll owners retained, remove duplicate Students/More body titles. AK-045: finance back/title stay outside the content scroll owner.
- Static source review against allowed file IDs; no new dependencies, runtime, tests, CI polling or approval claim. Existing role, auth, finance and draft logic unchanged. QA_PENDING_CODEX. Still IN_PROGRESS: iOS title collapse, notification caller classification, remaining compact detail and security headers, native directory and inline consumers (some feature owners outside B02-01 allowlist), media, and remaining eligible finance/staff/notification title integration. Do not start a parallel plan or claim B02 complete. Resume from actual branch HEAD and inspect the named remaining bindings before B02-02.


### B02-01 — IN_PROGRESS (third implementation slice)
- Parent: `d150129d2168a5fd536309a4c3e7a4cac5ddc545`. WU-013/CS-002: connect eligible iOS Home, Students list, Messages inbox and More headings to the existing main scroll owner; compact visual mirror is aria-hidden and local-only; original heading stays accessible; 52px transition, 34/41 and 17/23 title sizes, reduced-motion fallback and listener/observer cleanup. No additional feature owner files modified. Static source reviewed only; no runtime/build/test/CI claims. Remaining: notification caller classification, remaining compact detail and security headers, native directory and inline consumers, media and eligible finance/staff/notification title integration. B02-01 remains IN_PROGRESS, QA_PENDING_CODEX.


### B02-01 — IN_PROGRESS (fourth implementation slice)
- Parent: `e3e8303704deeaf0a66b28309c5d2c260780260f`. WU-013: distinguish standalone notifications from sanitized tab-return context, reject malformed/obvious task/unauthorized role-root caller candidates; preserve existing return URL parser and actual tab owner helper. Notification action is root/browse only (not on account/task or notification self-link); all root personas provide actual existing returnTo parameter. The URL is presentation context, not an access grant. Historical guardian URLs containing a valid underlying tab cannot distinguish whether launched from an account overlay; existing URL contract retained. WR-004/WF-057/CS-003: one compact account security heading and existing back/brand links, no duplicated section title in single-action mode. AK-065/062: existing compact detail headers outside the sole body scroll owner, 16dp inset, preserve guards, requests, validation and confirmation. No changes to protected files or business semantics. Static review only; QA_PENDING_CODEX. Remaining: additional inline mode consumers and compact detail headers, native directory and media frame bindings and remaining eligible titles (finance/staff/notifications); verify role and caller restoration with future QA. B02-01 IN_PROGRESS. Resume exact card, then B02-02; no merge/deploy.


### B02-01 — IN_PROGRESS (fifth implementation slice)
- Parent: `f3544e2c2a4a06fcfb98b654177c5eb8e8683c1c`. WU-013/CS-002: connect notification list and finance overview to existing title-collapse scroll owner; compact contextual back retains existing destination and label with accessibility-hidden mirrored title. WF-056/AK-062 + shared ScreenMode: register actual mounted profile editor as Task while retaining account hidden-nav policy; existing dirty/pending/close behavior untouched. AK-088: explicit heading semantics on native medium toolbar. Static source reviewed only; no runtime/build/CI/acceptance claim. Remaining consumer obligations: actual native directory composer and media mode ownership, additional inline editor state registrations outside current task allowlist, staff and native finance/notification title integration and full compact detail header reconciliation. B02-01 remains IN_PROGRESS; QA_PENDING_CODEX. Resume with remaining source-owned bindings before B02-02. Local checkout and uncommitted state unavailable; no independent agent execution available in this chat.

### B02-01 — IMPLEMENTED_UNVERIFIED (shared frame and explicit downstream bindings)
- Parent: `a0d1cfa06bba79bb8a099ae7138697872b81b56d`. AK-025: the existing Android shared-media dialog supplies Media presentation mode only to its own subtree; closing or receiving a denied response restores the existing thread content and callbacks. AK-045: the native finance frame now selects its compact heading for no-navigation modes through the existing screen-mode provider, keeps the explicit compact override, and exposes heading semantics without moving the back action or adding a scroll owner.
- Shared B02-01 frame edits complete as an implementation checkpoint, not acceptance. Unchanged outside this card's permitted source regions: AK-056 actual directory composer registration (B04-01; reconcile B09-I03), WF-076 staff editor/title integration (B04-01/B05-03; reconcile B09-I02), WF-024 web media viewer (B08-03/B08-I01), AK-029 native notification frame (B08-I01), AK-043/native finance consumers (B07-I03; reconcile B09-03). Retain UI-T03-01/02/03/04/06/09/10 and all applicable consumer obligations; no browser, Android build, visual, physical, or acceptance claim. Focused source/diff review and `git diff --check` only. QA_PENDING_CODEX.
- Next: B02-02. Inspect the existing guarded tab navigation and caller contracts at the actual remote HEAD; preserve deep links and draft ownership, and use the existing G1 fallback unless independently verified.

### B02-02 — IN_PROGRESS (tab context and root reselection)
- Parent: `3451fdce25ae1ffd3857035f89d1dc27416ff619`. WU-013: store only same-owner clean browse/root URLs in the existing in-memory tab context; an active root reselection scrolls its existing content to top without navigating, while an active detail reselection replaces it with the existing authorized root. Mode registration does not restart same-route scroll restoration. AK-088: root reselection scrolls the active shell-owned list to top without replaying the tab-change callback or altering form or navigation state.
- Static diff review / `git diff --check` only. No tests, builds, manual CI, feature-enabling G1 or acceptance claims. Preserve runtime verification for UI-T04-01/02/03/04/05/06/08/09. Next: connect explicit client-side exit guards to mounted editors and review native specialized scroll owners; preserve current draft save/deny and normal Back fallback. B02-02 remains IN_PROGRESS, QA_PENDING_CODEX.

### B02-02 — IN_PROGRESS (mounted task exit surface)
- Parent: `952b015b42204dc2f1c9da6535aaebd21637c40c`. WU-013: mounted task headers keep their existing contextual Back action but no longer expose the root Home link or Account/role-switch button as alternate exits. Existing profile dirty/pending contextual Back and close guards remain unchanged; no new discard rule. AK-010: opening the real native grade roster from the inbox registers the existing task frame, so the bottom tabs cannot bypass the current roster Back route.
- Static diff review / `git diff --check` only. Browser history and pending/recording exits, native specialized scroll-owner reselection and preservation acceptance are not verified. Continue the B02-02 preservation cases against actual owner callbacks; G1 remains on the existing normal Back fallback. QA_PENDING_CODEX.

### B02-02 — IN_PROGRESS (native inline task header parity)
- Parent: `dcfcb485cebb16c5c2315a4b2584f74feaa2a3ee`. AK-088: Android root header actions and the bottom bar now observe the same existing screen-mode policy. When a mounted inline task hides tabs, the shell also removes the root notification/account escapes and closes a previously expanded account menu. The task composable, ordinary Back route and existing form/draft callbacks stay mounted; browse/root actions return after the task exits.
- Static diff review / `git diff --check` only. No Android compile, runtime QA, manual CI or acceptance claim. Continue UI-T04-02/03 specialized-owner and UI-T04-04/05/06/08 preservation bindings before B02-03; use existing G1 Back fallback. QA_PENDING_CODEX.

### B02-02 — IN_PROGRESS (native attendance and inbox scroll owners)
- Parent: `f5de5f1dc4907c49b546b58c3e376494967d54e9`. AK-088/064/019: active root reselection now delegates to the existing inbox LazyListState or the attendance viewport when the shell is not its scroll owner. Attendance uses one scroll state for its normal and loaded teacher layouts; the explicit tab action resets the viewport, not the class/date selection or draft. Existing save action and navigation guards are unchanged. Static diff review / `git diff --check` only. QA_PENDING_CODEX.
- Next: finish clean native browse return context in `SchoolNavigation` without replaying unauthorized routes or saving private payloads, then reconcile current dirty/pending/recording Back paths and the G1 fallback. Do not mark B02-02 accepted.

# Madrasty El Arabia — Master Design Specification V3.0

**Status:** Final Design Freeze candidate, designer decisions specified; owner ratification and execution-plan binding pending. Not implementation, production verification or a GitHub commit.  
**Date:** 2026-12-11  
**Repository:** `ahmedmohameda7222-ship-it/Madrasty-el-arabia`  
**Verified main:** `1821d9f47fffa7729badf8465ed875225d442163` (PR #48, Unify shared school UI and pull-to-refresh).  
**Audience:** Owner, design lead, Classic ChatGPT implementer, UI reviewer.  
**Language:** English normative specifications for the implementer; production UI remains Arabic and German.

## 0. Authority, scope and release gates

This V3 document supersedes V2 and earlier design proposals. It consolidates D01–D22 with the binding CR/CF decisions in the Final Design Freeze V3.0, the V3 placement matrix and acceptance registry. The owner approved the approach and delegated detailed design decisions; collective ratification and executable plan approval remain required before product code. Desired behavior is not proof of actual application behavior.

**Goal:** one Madrasty visual identity, one shared component contract across Admin, Teacher and Parent, with platform-appropriate presentation for iOS PWA, Android native, and responsive web. Roles determine authorized content, destinations and actions, not component styling. Account, login, invitations, recovery, offline, update and error screens are in scope. All existing features, workflows, data, authorization, security, translations and release requirements remain in scope for preservation.

**Non-goals:** no backend, database, RLS, schema, API contract, authorization, business calculation, permission, payment lifecycle, draft persistence, route contract, device-registration or release-policy redesign. No new business feature. No automatic Navigation Compose migration, frontend framework replacement, new font, icon dependency, analytics SDK or animation package. No new charts requiring data or calculation changes. No fabricated native capability or simulated system chrome in the production app. No deletion of functions for visual simplicity. No forced redesign of a component already meeting this contract.

### 0.1 Architectural choice

| Approach | Decision |
|---|---|
| Separate UI per persona | Rejected: duplicates visual rules and creates drift. |
| Identical pixels on all platforms | Rejected: compromises native controls and interaction conventions. |
| One semantic contract, CSS and Compose platform adapters | Selected: shared decisions, native presentation, existing feature logic. |

Use a canonical, versioned design-token registry with common semantic keys and platform variants. Proposed repository path: `docs/design/madrasty-tokens.json`; proposed design doc location: `docs/design/native-ui-v2.md`. Existing CSS variables and Compose MaterialTheme map to those keys. The V3 Placement Matrix §0.2 binds the eight proposed shared paths for owner ratification. The V3 design tokens JSON is a canonical design reference only; no new generation/build dependency. Prefer an existing component over creating a duplicate. Avoid making a cross-platform runtime dependency merely to share constants. Keep build integration unchanged unless approved.

### 0.2 Precedence and gates

1. Security, authorization and data integrity.
2. Existing business contracts and preservation behavior.
3. Accessibility and functional availability.
4. Approved visual and interaction contract.
5. Performance targets and optional visual enhancements; if a required target cannot be achieved, report evidence and follow the specified fallback rather than hiding the problem.

Before implementation: refresh main; review changes since this baseline; enumerate each real route, composable, modal, async region, and offline entry; map existing audit IDs to exact file/symbol/placement, permitted edits, preserved contracts and tests. Bind the relevant G1–G6 support/fallback evidence before affected product edits, not as a false pre-run pass; CR-02/03/07 and CR-08 B00 source/fixture binding remain evidence gates. No product changes before owner approval of the consolidated design and plan. No GitHub writes authorized by this draft. Where a rule conflicts or is genuinely incomplete, record a decision request; do not make a new design decision in code.

### 0.3 Verified technology baseline

Source baseline: `apps/web/package.json` (Next.js 16.4.6, React 19.3.1, IBM Plex Sans Arabic 5.3.0); root `package.json` (Playwright 1.65.1 and existing QA scripts); `apps/android/gradle/libs.versions.toml` (Compose BOM 2026.09.00, Activity Compose 1.13.0); `apps/android/app/build.gradle.kts` (minSdk 26, targetSdk 37, no directly declared Navigation Compose dependency); `AndroidManifest.xml`; `Shell.tsx`; `SchoolWorkspace.kt`; `SchoolTheme.kt`. These were inspected in the audit/review; main SHA was rechecked for this revision. Dependency compatibility is not established by reading version numbers alone.

## D01 — Design foundations

### D01.1 Color tokens

Use semantic names, never persona-specific values. Values below are proposed project values, not Apple or Google mandated colors. Light and dark modes use explicit token pairs. Existing user theme selection (System/Light/Dark where provided) takes priority over OS default. System theme changes must not reset navigation or form state. Root/standalone/offline chrome should match the active palette where supported; no flashing light frame when switching themes.

| Token | Light | Dark | Purpose |
|---|---|---|---|
| primary | #076E61 | #8BDEC0 | Primary actions and selected foreground |
| onPrimary | #FFFFFF | #07382E | Text/icon on primary |
| primaryPressed | #05584E | #72C6A7 | Pressed filled action |
| onPrimaryPressed | #FFFFFF | #07382E | Content on pressed action |
| selectedContainer | #DEEEE9 | #243B32 | Selected surface |
| onSelectedContainer | #076E61 | #8BDEC0 | Selected foreground |
| canvas.iOS | #F2F2F7 | #000000 | iOS grouped background |
| canvas.android | #F7F8FA | #121212 | Android background |
| surface.iOS | #FFFFFF | #1C1C1E | Primary surface |
| surface.android | #FFFFFF | #1C1C1C | Primary surface |
| inset.iOS | #E9E9EE | #2C2C2E | Inset controls |
| inset.android | #EDF2EF | #282828 | Inset controls |
| tonalSurface.android | #E8EEEB | #26312C | Material tonal grouping |
| ink | #151619 | #F4F4F7 | Primary text |
| muted.iOS | #62636C | #A1A1AA | Supporting text |
| muted.android | #505C57 | #B8C6BF | Supporting text |
| separator.iOS | #D8D8DF | #38383A | Decorative separation only |
| separator.android | #C9D3CD | #3B3B3B | Decorative separation only |
| controlOutline | #79827F | #84848C | Required control boundary |
| focus | #076E61 | #8BDEC0 | Focus ring; use surface-colored offset |
| disabledContainer | #E2E4E6 | #303033 | Inactive surface |
| onDisabled | #62636C | #A1A1AA | Readable inactive content |
| success | #176B42 | #A3E5B8 | Confirmed completion |
| successContainer | #E1F4E8 | #173B29 | Success surface |
| warning | #805500 | #FFD58A | Warning/pending review |
| warningContainer | #FFF0CE | #443312 | Warning surface |
| error | #A4262C | #FFB4AB | Error/destructive foreground |
| errorContainer | #FDE8E7 | #481E22 | Error surface |
| info | #1458A0 | #B5D6FF | Neutral information |
| infoContainer | #E6F0FC | #17334F | Information surface |
| skeletonBase | #E9E9EE | #2C2C2E | Non-interactive loading shape |
| skeletonHighlight | #D8D8DF | #38383A | Loading accent |
| overlayScrim | #000000 at 32% | #000000 at 48% | Modal backdrop, native defaults allowed by platform adapter |
| chatCanvas | #F2F2F7 | #111B18 | Conversation canvas |
| chatIncoming | #FFFFFF | #252B29 | Incoming message surface |
| chatOutgoing | #DEEEE9 | #155747 | Outgoing message surface |
| chatText | #151619 | #F4F4F7 | Message content |
| chatIncomingTimestamp | #505C57 | #A1A1AA | Incoming metadata |
| chatOutgoingTimestamp | #505C57 | #C5DED6 | Outgoing metadata |

Additional semantic values: use existing brand artwork colors only in original assets; map category accents to primary/info/warning/error/success paired containers (no per-feature palette). Avatar fallback uses selectedContainer/onSelectedContainer for everyone; identity must not rely on hue. Chat recording dot uses error; unread uses primary/onPrimary; destructive filled variant is not required — use error/errorContainer. Hover uses selectedContainer/onSelectedContainer for neutral actions; filled action uses primaryPressed/onPrimaryPressed. For filled selected controls, use primary/onPrimary. For disabled controls use disabled tokens; read-only content remains ink/muted, not disabled. Surface-specific token pairs require measured contrast; never apply foreground alpha indiscriminately to enabled text. Native default ripple/state layer may be used as part of the platform control and must not permanently reduce contrast.

Normal text >=4.5:1; large text >=3:1 using WCAG's size/weight definition; essential controls and focus indication >=3:1 against adjacent colors. Decorative separators need not reach 3:1. Selected controls use a visible indicator (check, filled icon, outline or explicit label as appropriate) plus semantic selected state; do not rely solely on a light tinted container. Disabled elements are exempt from the WCAG contrast rule but use readable project colors. Audit composited translucent backgrounds, not only raw hex. Primary text on light/dark canvas, supporting text, status pairs, chat metadata and outlines have explicit pairings; dynamic image/blur backgrounds must fall back to opaque when contrast cannot be guaranteed.

### D01.2 Typography

German and Latin on iOS PWA: `-apple-system, BlinkMacSystemFont, system-ui, sans-serif` (platform fallback). Android: existing Compose system family/Roboto, using localized system fallback for Arabic. Preserve the existing IBM Plex Sans Arabic web font until the Arabic comparison gate approves replacement; do not automatically remove it. No negative tracking on Arabic; Latin tracking default 0 unless a named title token explicitly uses -0.02em. Arabic normal/supporting text line height at least 1.5 of the font size; adjust other tokens to avoid clipping diacritics. Never disable browser zoom. Web relative units use 16px root as reference, not a fixed zoom-blocking root. Android sp honors system scaling.

| Semantic role | iOS CSS px size / line height | Android sp size / line height | Weight |
|---|---|---|---|
| Large title | 34 / 41 | 32 / 40 | 700 |
| Page title | 28 / 34 | 28 / 36 | 700 |
| Section title | 22 / 28 | 22 / 28 | 600 |
| Compact app bar title | 17 / 23 | 22 / 28 | 600 |
| Row title | 17 / 23 | 16 / 24 | 600 |
| Body | 17 / 24 | 16 / 24 | 400 |
| Button label | 17 / 23 | 14 / 20 | 600 / 500 |
| Supporting | 15 / 21 | 14 / 20 | 400 |
| Caption | 12 / 16 | 12 / 16 | 400 |
| Navigation label | 11 / 15 | 12 / 16 | 500 |
| Primary KPI | 36 / 44 | 36 / 44 | 650 (or 600 if unavailable) |
| Secondary KPI | 24 / 32 | 24 / 32 | 600 |

Map every existing Material typography slot actually used to one of these roles; do not leave unrelated default slot values in feature code. Tabular figures for amounts, dates, scores and time wherever font support exists. Localize digits and currency with existing formatters; preserve Bidi isolation. Long primary names and essential amounts wrap or have a visible full-value route; ellipsis is only for secondary previews, not critical data.

### D01.3 Spacing, shapes, elevation

All layout dimensions below are CSS px on web and dp on Android unless marked otherwise. Sizes are baselines; text-containing controls grow. Spacing scale: 4, 8, 12, 16, 20, 24, 32, 40. 4 for tightly related label/metadata; 8 between related controls; 12 between independent actions and between cards; 12 icon-to-row content; 16 field gap and horizontal screen inset; 16 standard card padding; 20 large card padding; 24 between sections; 32 between major sections. Primary/destructive actions separated by >=12. Dense connected controls may use smaller visual gaps only with no hit overlap and documented exception. Safe areas are additional to content padding when needed, owned by shell.

| Shape | iOS | Android |
|---|---:|---:|
| Small badge | 8 or full (count/status pill) | same |
| Input | 12 | 12 |
| Filled/secondary/outlined button | 14 | full |
| Icon button | full | full |
| Standard card/grouped list | 20 | 16 |
| Selection/warning/media card | 16 | 16 |
| Hero | 24 | 24 |
| Dialog | 24 | 28 |
| Sheet top corners | 28 | 28 |
| Chat bubble | 18 | 16 |
| Floating navigation | full | native bar, not floating pill |

Use full radius via semantic shape, not a random 999px in each feature. Standard surfaces are borderless and elevation 0 unless a functional outline is needed. Separator is 1 CSS px or device-pixel hairline when supported; Android 1dp. Web floating navigation shadow `0 4px 16px rgba(0,0,0,.10)` light / `0 4px 16px rgba(0,0,0,.25)` dark; anchored menus `0 8px 24px rgba(0,0,0,.16)` light / `.32` dark. Dialog/sheet uses scrim and same overlay elevation. Android use tonal surface roles, navigation native elevation, native menu/dialog elevations; no extra stacked shadows. No gradients or glass in general cards. Glass limited to iOS navigation and eligible toolbar overlays. Flat, opaque fallback required.

**D01 acceptance:** all changed application-owned presentation references semantic tokens (except native system UI/components, original assets and documented special cases); do not refactor preserved rows. No new role-specific visual constants. Check all expected contrast pairs in code; inspect actual composited states later.

## D02 — Application shell

Shared scaffold takes a screen kind, title, optional leading action, at most two trailing actions, main content, and optional bottom area. Role is not a styling parameter. Root/list screen has large title and main navigation. Browsing detail has compact header and main navigation only if its specific placement row explicitly retains it; default when unspecified is preserve baseline visibility until resolved. Editor, wizard, payment task, chat thread, media viewer, security task and public screen hide main tabs. Offline uses stable heading and recovery actions; preserve access to current offline functions. No duplicated heading once compact title is visible. One vertical scroll owner per pane; explicit separate timeline, data-table horizontal axis or modal scroll are allowed. Preserve existing route links and account controls.

| Dimension | iOS | Android |
|---|---:|---:|
| Compact toolbar content min | 44 | 64 |
| Large-title region min | 52 | MediumTopAppBar total target 112 |
| Horizontal inset | 16 | 16 |
| Toolbar action spacing | 8 | 8 |
| Trailing actions max | 2 | 2 |
| Bottom action area padding | 16 | 16 |
| Content clearance above bottom area | 12 | 12 |

Root header priority: notifications (when authorized) plus existing account/profile trigger. Use the existing Profile, Settings/Preferences and permitted Role switch entries in that order inside the account menu; existing scope moves directly below heading, without changing scope rights. See V3 placement policy. If those are absent, use existing applicable actions; all current settings and role-switch entries remain discoverable within the existing account/overflow mechanism. Detail priority: back + title + contextual primary action and optional overflow. Editor: back/cancel + title, save at bottom (do not duplicate save in header); existing task actions remain available. Wizard: title, localized step progress, back/next area. Chat: back + contact identity + existing overflow, composer at bottom. Exact header action mapping for each current route remains a Placement Matrix requirement; no unauthorized destinations or moves.

Consume safe drawing/system insets once. Web use CSS safe-area insets, dynamic viewport units with CSS fallback, and `visualViewport` only when supported and necessary. Android preserve `enableEdgeToEdge`, Scaffold insets and IME padding at correct owner; never double-apply insets. Bottom areas move above IME, or flow into document for constrained height/large text. Focused field and its error remain visible. At tiny available height, sticky behavior yields to scroll; no hidden CTA. Never render imitation status bar, keyboard, home indicator or system permission modal.

**Integration:** `Shell.tsx`, `SchoolShell.kt`, `SchoolWorkspace.kt`, public account routes, current detail `Column + TextButton` composables. **Acceptance:** correct shell for all screen kinds, stable safe areas, no duplicated title, no covered controls, no persona-only shell branch except authorized content.

## D03 — Navigation and spatial continuity

### D03.1 Existing destinations and tab history

Keep authorized destination order and labels from baseline; do not add a generic More tab to Guardian just because a mockup has it. Do not remove any role-specific destination. The same navigation component renders the permitted destinations. Store only transient navigation metadata, scoped by account/session/persona and applicable child/school context; no persistent private snapshots or new localStorage/sessionStorage. Restore route, filter query, scroll anchor and focus for clean browsing screens where valid. Do not keep every protected screen mounted or duplicate form drafts. Existing draft ownership, cache policy, URL params and route validation are authoritative.

Central navigation request checks current exit policy for dirty fields, pending submission, voice recording and upload before commit. Preserve existing approved save/discard behavior; do not replace offline attendance draft policy with generic confirmation. Switch tab resumes its last valid browsing context; reselect active root scrolls to top; reselect active detail pops to root only after exit policy allows it. Back traverses actual current stack/caller. Preserve baseline root-back behavior unless an explicitly approved placement row changes it; delegate to system only when the current app policy has no prior destination or action. Do not introduce new arbitrary tab resets or history loops. No new history entry for cosmetic state. Browser Back/Forward, deep links, notification returns, account changes and relaunch retain existing authorized behavior. No synthetic history trapping. On invalid destination, use existing authorized recovery. On session/role change, immediately hide old scope, cancel pending transitions, clear old navigation metadata and reauthorize target; no rollback to old private UI.

### D03.2 iOS PWA

Floating pill min height 64, compact pill min height 48, horizontal margin 12 plus relevant safe inset, bottom safe-area + 8. Icons 24; labels 11 minimum baseline. Active icon/indicator and selected semantic state; sliding indicator 180ms only if geometry stable. Glass uses backdrop blur 20px max, with surface tint at 92% light/94% dark if supported and contrast passes; otherwise opaque surface. No new glass layer on every card. Default expanded. If all existing destinations cannot fit 44px targets and localized/scaled labels, use full-width static bar first; if still constrained, use an accessible scrolling or overflow presentation retaining all destinations, no clipped actions. Disable minimization in that state.

Minimization eligible only for clean long list screens: Students, Staff, Invoices, Homework, Notifications, Communication Feed (not the whole Contact root when a thread or editor is open). Begin after 48px accumulated downward scroll beyond first 96px (144px uninterrupted downward from top); exclude the first96 from accumulator, reset on opposite direction. Expand after20 accumulated upward, scroll top, tapping compact pill, navigation focus or opening overlay; exclusions expand/reset. Home and finance overview may collapse title but never compact-minimize bottom nav merely for being summaries. Keep bottom scroll clearance constant at expanded height while eligible; no content jump. Never minimize in calendar, chat, form, wizard, dirty state, during IME, active gesture, keyboard focus in navigation, reduced motion or large-text mode when labels would not fit. Compact pill identifies current destination and expands on tap; expansion must make all tabs immediately available. More remains an existing destination/menu, not a new function.

Large header 34/41 collapses into 17/23 compact title over first 52px of eligible content scroll. Opacity/translation only; compact header height stable, no duplicate accessible heading. Apply to Home, Students, Staff, Messages Inbox, Finance Overview, More and Notifications when screen layout supports it; not modal/editor/chat. Preserve section context.

### D03.3 Android

Use existing Material NavigationBar (80dp content target plus system inset, native component may own inset), native selected indicator and ripple. Rail at medium/expanded widths per D15. Native MediumTopAppBar and scroll behavior for eligible roots. Retain `SchoolWorkspace.kt` custom stack; no automatic NavHost migration or new dependency. Implement supported `PredictiveBackHandler` only after gate G1 and only for clean intra-app detail exits with valid previous destination. During progress do not mutate stack, trigger network, reveal another unauthorized screen or discard drafts. Cancellation restores original screen. Commit triggers existing authorized back exactly once. Dirty editor and active overlay use appropriate existing back/exit handler. At root let system own back when applicable. Older/unsupported Android uses existing normal BackHandler. Preserve deep-link, intent and back priority contracts.

**Acceptance:** independent clean-tab restoration, correct active tab and back target, same destination permissions, no dirty exit regression, no repeated navigation on rapid taps, no old account content; animations are optional enhancements, navigation always works.

## D04 — Buttons and touch targets

| Type | iOS visible min / hit min | Android visible min / hit min |
|---|---|---|
| Primary | 50 high / 44x44 | 48 high / 48x48 |
| Secondary/outlined | 48 high / 44x44 | 48 high / 48x48 |
| Text action | variable / 44x44 | native / 48x48 |
| Icon action | 24 icon / 44x44 | 24 icon / 48x48 |
| Dense icon | 20 icon / same hit minimum | 20 icon / same hit minimum |

Horizontal button padding 16, icon-label 8, related actions 8, independent actions >=12. One visually primary action per action group; primary uses primary/onPrimary; secondary selectedContainer/onSelectedContainer; outlined surface/controlOutline/primary; text action primary with clear label; destructive errorContainer/error and existing confirmation policy. The destructive action is never adjacent to an unrelated primary with <12 gap; stack when insufficient space. Keep visual shape distinct from touch rectangle. Measure actual non-overlapping hit targets including Compose expanded touch areas; do not just test CSS min-height. Focus outline 2px/2dp visual target with 2px surface-colored offset where supported; native semantics and indication for Compose. Focus persists when pressed; busy preserves accessible label and announces progress once; no uncontrolled duplicate event. Busy uses original visible action label and accessible name. Reserve spinner20 + gap8 in idle and pending (or equivalent stable native slot); replace existing leading icon in same slot, restore on settle. Icon-only retains box/name. Announce real pending status once; same viewport/font geometry unchanged, label wraps identically; no longer loading label causing jump. Use existing pending lifecycle, not new idempotency logic. See CR-13. Disabled no press animation. Read-only is not disabled styling for readable values.

Explicit audit migrations: Calendar month arrows, remove and close (`Calendar.module.css` .monthActions/.arrowButton/.removeButton/.iconButton); staff .smallButton 38 and DirectStaffForm cancel; `school.css` class-settings disclosure 26 and family action groups; timetable day options 42; profile shrinking action; teacher academic action groups; Finance fee tabs; Android FamilyWizard/Import review full CheckRow. Verify exact symbols/lines in placement stage. Calendar dense cell exception D12 only, no broad touch exception.

## D05 — Cards and surfaces

Semantic surface types: HeroCard (one primary hero per Home), MetricCard (KPI), GroupedSurface (related rows), ContentCard (independent news/events/content), SelectionCard (selectable item), WarningSurface (status), MediaCard (attachment), OverlaySurface (menu). Shapes D01; default padding 16, large hero 20; card gap 12, section gap 24; section title outside default card with 8 gap to contents. Use surface on iOS, surface/tonalSurface on Android (choose tonal for grouped distinct panels, plain surface for content). Do not combine borders, shadows and nested background indiscriminately. No card-in-card unless distinct functional region such as a chart within summary; inner region should be flat. Tables remain tables where comparison is needed, not dozens of independent cards. Keep independent posts and documents separate. Use selection marker, not color alone.

Placement: Home hero+metrics+groups; directory/staff/students/families grouped rows; profile header+record groups; attendance/history and gradebook grouped data; finance balance+metrics+transactions; invoices grouped records; academics grouped by existing subject/date/category; More/settings inset groups; news/feed independent content cards. No reclassification of domain data.

## D06 — Lists and information hierarchy

Row contract: leading optional icon/avatar; primary title; optional supporting text; trailing value/status/navigation indicator; optional separately operable secondary action. One-line min 52 iOS/56 Android; two-line 68/72; three-line 84/88; grows with content. Horizontal padding 16; leading gap 12; trailing gap 8; primary-secondary 4; avatar 40 standard, 48 chat, 80 profile. Chevron 16 visual only for actual navigation, mirrored in RTL. Separator inset aligns under text, no duplicate border on last row. Status and amount remain legible; if narrow, trailing metadata moves to next line before losing information. Avoid nesting interactive buttons inside another button/link; use sibling hit areas and semantics.

Avatar: existing authorized image at fixed box size, object fit cover, deterministic first valid grapheme/initial from current localized name when unavailable, otherwise neutral person icon; no broken-image indicator. Loading reserves same dimensions; image crossfade <=150ms only if image resolves and motion allowed; no previous person's image during identity change. Count badge visual min 20, padding 4–8, `99+` visual for counts >99 where space is constrained, accessible exact count; status chips min visual 28 but non-interactive unless paired with full hit target. No meaning encoded by hue alone.

Android large variable lists use LazyColumn/stable keys where scrolling and edits can be preserved; small forms stay Column. Web preserve current list/route state; virtualization is not mandatory and needs G5 if proposed. No full-list reanimation on refresh; insertion/removal/reorder animate only affected visible items (D09). Preserve focused edit fields and roster positions. Existing pagination, search, authorization and record order remain authoritative.

## D07 — Forms and controls

| Control | iOS | Android |
|---|---|---|
| Text/amount/password input | 50 min, radius 12, horizontal 14 | Material field 56 min, horizontal 16 |
| Input text | 17/24 | 16/24 |
| Search | 48 min, full/rounded native-like | Material search field 56 min |
| Textarea | 112 initial min, grow or internal scroll when appropriate | 112 initial min |
| Check/Radio row | 48 min; whole row label | 48 min, native control with whole row action |
| Switch row | 52 min | 56 min |
| Picker row | 52 min | 56 min |
| Segmented selection | 44 min hit | 48 min hit |

Field gap 16, label gap 8 (or native floating label), helper gap 4. Search has leading magnifier, clear icon only with query, clear target 44/48, focus and explicit clear; no submit changes unless existing behavior. Segments: selected indicator 180ms, control labels visible; wrap or use horizontal scroll on narrow widths, not illegible tiny text. DateField uses system/native control where appropriate; calendar picker fallback accessible and full target. MonthField preserves current month semantics; do not invent timezone/date transformations. ScopePicker uses single selection list/sheet, current selection check, localized title, existing permissions. Switch uses on/off semantic role; no custom state diverging from request. Checkbox whole row triggers one action; no nested duplicate handlers. FilePicker uses real file selector and existing type/size restrictions, shows current selected filename and actual status. FormActions primary plus cancel/secondary, 12 gap, stack on narrow screen, sticky only when safe.

Keyboard/input: email type and no autocapitalize; password secure with separate reveal hit area and localized accessible toggle (preserve password manager support); phone tel; amount decimal keyboard while preserving parser/Minor Units; grade numeric appropriate to existing scale/decimal support; IBAN/email/IDs LTR isolation; search action; multiline Return inserts newline (existing message send behavior preserved; do not change keyboard shortcuts silently). Android IME Next/Done/Search as appropriate, web inputmode/autocomplete consistent with existing semantics. Never normalize or trim fields differently from baseline. Date/time presentation respects existing locale and timezone.

Validation: do not introduce new business validation or reject earlier; keep client/server rules. Display error below field with error token, icon or text and `aria-invalid`/Compose semantics; preserve entered value. On rejected submit, focus first relevant invalid field when known; otherwise show a persistent summary, not a false field mapping. Error+focus both visible. Read-only values retain normal contrast; avoid confusing disabled and read-only. Pending fields locked only per existing policy. Use existing exit guard and beforeunload for genuine browser close/reload; replace local browser confirm for internal exits with common dialog only if equivalent behavior proven. Multi-step wizard uses existing steps, step labels and progress; no invented stage or mandatory confirmation.

Placement: FinanceDateField, AttendanceDateField, AssessmentScope, ParentFinanceFilters, ProfileEditor, PasswordField, account/security, all staff/family/attendance/academic/finance/broadcast editors; Compose PolishDateField, NativePolish and current forms. Preserve validation and request handlers.

## D08 — Sheets, dialogs, popovers

| Content | Default presentation |
|---|---|
| Child/class/subject/year selection | SelectionSheet, short native picker if existing |
| Finance filters | Medium Sheet |
| Attachments | ActionSheet with existing actions |
| Message/row secondary actions | Anchored ContextMenu |
| Calendar event preview | DetailSheet, full detail if existing long form |
| Account shortcuts | Existing menu using shared presentation |
| Media | Full-screen viewer |
| Delete/revoke/unsaved exit | Alert/ConfirmationDialog |
| Multi-step editors | Full-screen task screen |

Web medium detent 60% of safe available viewport; expanded max 94%, clipped by IME; if content short, fit content and keep actions visible. Top radius 28, handle 36x5 visual with accessible alternative and >=44 hit region, padding 16, row gap 12. Android native ModalBottomSheet partial/expanded detents, Material handle, 28 top radius; use native behavior instead of forcing percentages. If medium cannot fit essential content, open expanded. Modal backdrop D01. Dialog radius 24/28, padding 24, action gap 12; desktop dialog max-width 480, narrow screens margin 16. Destructive confirm label explicitly names action; cancel safe default when relevant. Context menu anchored to originating element within safe viewport, width min 180/max 320 or available width, row hit targets D04, long localized labels wrap. On large screens, existing popovers can remain anchored rather than modal.

One primary modal/sheet at a time; confirmation may stack over it, only top layer interactive. Focus enters modal, underlying content inert, Escape/Back closes top safe layer, restore opener focus if still present/authorized or fallback heading. Outside click closes only safe overlays. Handle drag changes detent; content scroll wins until top; sheet drag starts only at top when intentional; cancellation returns stable state. Expanded drag settles to medium before close unless medium unavailable; no dismissal from dirty task/active submission without exit policy. No synthetic beforeunload dialog; preserve browser-native. Context menu keyboard accessible, no hover-only critical action. Snackbar outside modal ownership, cannot cover buttons/IME. Android use native dialog/sheet accessibility and keyboard/back behavior.

Integration: replace hand-built Calendar modal (`Calendar.tsx`), settings, GuardianChildMenu, finance filters, attachments, media, profile exit dialog, scope sheets and counterparts. Preserve opening action and selected values; exact placement matrix names every overlay.

## D09 — Motion and animation

No animation delays data access or action initiation. Native component built-in motion preferred; custom motion uses one shared registry. Durations are project targets for custom transitions, not an instruction to override every Material primitive.

| Motion | Duration ms | Curve / note |
|---|---:|---|
| Instant | 0 | security reset, reduced motion |
| Press in/out | 90 / 140 | standard / enter; scale .98 on eligible web action, Android ripple |
| Selection/icon/switch | 180 | standard |
| Inline error / badge | 150 | enter |
| Image crossfade | 150 | enter |
| Content change | 220 | enter |
| Disclosure | 240 | emphasized |
| Screen push/pop | 320 / 280 | enter / standard |
| Sheet open/close | 320 / 240 | enter / exit |
| Shared element | 380 max target | emphasized; conditional G2 |
| KPI roll | 500 max | standard |
| Success | 240 | enter |
| Stagger | 30 interval, max 4 sections | 220 enter each |
| Chart | 350–500 (default 400) | enter |

CSS standard `cubic-bezier(.2,0,0,1)`; enter `(.16,1,.3,1)`; exit `(.4,0,1,1)`; emphasized `(.2,.8,.2,1)`. Android tween equivalent Bezier when appropriate, or shared spring presets for interactive settling. Initial proposed spring values for G3: Standard dampingRatio 1.0/stiffness 450; Interactive 0.85/550; Emphasized 0.90/300. Compose parameter units are API-specific; not equivalent to CSS. Web settle uses emphasized 250ms (180ms for near endpoint) with current transform as start; no fake numeric equivalence. If spring gate fails, shared tween fallback, no extra library. When new action occurs, cancel/retarget from current position. Never queue obsolete motion. Pointer cancel and scope changes clear transforms and overlays. Reduced Motion: no nonessential motion, no stagger/rolling/blur change or parallax; render end state immediately, maintain focus and functionality. Preserve meaningful native progress indicators as accessible non-decorative feedback.

### D09.1 Placement

| Motion | Exact feature placement (see V3 placement source anchors) |
|---|---|
| Rolling numbers | Confirmed dashboard KPIs in FinanceOverview/FinanceReports, existing WorkQueues counts and existing attendance summary; not editable cells, payment input, pending balance, or raw authoritative result |
| Stagger | First ready Home dashboard only, first 4 visible sections, max 90ms offset; never background refresh |
| Shared element | Conditional clean Student/Child/Staff identity transition and media viewer thumbnail; only same authorized scope and same ready item, G2 |
| Origin-aware menu | Child picker, finance filters, chat context menu, existing attachments |
| Morph | Existing icon-triggered search only (Directory/Inbox/Students/Staff where current affordance exists), mic-to-record controls, iOS pill expanded/compact |
| Animated icons | Existing tab selection, send/mic crossfade, selection check, password reveal, switch thumb |
| Disclosure | Homework subject groups, More groups, invoice history and existing class settings disclosure |
| List placement | Newly inserted/removed/reordered visible rows in large lists; never whole roster on refresh |
| Confirmation | Confirmed payment receipt, attendance/gradebook save, publication, profile save, existing import result |
| Segments | Existing finance tabs, communication filters, family modes |
| Loading | Stable skeleton-to-content; no artificial delay |
| Media | Avatar/image crossfade, voice actual playback progress, existing preview open/close |
| Scroll-edge | Eligible iOS root toolbar; no additional scroll listeners per row |

Shared element rule: do not capture full private route snapshots as a default. Use safe decorative bounds/shape transition with live authorized content; cross-route view transitions only if G2 proves commit timing, cancellation and privacy safety. No snapshot persistence, no previous account frame during scope changes. If uncertain, immediate/fade without sensitive snapshot. Do not delay network or route for movement. KPI rolls expose final confirmed value to assistive tech immediately; authoritative exact value must be available without waiting; use a separate decorative aria-hidden reel if applicable; no rolling when unit/currency/locale changes or value is unknown. A score/payment value being edited never animates. Charts reflect existing series, not computed estimates. Motion is not a new success state.

## D10 — Gestures and haptics

Prefer native scrolling, nested scroll and system back. No global swipe-back-anywhere, no global horizontal tab swipe across unrelated destinations. Related secondary pagers only where existing same-context actions are defined. Every gesture has existing or equivalent visible action; cannot make an action gesture-only.

Custom web gesture baseline: axis lock after >=10 CSS px, horizontal intent only when |dx| >=1.5*|dy|; vertical when |dy| >=1.5*|dx|; ambiguous diagonal waits without blocking ordinary scroll. Once vertical/native scroll wins, never steal it. Long press 450ms fallback; cancel if motion exceeds 10px, second pointer, pointercancel or scroll; Android uses system long-press timeout. Do not suppress text selection/zoom or OS navigation globally. Touch action scoped to eligible swipe row/handle. Track velocity over last up to 80ms; no commit on cancellation. Settle from current visual position. Only one opened swipe row at once; tap elsewhere/back/scroll closes unless focus inside its action. A swipe reveal never automatically performs destructive action.

| Gesture | Behavior / placement |
|---|---|
| Chat inbox swipe | Trailing reveal by dragging toward logical start (left LTR, right RTL), action width96 or grow to fit localized actions; open at half actual width or same-direction release>=800 after>=10; reverse/opposite settles closed. Existing actions available by long press and accessible menu. This is an intentional gesture presentation change, no lost action. Resistance 0.20 beyond edge, max extra 24. Explicit action tap invokes existing allowed action. |
| Swipe reply | Only eligible message; trigger on valid release in either horizontal direction, preserving baseline absolute dx, at absolute displacement >=64px/dp or >=32 and velocity magnitude >=800 px/dp/s with sign matching displacement (last <=80ms samples); opposing velocity, insufficient samples or cancellation cannot fling; visual reply affordance on exposed side and existing reply handler; no send. |
| Pull-to-refresh | Existing eligible clean lists; start at scroll start, no IME or dirty/pending/recording; visible pull = min(120,max(0,raw downward displacement)*.5) from original eligible pointer down; threshold >=72 (raw>=144), max120 at raw>=240. Raw143 no refresh,144 one eligible release; retreat below72 disarms, cancellation zero. Native component retains native threshold/physics. Use native component when available, keep existing refresh guard; do not duplicate browser pull. |
| Sheet drag | Handle or content at top; move continuously; settle to adjacent detent if >=25% visible height or intentional >=800 directional velocity after >=10 motion; no dirty close; cancel restores. |
| Week pager | Only calendar/timetable week header or designated pager, 25% width or intentional >=800 velocity with >=10 motion, one week per release; buttons remain. |
| Scroll snap | Existing child/secondary week strip when it helps; don't add carousel with new data or hide functions. |
| System back | Native edge/system gesture, D03; no custom arbitrary browser edge interception. |

Pull-to-refresh eligible: clean Home, More only with refreshable data, Students/Families/Staff, Chat Inbox, Notifications, Homework/Exams/Evaluations and read-only finance lists/reports where existing reload mechanism is available. Not during RecordPayment, invoice editor, wizard, import review, active academic/attendance edits, recording/selection in chat. Existing cache/offline state preserved. If no safe refresh callback exists, do not introduce new fetch or refresh contract without separate design decision. Gesture priority: system > top overlay/media > input/text selection > local intended horizontal gesture > native scroll > refresh. On interruption or focus loss, reset transient state, not data.

Android haptics: use supported platform feedback for menu open, first threshold crossing, explicit confirmation/rejection when appropriate; no repeated feedback each frame, no haptic on normal scrolling, respect user/system settings. PWA visual feedback only; no fake vibration/audio or promise of Taptic Engine access. Threshold feedback once per gesture/intent; no extra feedback for native component already providing it.

## D11 — Async states, feedback and loading

Use existing `AsyncSurface.tsx` / `AsyncSurface.kt` as primary infrastructure. No new data fetch merely to show a skeleton. Render immediately if data available. Cold load: keep structural shell, show matching neutral placeholder at180ms only if still pending; when data arrives, show it immediately even if placeholder was visible briefly. Do not enforce minimum skeleton dwell. A very brief placeholder is an accepted tradeoff rather than delaying real data; this is not a guarantee of zero flash. Keep geometry stable, no shimmer loop under reduced motion, no fake text/values. If still pending at2500ms, localized slow status; not a new timeout. Inclusive pending180/2500 timers, data completion wins same tick and next committed render immediately shows real content. Controlled tests 179/181 and2499/2501, no artificial dwell. Refresh: keep valid displayed content, use indicator at existing refresh affordance or overlay not changing content geometry. Pending save: actual lifecycle, no artificial wait, no false success. Empty/filtered empty: explain actual state and offer existing valid action only. Error with data: retain authorized content and inline error; no data: recovery surface and existing retry. Offline: persistent cached/stale label and existing sync policy, no fake fresh state. Read-only: readable values and explicit reason. Conflict: existing resolution, not silent overwrite. Permission denied/session expired: stop private rendering, recovery permitted by policy. Upload: determinate actual progress when exposed, else indeterminate. Never fabricate percentage or success. Preserve current source-of-truth states and messages.

### D11.1 Skeleton and async-region map (web + Android counterpart where present)

| Region / existing feature | Placeholder matched to eventual content |
|---|---|
| SchoolHome / SchoolHomeScreen | Hero title/body + summary slots + grouped actions |
| WorkQueues | Task count and row list; preserve visible upcoming data on refresh |
| AdminTeachingOverview / AdminClassMonitor | Class summary and student rows, not generic loading text |
| Families / FamilyGroups / FamilyPeople | Avatar/name/secondary rows; family detail record group |
| StaffWorkspace / StaffAssignments / ClassTeachersPanel | Staff/assignment/teacher row structure |
| Enrollments / GuardianInviteManager / Invitations | Enrollment or invite status rows, only when pending |
| ContactDirectory / StartConversation | Contact avatar list |
| DailySheet / AttendanceHistory / RowDetails | Roster with status-control silhouette; date-grouped history; detail record group |
| Gradebook / ExamMarks | Roster + score field silhouette (not real editable inputs) |
| Homework / Exams / Evaluations / Curriculum / AcademicReport / TeachingActivity | Subject/date group; event/assessment rows; report summary + results |
| Calendar / Timetable | Month grid/agenda or week strip/lesson groups according to current view |
| FinanceOverview / FinanceReports | Balance + metric placeholders + existing chart shape |
| FamilyFinance / invoice list / StopQueue | Record list rows, status/value area |
| InvoiceDetails / ReceiptDetails / TransferDetails / StopReview | Summary + detail value groups |
| Cashbook / Reconciliation | Balance/summary + transaction rows |
| BankSettings / FeeSettings / AutomaticBilling | Existing form/settings/schedule group |
| RecordPayment / IssueInvoices | Invoice context/balance and option placeholders, no fake payment amounts |
| ThreadInbox | 48 avatar + name + preview + timestamp |
| Conversation | Mixed incoming/outgoing bubble silhouettes; keep composer stable |
| SharedChatMedia | Existing thumbnail grid |
| NotificationCenter | Icon + title + date rows |
| CommunicationHub / SchoolPublishing / HomeUpdates | Existing feed/agenda cards |
| BroadcastComposer / ReportQueue | Existing publication/moderation list if loading; editor itself uses form placeholder only for pending data |
| ProfileEditor / AccountPreferences / SessionControls | Avatar/details or settings/session groups |
| FamilyImport / FamilyWizard | Actual stage-specific pending/progress, no generic skeleton for active import |
| Offline/upgrade/auth | Actual recovery/permission/loading state if present, no artificial loading |

Variant dimensions derive from D04–D07/D12–D14: same row count as expected page/initial viewport (default 5 visible list placeholders, fewer if viewport is shorter; 3 groups for generic route fallback only when shape genuinely unknown). Do not duplicate root route fallback and feature skeleton simultaneously. Screen shell must remain usable for allowed navigation during loading. Every actual async branch gets a source-bound scene/region instance in B00/owning batch, including nested regions; no assertion that every file listed contains a load request. `school/loading.tsx` remains safe generic fallback where route type cannot be known, not a full skeleton for every feature.

### D11.2 Feedback placement

Profile/preferences and copy: small snackbar (simple confirmation 3s target); attendance/gradebook: status adjacent to existing Save/summary; payment: authoritative receipt success view; invoice: existing issued state and link; homework/publication: existing confirmed state; message: existing delivery status, no global sent toast; voice/upload: bubble/draft status; import: existing result summary. For action-bearing noncritical snackbar use >=8s and platform accessibility timeout; keep action available through another path. Important errors/transaction outcomes remain until acknowledged or state changes. Queue noncritical notices one at a time, coalesce duplicate messages, never cover composer/save/nav/focus. Android native snackbar host; web live region (polite for normal, assertive only urgent actionable errors, no repeating every animation frame). Clear on scope change.

## D12 — Calendar and timetable

Shared date header, day cell, week strip, agenda row, today marker, selected indicator, event/holiday semantics. Month header: localized month/year, previous/next 44/48 hit target, related gap 8; Today text action if existing. Weekday labels 12 min base. Week strip day target >=44/48, min height 56, visible gap 4. For available inner width W, seven columns fit only if `W >= 7*target + 6*4`; 332 iOS, 360 Android, excluding card padding and safe areas. If not, horizontally scroll week strip with snap/clear selected focus, not compressed targets. On wide screens retain complete week. Month grid is special dense layout: gap 2–4 depending on measured width, cell min height 44/48; full-width hit area per nonoverlapping cell. If width cannot meet 44/48, allow documented dense-grid exception at >=32px/dp cell width, with full-size accessible native DateField/agenda alternative for the same date; if <32 or text does not fit, Agenda-first + DateField, no tiny interactive cells. This is a project exception, not a blanket WCAG waiver. Provide accessible label for actual date, selected/today and event/holiday status; dots decorative when redundant. Selected uses primary/onPrimary; Today uses distinct outline or dot; selected+today uses onPrimary indicator; holidays/events keep semantic markers and accessible description; no loss when combined. Day labels and dates localized, week start and timezone follow existing calendar model. No fabricated dates. Calendar admin settings and public agenda share component grammar but retain existing actions and workflow.

Timetable: week header swipe per D10, arrow/date controls remain. Selecting day uses current behavior (scroll to existing group or show current day according to screen contract); preserve selected date/week and anchor on return. Lesson row: leading time range min 76 (expand for locale), 3px semantic accent only if existing category, subject primary, room/teacher supporting, 12 gaps. Long names wrap. Empty day shows localized current no-lesson state, not skeleton. Existing timetable editor remains a task editor, with grouped lesson rows and approved dense data layout D18. Do not alter schedule, date model, year or exception calculations.

Files: Calendar/Calendar.module.css, Timetable/Timetable.module.css, TimetableEditor, SchoolPublishing, CalendarScreen, TimetableScreen, TimetableEditor.kt. Final matrix records every current calendar action and modal.

## D13 — Communication

### Inbox

Row min 76 iOS / 80 Android; avatar 48; name 17/16 semibold; preview 15/14, max 2 lines with complete content in thread; timestamp 12; badge and muted/pinned/archived use D16 semantic icons + labels. Separator after avatar. Search and existing filters use shared controls; preserve archived view and query context. Swipe/long press D10; visible actions available without hover. Split view selected state only for selected conversation. No new archive or moderation actions not supported by baseline.

### Conversation

Keep header/contact and existing thread actions. Bubble radius 18/16 with group-aware corners: inner adjacent corners 6 when consecutive same sender/group, outer corners 18/16; mirror logical start/end for direction. Same sender gap 4, change sender gap 12, date separator spacing 24, padding 12 horizontal/8 vertical. Text max 84% available timeline width and 480 on wide screen; attachment/media max 84% and 360 width unless viewer; preserve aspect ratio, existing image/video restrictions and controls. Long URLs/IDs use Bidi isolation and break when needed; no horizontal page overflow. Existing message semantics unchanged; emoji-only 28/34 only for <=3 standalone emoji grapheme clusters, otherwise normal body; do not modify content. Quote preview uses selected/inset surface, 3px leading accent, sender + max two preview lines; accessible full referenced message through existing mechanism, no new fetch. Reactions attached to message, 44/48 effective hit area for interactive strip; do not move full timeline on reaction. Date/time grouping must not hide message metadata required by current behavior; timestamp accessible for each message even if visual grouping condenses repeated metadata. Do not invent read receipts/checkmarks: map exactly existing pending/sent/failed states and other statuses only if present.

New message: animate visible insertion once, stable key, only auto-follow when existing follow-tail state indicates near bottom (preserve baseline 80px threshold unless code contract differs). If user reading older messages, preserve anchor and show existing jump-to-latest, no forced scroll. During keyboard resize preserve anchor or bottom if following. Composer above IME/safe area, min 44/48, icon hit 44/48, gap 8; textarea grows up to 140 or available height then internal scroll; existing send and multiline behavior preserved. Keep attachment action, input and send/mic visible at narrow widths; stack nonessential preview if necessary. Error/retry and pending uploads retain original draft behavior. Existing context menu/permission/media options preserved.

### Voice and media

Idle mic; recording timer driven by real recording state, waveform actual samples if available, Stop/Cancel; review play/pause, actual duration, waveform actual playback progress, send/delete; uploading existing progress or indeterminate; sent voice bubble; error existing retry. Crossfade send/mic 180ms; no dummy timer/waveform, no new recording format, no new mic permission or lock gesture. Use actual camera/photo/file picker and current upload pipeline. Media viewer full-screen with existing close/save/zoom controls; origin transition conditional D09/G2. Permission denial localized recovery only if existing supported action; never promise permission can be set by app.

Colors chatCanvas/Incoming/Outgoing/Text and timestamp pair D01. New Chat uses onPrimary, not fixed white. All pending/failed states convey icon+localized label/accessible status. Preserve chat drafts, message actions, reply, reactions, notifications, media and account scope. Files: ThreadInbox, Conversation, MediaComposer, VoiceDraftPreview, SharedChatMedia, ContactDirectory, StartConversation, CommunicationHub and Android counterparts.

## D14 — Numeric data and charts

Primary KPI 36/44, secondary 24/32, body labels 14–15, caption 12, tabular figures, card padding 16/gap 12. Existing local currency/amount formatting; explicit sign, not red/green by sign alone. Do not round/display values differently from existing domain logic. Financial balance/invoice values authoritative, no animation inside entry or pending result; D09 decorative animation only for confirmed dashboard summaries. Unknown is localized unavailable, not zero. Zero valid is zero. Existing metrics only.

Charts: same data series/calculation as current feature; no new API, metric or fake trend. Bars rounded ends, start from zero for magnitude comparisons; line 2px/dp, neutral grid, 12 labels, axes and unit visible; show actual selected value if interaction already supported or simple accessible presentation can be added without changing data. Provide textual data/summary, color not sole differentiator, no tooltip-only critical info. Initial/important series change animation target 400ms; no animation on every refresh, Reduced Motion instant. No data vs zero distinct. If a mockup shows a chart absent in production, it is not permission to add it. FinanceOverview/FinanceReports/Cashbook/InvoiceDetails/WorkQueues/Attendance/AcademicReport/Gradebook: apply visual hierarchy to existing numbers only.

## D15 — Accessibility, adaptive layout and compatibility

Window width breakpoints (CSS px web, dp Android): 320–359 narrow; 360–599 compact; 600–839 medium; 840–1199 expanded; >=1200 desktop. Layout is based on actual available content after safe areas/navigation/padding, not breakpoint alone. Below 320 still reflow as far as supported, never clip critical action. Navigation rail target 80 at medium/expanded Android, web rail/side nav according to baseline platform style; expanded sidebar target 240 only when fits. Single-column default. Forms max 640, reading text max 760, large management workspace max 1440 with 16–32 outer inset as appropriate (16 compact, 24 medium, 32 expanded). Split view only for existing relevant directory/chat/invoice list-detail workflows when both panes fit: list min 320, detail min 360, gap 24 => 704 content width after chrome. Otherwise single pane. Do not add a new two-pane route merely because of width. Wide dense tables can use own horizontal scroll; whole page cannot scroll horizontally outside documented data-grid exception.

Web 200% text scaling, reflow at equivalent 320 CSS px, keyboard and pointer; Android system font scaling (test default and 2.0 where supported; also actual device nonlinear scaling), portrait/landscape, IME. Sticky nav/footer yields to scroll if insufficient space. No fixed-height text controls, no viewport `user-scalable=no`, no clipping German compounds or Arabic shaping. Use logical CSS start/end and Compose LayoutDirection; mirror Back/chevron/navigation push/pop and local swipe affordance; do not mirror play/pause, logo, universal symbols or actual media. Numeric/IBAN/ID/email isolation. Calendar week order per existing locale. Screen reader name/role/state/value, label in Arabic/German, logical reading order; focus visible and not obscured, avoid focus trap outside modal; provide keyboard alternatives to gestures. Status conveyed via text/icon and semantics. Respect Reduce Motion; no nonessential motion for enabled setting. Accessibility zoom never disabled.

| Capability | Supported behavior | Mandatory fallback |
|---|---|---|
| iOS glass/backdrop-filter | limited navigation/toolbar | opaque surface |
| Same-document view transition | only G2 qualified safe content | direct or 150ms non-snapshot fade |
| Custom pointer gestures | scoped pointer/touch support | accessible buttons/menu |
| VisualViewport/IME | supported viewport API | CSS dvh/svh/normal-flow controls |
| Native Android predictive back | G1 + supported OS | ordinary authorized back |
| Haptics | native API/settings allow | visual feedback |
| Native date controls | supported keyboard/date UI | accessible selector |
| Reduced motion | OS/browser setting | static final states if support uncertain for custom motion |

Feature-detect API availability rather than relying solely on UA. Keep existing platform presentation detection only for styling; capability checks independent. iOS PWA does not promise SwiftUI/Liquid Glass, native haptic APIs, system interactive pop, or Safari feature support without actual testing. Android browser uses web adapter with Material-inspired presentation, not native-only APIs; apply 48 CSS px project hit targets on Android-style browser, 44 on iOS-style web. Actual adapter detection and CR-12 profiles apply. Desktop keyboard/mouse affordances and existing routes remain usable.

## D16 — Iconography and brand assets

Use existing `Icon.tsx`, `AccountIcon.tsx`, Android drawables/system icons and school seal. Do not import SF Symbols assets into web or add icon package without licensing/dependency review. Canonical semantic keys map to platform assets; same meaning across roles. Standard icon 24, dense 20, chevron 16, status 16–20, section icon 24, avatar 40/48/80. Web stroke target 1.8 on 24 grid, rounded caps/joins for line icons; filled selected navigation icons allowed by same family. Android prefer existing Material family and native sizing. No mixed outline/fill except selected/semantic state. Icon-only controls require localized accessible labels; decorative icons hidden from accessibility tree. Back/forward mirrored, microphone/play/pause/brand not arbitrarily mirrored.

| Semantic | Meaning |
|---|---|
| home, people, chat, calendar, more | existing navigation destinations only |
| back, forward | actual navigation, not expand/collapse |
| chevronDown/up | disclosure |
| add, edit, save, delete | existing create/edit/confirm/destructive actions |
| close, search, clear, filter | precise control intent |
| notification, unread, pin, mute, archive | existing communication statuses/actions |
| mic, stop, play, pause, attachment, send, retry | existing media/message actions |
| success, warning, error, info, offline, lock | semantic status, with labels when needed |

Maintain original school logo/aspect ratio/brand artwork; no stretching or invented logo. Public brand header target logo 48–64 visual; normal toolbar use title or existing school mark 28–32 only if space; never duplicate logo and title unnecessarily. Preserve actual app icons, manifest and Android resource semantics. App launcher/splash changes limited to approved visual colors/assets, no new permissions/boot flow. Asset inventory and exact map frozen during Placement Matrix.

## D17 — Onboarding and system/exceptional UI

Shared PublicScreen and RecoverySurface use same colors, typography, spacing and actions. Sign-in: centered content max 420, 16 outer compact inset, logo 56, title 28/34, existing fields and actions, no new signup/account path. Invitation: preserve invite verification/acceptance/error states; group essential identity/details and primary existing acceptance action. Security/password recovery: task header/back, shared secure fields and validation, preserve current password-only Admin email/password login (authenticator removed at pinned main), existing bank-change current-password proof and bank permission, sign-out/recovery/session controls. Do not reintroduce MFA/QR/authenticator flow or alter authentication/business logic. Install page: existing install instructions localized to actual supported platform; do not simulate browser install prompt. Version upgrade/release gate: preserve current enforcement and destination; shared recovery panel. Offline static pages (`public/offline/...`): same token values, readable cached status, existing offline attendance/draft/reconnect actions, no new network behavior or cached sensitive data. Permission prompts: use system microphone/camera/notification prompt, pre-permission explanation only if existing flow needs it; denial states explain supported retry/settings action; no automatic repeated prompts. Session expiry: clear protected view immediately, show existing login/recovery route. Startup: avoid contrasting flash with native/system background when supported; do not add timed splash/delay or bypass version gate. Loading/error/forbidden use D11. Public pages do not show fabricated nav or unauthorized protected info. Preserve offline service worker and auth/release semantics.

## D18 — Dense data UI and tables

Applies to Gradebook/ExamMarks, Attendance roster with editable statuses, FamilyImport review/mapping, Finance records with multi-column comparison, staff assignments/class monitor and timetable editor. Distinguish list rows for simple records from genuine tabular comparisons. On compact screen, use existing row/card/stacked detail layout if columns not essential; keep primary identifier and value/action visible. For true table comparison, horizontal scroll region with sticky header/leading identifier only if it does not cover focused cell. Do not convert editable grid into individual pages or introduce extra taps to existing high-frequency workflow. Header text 12–14 supporting, cell body 14–16, row min 52/56; editable control hit 44/48; cell padding 8 vertical, 12 horizontal; numeric cells right/end aligned with tabular digits and Bidi isolation; name cells min 128, score/amount cells min 72 (expand for localized values), status/action min actual hit target. No truncation of grade, amount, error or status. On narrow layout stack noncritical metadata below name; maintain keyboard traversal and stable row identity. Sticky header/footer must not overlap IME/focus. Android use LazyColumn for large rosters, horizontal scroll only where needed; web table semantics (`th`, accessible labels) where true table. Preserve sort/filter/order, bulk selection, approval, validation, draft, exact values and calculations. Import actual stage progress and errors D11; no fake data. No new sorting, export or editing features.

## D19 — UI copy and microcopy

Arabic and German existing supported languages. Reuse existing dictionaries/resources and localized terms; no English fallback for controls such as Calendar Close. One clear screen title; remove only duplicated visible headings or redundant explanatory text after verifying no instructional/legal/status meaning lost. Do not remove mandatory consent, permission, financial/legal notice, error explanation or accessibility label. Consistent action vocabulary, localized not literal translation. Proposed presentation examples (use existing dictionary term where more precise): Save `Speichern` / `حفظ`; Cancel `Abbrechen` / `إلغاء`; Retry `Erneut versuchen` / `إعادة المحاولة`; Close `Schließen` / `إغلاق`; Delete `Löschen` / `حذف`; Next `Weiter` / `التالي`; Back `Zurück` / `رجوع`; Search `Suchen` / `بحث`; Offline `Offline` / `غير متصل`. Use explicit domain action for payment/revoke/publish, not generic Save when it misstates action. Empty: what is absent + existing next action if helpful; filtered empty: clarify filter scope; errors: what failed + actionable recovery, no raw technical stack trace; success: confirmed result and existing record number when relevant; no invented promises. Preserve placeholders/interpolation, plural rules, locale-specific date/number formatting. Microcopy changes that alter meaning require owner review; no broad rewrite across dictionaries. Each removed/replaced string is mapped in placement stage with before/after and preservation rationale.

## D20 — Visual state matrix

All reusable controls specify actual supported state combinations; state registry is presentation only, not a new business lifecycle. Precedence: authorization/session > actual error/pending/disabled/read-only constraints > selected/focus/hover/pressed. Focus and error/selection can coexist. Busy remains distinct from disabled; disabled action does not execute. Read-only text remains readable. Hover only on hover-capable pointer, not required for discovery. Do not fake pressed state for keyboard focus.

| State | Visible presentation | Interaction / semantics |
|---|---|---|
| Default | Base surface/text/outline | Normal existing action |
| Hover | Native/state tint, not layout change | Optional pointer enhancement |
| Pressed | PrimaryPressed/onPrimaryPressed or tint/ripple; eligible web .98 scale | Immediate feedback; no duplicate action |
| Focused | Visible 2px target outline, offset or native focus | Keyboard action available |
| Selected | SelectedContainer+onSelectedContainer or primary+onPrimary; explicit indicator | selected/checked state announced |
| Disabled | Disabled pair, no animation | disabled semantics, cannot trigger |
| Read-only | Normal text + read-only label when needed | No editor action; selectable where safe |
| Busy | Spinner/progress, dimensions stable | aria-busy/status, existing submission guard |
| Invalid/error | Error text and control outline/indicator | aria-invalid/description; preserve input |
| Success | Success text/icon, existing authoritative result | No false optimistic completion |
| Empty/filtered empty | D11 localized state | Existing clear/filter action only |
| Offline/stale | Persistent warning and timestamp if available | Existing offline actions/sync behavior |
| Conflict/forbidden/expired | D11/D21 persistent recovery or hide protected state | Existing resolution/authorized navigation |

Map by family: buttons (default/hover/pressed/focus/disabled/busy); row/picker/segments (default/hover/pressed/focus/selected/disabled); inputs (default/focus/filled/invalid/read-only/disabled/busy as existing); switches/check/radio (checked/unchecked/disabled/focus plus pending when existing); overlay (opening/open/dragging/closing/blocked/confirmation); media (loading/ready/error/playing/paused/uploading only supported); lists/async regions D11; charts (ready/selected/no-data/loading/error where existing). No state asserted without data. Do not create a component-local new lifecycle. Pair colors must match D01 and state semantics.

## D21 — Privacy, navigation and state preservation

One exit-policy contract delegates to existing domain guard, not replacing domain logic. Evaluate before navigation/tab change/reselect/back/internal close/drag dismissal/role switch. No dirty state silently discarded. While pending, respect existing operation cancellation/leave behavior; if none, do not invent new cancellation. Offline draft saving and sync semantics remain exactly as baseline. Payment/attendance/gradebook/publishing success only after existing confirmation; visual button disable is not idempotency. Preserve request keys, mutation payloads, retry rules, caching, auth guards and session partition. Existing valid optimistic chat reactions/messages are not made authoritative successes; preserve current semantics. On account/session/persona/authorized child context change, cancel transient UI work, clear old overlays/visual snapshots and nav metadata, prevent stale UI updates, show only newly authorized content. Do not store private data in new persistent cache, URL state, animation screenshot, analytics or logs. Do not retain protected view trees for tab history. Native/PWA screenshot transitions must not cross identity or permission boundaries. Existing app/OS screenshot policy unchanged. No new telemetry service. Test fixtures use synthetic data, not real school records. No broadening of auth or access for visual QA. Preserve current session expiry/role partition and deep-link validation.

## D22 — UI performance budget and fallback gates

Local visual response target <=100ms, web field INP p75 <=200ms when representative data exists; lab interaction times are not field INP evidence. Device frame budget ~16.7ms at 60Hz, ~8.3ms at 120Hz; target smooth native rendering, not guarantee hardware refresh. CR-10 controls measurement: same environment, 3 warm-ups and >=20 measured per baseline/candidate run, two paired runs, median and p95 nearest-rank; press p95<=100ms, reproducible regression beyond max(10% baseline p95, one frame interval) or +2pp missed frames blocks pending remediation/review; no field INP claim from lab. No animation-related request, artificial wait, full-page rerender or per-frame React state layout thrash. Transform/opacity for interactive web motion; use native gesture progress/animation state in Compose. Avoid animating layout properties during drag; reserve geometry, use composited transforms, no full-screen blur, max one eligible backdrop blur layer + overlay scrim. No global infinite animation; static skeleton acceptable and preferred under reduced motion. Scroll listeners at shared owner, clean on unmount/scope changes; coalesce work; no repeated layout reads/writes. Stable keys and cached derived presentation data without changing privacy policy. Lazy rendering for measured long lists; small forms remain simple. Do not optimize by dropping accessibility, data or required actions.

### Technical compatibility gates before affected implementation

| Gate | Verify | Pass decision | Fallback if not proven |
|---|---|---|---|
| G1 Android navigation | compile against existing Activity Compose; real system back progress/cancel/commit, dirty screen and root; no nav dependency change | use PredictiveBackHandler for supported clean detail | existing normal BackHandler; report limitation, no NavHost migration |
| G2 shared transition | browser/Compose API support, committed authorized target ready, rapid cancel, identity switch privacy, no private snapshot exposure | scoped safe shared element | no snapshot; direct/150ms fade |
| G3 motion | shared tween/spring presets, interruption, reduced motion, no input delay | platform-specific shared presets | shared tween/instant, no custom library |
| G4 Arabic typography | compare existing IBM Plex Arabic and system fallback at 100/200%, German/Arabic layout and glyphs; capture evidence | keep existing unless owner approves alternative | existing Arabic font; no font migration |
| G5 dense list performance | representative synthetic large roster/chat, stable edit/scroll/focus and measured frame behavior | lazy/virtual rendering if necessary using approved infrastructure | current list with scoped rendering improvements; no new dependency |
| G6 PWA chrome/gestures | WebKit and Chromium, standalone Safari device if available, safe areas, keyboard, scroll/drag/blur and capability fallback | enable optional capability per eligible screen | opaque, static nav, accessible buttons, normal scrolling |

These are verification tasks, not permission to change architecture. New dependency or materially different behavior requires separate owner approval. If physical iPhone/Android not available, mark device acceptance pending rather than claim full native parity. No unapproved alternative from implementer.

## 23. Integration scope and traceability requirements

The existing audit's inventory covers 80 web feature TSX, 51 web route TSX, 13 web shared UI TSX, 89 Android Kotlin source files and 12 web CSS files (245 enumerated files; static inspection, not proof every line/behavior was examined). Include public offline HTML/CSS/JS, theme/resources, manifest/layout and related UI state helpers. Refresh inventory at plan start. Every UI-bearing file is classified: change, reuse/no-change, non-UI/out-of-scope with reason. Every actual route/overlay/async region has a placement row. Every old audit finding (T, A, L, F, N, R, IOS, AND, UX and unnumbered screen findings) must map to a decision, file/symbol, state and acceptance evidence. The 57 design-review IDs below are a separate closure ledger. D16–D22 are normative, not optional future polish.

| Domain | Required patterns | Current source anchors (non-exhaustive until exact matrix) |
|---|---|---|
| Shared shell/navigation | D01–04, D08–10, D15, D20–22 | `apps/web/src/ui/Shell.tsx`, SchoolLink, MoreGroup, AppSettingsSheet, PullToRefresh, tab-ownership/contextual-back; Android `ui/SchoolShell.kt`, `identity/SchoolWorkspace.kt`, SchoolRoutes |
| Shared base/theme | D01, D04–08, D11, D15–16, D20 | `school.css`, `native-polish.css`, `teacher-polish.css`, `teacher-academic.css`, `mobile-account-polish.css`, Feature CSS modules; `ui/SchoolTheme.kt`, `NativePolish.kt`, `AsyncSurface.kt` |
| Home/queues | hero, metrics, lists, actual loading | SchoolHome, WorkQueues, HomeGreeting, RoleHero |
| Students/families/staff/classes | search, list/detail, scopes, forms, wizard, import | Families, FamilyGroups, FamilyPeople, NewFamily, FamilyImport, StaffWorkspace, DirectStaffForm, StaffAssignments, ClassTeachersPanel, AdminClassMonitor, AdminTeachingOverview, Enrollments and counterparts |
| Attendance | roster, date/scope, status, offline, history | DailySheet, AttendanceHistory, CachedAttendance, FamilyExcuse, RowDetails, OfflineAttendanceScreen, draft controllers preserved |
| Academics | grouped subject/assessment rows, editors, dense roster | Homework, Exams, ExamMarks, Evaluations, Curriculum, Gradebook, AcademicReport, TeachingActivity, AssessmentScope and counterparts |
| Calendar/timetable | D12 plus D07/08/D18 | Calendar, Timetable, TimetableEditor, CalendarScreen, TimetableScreen |
| Finance | records, numeric hierarchy, forms, filters, confirmation | FinanceOverview, FinanceReports, FinanceNavigation, FamilyFinance, InvoiceDetails, IssueInvoices, RecordPayment, ReceiptDetails, Cashbook, BankSettings, FeeSettings, AutomaticBilling, Reconciliation, StopQueue/Request/Review, TransferDetails and counterparts |
| Communication | D13, D06–11, D16 | ThreadInbox, Conversation, MediaComposer, VoiceDraftPreview, SharedChatMedia, ContactDirectory, StartConversation, BroadcastComposer, SchoolPublishing, NotificationCenter, ReportQueue, HomeUpdates, CommunicationHub and counterparts |
| Public/account/system | D17 and shared forms/recovery | account routes, ProfileEditor, AccountPreferences, SecurityForms, PasswordField, SessionControls, Invitations, OptionalInstallLink, AccountScreen, SignInScreen, SecurityScreen, ReleaseVersionGate, public/offline |

This table is NOT blanket authorization to edit every named file. The V3 Placement Matrix binds full paths and source anchors; the future task plan must specify bounded edit regions, exact consumers, actual state/fixture predicates, test/evidence and fallback. Existing role CSS may be removed only after its approved visual behavior has been migrated. Data/authorization persona checks remain.

## 24. Original 29 reference techniques — normative disposition

| # | Technique | V3 decision / placement |
|---|---|---|
| 1 | Shrinks on scroll | iOS eligible clean long lists D03; static fallback |
| 2 | Floating pill | iOS main nav D03, Android native bar |
| 3 | Grows into menu | compact pill expands, existing More/overflow only D03/D08 |
| 4 | Swipe between tabs | existing related secondary pager/week only, not global tabs D10/D12 |
| 5 | Animated icons | navigation, existing send/mic and selection D09 |
| 6 | Search at bottom | optional presentation of existing contextual search; keep top search by default unless exact screen row approves bottom without IME conflicts; no global search feature |
| 7 | Push-over drawer | existing adaptive side navigation if supported; no new drawer action or route |
| 8 | Hold for shortcuts | existing message/thread context actions D10/D13 |
| 9 | Collapsing title | eligible roots D03 |
| 10 | Swipe back anywhere | rejected as global gesture; system back D03/D10 |
| 11 | Rolling numbers | confirmed KPI only D09/D14 |
| 12 | Staggering | initial Home <=4 sections D09 |
| 13 | Exaggeration | restrained success/press feedback D09 |
| 14 | Shared element | gated same-scope identity/media D09/G2 |
| 15 | Origin awareness | existing menus/overlays D08/D09 |
| 16 | Morph | existing icon-search/mic/pill D09 |
| 17 | Scroll snap | existing related strip/pager D10/D12 |
| 18 | Squash/stretch | web press .98; native ripple D09 |
| 19 | Rubber banding | scoped resistance, native scroll D10 |
| 20 | Labor illusion | rejected; real progress only D11 |
| 21 | Doherty threshold | immediate local response target D22 |
| 22 | Anticipation | functional press/pending feedback D04/D09/D11 |
| 23 | Skeleton screens | matching async-region matrix D11 |
| 24 | Fitts's law | touch target and action gap D04/D12 |
| 25 | Von Restorff effect | primary action and KPI hierarchy D04/D14 |
| 26 | Change blindness | preserve context, highlight real changed item D06/D09 |
| 27 | Interruptible motion | cancel/retarget, security reset D09/D21 |
| 28 | Peak-end rule | confirmed operation feedback D11 |
| 29 | Fling | native scroll or scoped settle D10 |

## 25. Focused QA strategy and acceptance

Use existing root scripts (`pnpm qa:web`, `pnpm check:types`, `pnpm build:web`, Android QA/build/instrumentation as defined in repo) and existing fixture isolation. Exact test paths, names, selectors/semantics and CI requirements are defined in the subsequent implementation plan. Do not invent a test framework. New behavioral tests written before relevant product code when red/green meaningful; characterize existing behavior first for preservation tests; visual criteria require actual render evidence, not just class assertions. Old visual assertions may be updated only to documented approved design difference; behavioral/authorization tests must preserve expectations. Never disable required checks. Follow the owner-selected B00–B10 schedule in V3 registry: write/run affected tests before product edits, RED or baseline characterization, GREEN, related cumulative tests, visual/motion review and batch CI gate. Required final project test/build/CI and all consumer evidence before merge. CR-06 and CR-11 control cross-batch dependency and closure. No automatic golden update. Screenshots from synthetic fixtures only. Avoid hundreds of duplicate role tests: shared contract once, representative integrations per platform plus role-specific authorized destination smoke.

| Test group | Observable acceptance | Representative placement |
|---|---|---|
| UI-T01 tokens/state | computed colors, actual pair contrast, shapes/spacing/state usage; no unapproved persona style | shared Button/Row/Input/Theme, Calendar/Finance/Staff |
| UI-T02 touch/actions | actual hit rectangles/no overlap, click correct action, busy prevents duplicate event without mutation changes | calendar arrows, class disclosure, staff cancel, family actions, check rows |
| UI-T03 shell/layout | root/detail/editor/chat, safe areas, keyboard/focus, no overflow/covered CTA | Home, RecordPayment, chat, security |
| UI-T04 navigation | tab restore/reselect/back/deep link, role/session isolation, dirty/pending handling, predictive cancel/commit fallback | both shells; Admin/Teacher/Parent authorized smoke |
| UI-T05 button feedback | default/pressed/focus/disabled/busy, actual confirmed result, stable dimensions | profile save, attendance save, payment existing fixture |
| UI-T06 forms/dense | keyboard type, validation/error focus, full-row checkbox, localized long values, draft preservation | Gradebook, DailySheet, FamilyImport, finance input, login |
| UI-T07 overlays | opener/placement, modal focus/inert/restore, top-only escape/back, dirty guard, drag cancellation | Calendar, ChildPicker, Finance filters, attachments |
| UI-T08 motion/gestures | real pointer follow and axis lock, cancel/retarget, no layout jump, reduced motion, no old scope | swipe row, sheet, pull-to-refresh, nav, selected indicator |
| UI-T09 async | cold/fast/slow, matching shape, no blank refresh, empty/error/retry/offline, real progress | Home, Calendar, Finance, Conversation, offline attendance |
| UI-T10 calendar | actual date/month/week selection, today+selected+event, narrow cell alternate, RTL and no date model changes | Calendar, Timetable |
| UI-T11 comms | actual existing send/retry/reaction/voice UI, composer above keyboard, preserve old-message anchor and permissions | Inbox, Conversation, media/voice fixture |
| UI-T12 accessibility/adaptive | computed contrast, 320 reflow, 200% text, RTL/DE, dark/light, keyboard, accessible labels, split fits | shared screens + one dense screen + account/offline |

Coverage layers: L1 contract/token; L2 rendered component behavior; L3 critical real feature integrations; L4 visual/device verification. Use pairwise combination for broad visual modes, but mandatory high-risk combinations: 320 + German long labels + keyboard; narrow + Arabic RTL + dark; large font + sticky actions; Android back cancel and old-version fallback; role/account switch during transition; dirty attendance/gradebook/payment context; offline recovery; chat recording/keyboard and reading old timeline. Test actual app in WebKit/Chromium and Android emulator using existing QA; emulator does not prove physical device acceptance. iPhone installed PWA on actual device and Android actual device acceptance remains evidence-dependent. Don't claim all tests pass until fresh output exists.

## 26. Design-review closure ledger — 57 numbered findings

**Status for every row:** addressed by written V3 decision, pending implementation/verification. Conditional gates are explicit decisions with fallback, not proof of API compatibility. This ledger is not the final original-audit-to-file matrix.

| Review ID | Corrected contract | Design | QA / gate |
|---|---|---|---|
| P0-01 | Guard tab/back/reselect/role exits, scoped transient stack, preserve drafts | D03/D21 | T04/T06 |
| P0-02 | Cancel and clear visual scope, no private snapshots, conditional transitions | D09/D21 | T04/T08/G2 |
| P0-03 | Existing idempotency/lifecycle; confirmed success only | D04/D11/D21 | T05/T06 |
| P0-04 | Dirty/pending/recording/upload-safe dismissals, session expiry hides content | D08/D21 | T07/T04 |
| P1-01 | Full semantic palette, state/overlay/chat tokens | D01/D20 | T01 |
| P1-02 | Separate decorative separator and 3:1 control outline, actual contrast | D01/D15 | T01/T12 |
| P1-03 | Selection marker plus semantic state, not tint alone | D01/D20 | T01/T12 |
| P1-04 | Type size/line height/weight, Arabic font preservation | D01 | T12/G4 |
| P1-05 | 8 related, 12 independent, documented dense exceptions | D01/D04/D12 | T02 |
| P1-06 | Shell screen kinds, explicit per-route nav visibility later | D02/D03 | T03/T04 |
| P1-07 | Max two trailing actions, preserve existing destinations via mapped overflow | D02/D15 | T03/T12 |
| P1-08 | Eligible compact nav, stable clearance, focus/IME/reduced-motion safeguards | D03 | T03/T08/G6 |
| P1-09 | Keep custom Android stack, gated PredictiveBackHandler, no automatic dependency | D03/D22 | T04/G1 |
| P1-10 | Minimum, not fixed, text-control heights | D02/D04/D15 | T02/T12 |
| P1-11 | Stable busy button geometry, long label wrap | D04/D20 | T05/T12 |
| P1-12 | Focus token, offset, visible focus | D01/D04/D15 | T01/T12 |
| P1-13 | Chevron only actual navigation | D06/D16 | T01 |
| P1-14 | Group related rows, independent content cards remain | D05 | T01/T03 |
| P1-15 | Separate sibling row/action hit areas, no nested interactive control | D06 | T02 |
| P1-16 | Keyboard/input type and preserved parsing | D07 | T06 |
| P1-17 | Existing validation timing, error placement, retain input | D07/D20 | T06 |
| P1-18 | Scroll/drag ownership, IME and dirty sheet guards | D08/D10 | T07/T08 |
| P1-19 | Single primary modal, top-only close, snackbar clearance | D08/D11 | T07/T03 |
| P1-20 | Safe conditional shared element, no delayed navigation | D09/D22 | T08/G2 |
| P1-21 | Immediate response distinct from duration | D09/D22 | T08 |
| P1-22 | Shared spring/tween presets and gate/fallback | D09/D22 | T08/G3 |
| P1-23 | Confirmed dashboard only, final accessible value, unit changes direct | D09/D14 | T05/T08 |
| P1-24 | Android system long press, web fallback | D10 | T08/T11 |
| P1-25 | Distance+velocity+direction, no automatic destructive swipe | D10 | T08/T11 |
| P1-26 | Axis lock, native vertical scroll | D10 | T08 |
| P1-27 | Refresh eligibility, native/duplicate conflict guard | D10/D11 | T08/T09/G6 |
| P1-28 | Only one swipe row open | D10 | T11 |
| P1-29 | Pointer cancel/interruption restores stable visual state | D09/D10 | T08 |
| P1-30 | No artificial skeleton dwell; geometry and fast response | D11 | T09 |
| P1-31 | Expanded async-region map, only existing requests | D11 | T09 |
| P1-32 | Timed simple feedback, extended/persistent actionable state | D11 | T05/T09/T12 |
| P1-33 | Separate error/permission/conflict/expired/offline states | D11/D17/D20 | T09 |
| P1-34 | Explicit width formula, dense grid exception and alternate date picker | D12 | T02/T10 |
| P1-35 | Composable today/selected/event/holiday states | D12 | T10 |
| P1-36 | Group-aware bubble corners | D13 | T11 |
| P1-37 | Text/media width and long-link handling | D13/D15 | T11/T12 |
| P1-38 | Emoji-only limited presentation | D13 | T11 |
| P1-39 | Reply preview and existing referenced-message path | D13 | T11 |
| P1-40 | Actual audio playback progress | D13 | T11 |
| P1-41 | Composer above IME, preserve follow-tail/anchor | D02/D13 | T03/T11 |
| P1-42 | Visible new-item motion only; don't disrupt reading | D09/D13 | T11/T08 |
| P1-43 | Map existing delivery states only | D13/D20/D21 | T11 |
| P1-44 | Split view only if actual min pane widths fit | D15 | T03/T12 |
| P1-45 | Font-scale/keyboard/landscape focus and sticky fallbacks | D02/D15 | T03/T12 |
| P1-46 | Independent keyboard focus system and restoration | D04/D08/D15/D20 | T07/T12 |
| P1-47 | Capability matrix and device verification gates | D15/D22 | T04/T08/G1–G6 |
| P2-01 | Stable avatar size, localized fallback, no stale image | D06/D16/D21 | T01/T12 |
| P2-02 | 99+ visual, exact accessible count | D06 | T01/T12 |
| P2-03 | Semantic icon containers, no arbitrary persona palette | D01/D06/D16 | T01 |
| P2-04 | Map additional switch/icon/error/image/badge/disclosure/IME motion | D09/D13 | T08/T11 |
| P2-05 | One haptic threshold event; system settings | D10 | T08/G1/G6 |
| P2-06 | Existing pinned/muted/archived semantic indicators | D13/D16 | T11 |

## 27. Strict execution rules and remaining decisions

1. Implement only approved placement rows and named files; no role-specific style system, no new domain behavior, no opportunistic refactoring or dependency changes.
2. Preserve existing API payloads, business calculations, auth guards, RLS, request/draft/cache lifecycles, routes/deep links, account/session boundaries, and all current actions. Never hide unauthorized failures with design changes.
3. Use shared semantic component and token; no local duplicate where shared equivalent exists. New semantic variant must be specified first. Platform-native control may retain built-in geometry/motion where noted; document compatibility fallback rather than rewriting native behavior for arbitrary parity.
4. Exact plan row must contain finding ID, D-section, full path/symbol, before/after, placement, states, platform values, allowed edits, excluded changes, test name/evidence and fallback. Keep a progress ledger with red/green or characterization evidence and verified commit; don't repeat completed work.
5. On ambiguity or failing gate, stop affected task, record exact conflict and fallback; continue only independent approved work. No silent downgrade, no old test deletion, no fabricated screenshots/test results. CI required checks and merge rules remain.

**Freeze binding:** Final Design Freeze V3.0 resolves CR-01–CR-13, including measurable visual targets, exact timing/gesture limits, stable busy state, phase dependencies, performance protocol, per-platform applicability and scoped UI-only TDD. Owner ratification of the packet and the executable plan is still required. B00/owning batches must bind real reachable source branches, scene fixtures, precise header action mapping, actual async state and compatible platform/fallback evidence. Do not start product changes on an unbound or ambiguous row. No automatic visual approval or device waiver.

## 28. Verification record

- Source main rechecked at the pinned SHA. V2 source and placement and V2.1 acceptance document/registry match their recorded SHA-256 values. Current V3 artifacts are separate derivatives, not a modification of historical sources.
- D01–D22, 57 design-review IDs and 29 reference technique dispositions retained. All 130 scenario IDs and 175 numbered source-to-case bindings are retained in the V3 registry; additional 12 unnumbered audit areas retained. Check exact consumer assertions before execution, not just link counts.
- Historical V2 opaque-pair calculation checked 94 designated pairs; it was not a rendered contrast certification. The freeze verification is structural only; all runtime evidence remains unrun.
- Original placement JSON unavailable; reconstructed lookup from verified Markdown. Static scene/region seeds require B00 reachability/fixture binding. No app, device, CI or independent visual approval in this planning turn.

## References and provenance

- Repository baseline: https://github.com/ahmedmohameda7222-ship-it/Madrasty-el-arabia/tree/1821d9f47fffa7729badf8465ed875225d442163
- Apple HIG, Tab bars: https://developer.apple.com/design/human-interface-guidelines/tab-bars
- Apple HIG, Sheets: https://developer.apple.com/design/human-interface-guidelines/sheets
- Apple HIG, Accessibility: https://developer.apple.com/design/human-interface-guidelines/accessibility
- Android, predictive back: https://developer.android.com/guide/navigation/custom-back/predictive-back-gesture
- Android, access predictive back progress: https://developer.android.com/develop/ui/compose/system/predictive-back-progress
- MDN, Using View Transition API: https://developer.mozilla.org/en-US/docs/Web/API/View_Transition_API/Using
- W3C, WCAG 2.2: https://www.w3.org/TR/WCAG22/
- W3C, Non-text Contrast: https://www.w3.org/WAI/WCAG22/Understanding/non-text-contrast
- W3C, Target Size (Minimum): https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum
- W3C, Reflow: https://www.w3.org/WAI/WCAG22/Understanding/reflow

The project-specific values are designer decisions proposed for collective owner ratification, not mandated by cited platform documents. Previous interactive previews are illustrative, not production reference code. No independent reviewer, device run, code change or GitHub commit performed in this freeze candidate.

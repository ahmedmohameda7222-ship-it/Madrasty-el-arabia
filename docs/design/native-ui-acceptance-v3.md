# Madrasty El Arabia — Acceptance Test Specification V3.0

**Status:** freeze candidate, all cases specified not run. The JSON registry is authoritative for exact consumer trace bindings and case fields; this document is its readable companion. Owner ratification and executable plan approval remain required.

## Execution and applicability

Use Final Design Freeze CR-01–CR-13, V3 registry B00–B10, scene catalog and D01–D22. Before each affected product edit run actual test RED (or passing preservation characterization); GREEN then relevant cumulative regression and independent review. Bind actual fixture/consumer/render predicate; no missing device waiver, no automatic golden. B10 includes all applicable case instances and required checks on final candidate.

| Batch | Assigned new scenarios |
|---|---:|
| B00 | 0 |
| B01 | 7 |
| B02 | 18 |
| B03 | 12 |
| B04 | 23 |
| B05 | 17 |
| B06 | 15 |
| B07 | 10 |
| B08 | 10 |
| B09 | 17 |
| B10 | 1 |

## B00 — Baseline & compatibility
No production code; recheck current baseline, complete reachable scene/fixture/actual branch manifest, source/action bindings, relevant G1–G6 supported/fallback evidence and baseline captures/measurements; no invented fixtures or API.


## B01 — Tokens, typography and icons
D01/D16/D20 base; real rendered color, typography and semantics. Check Arabic G4 first.

### UI-T01-01 — Semantic light/dark palette
Kind: R; applicable platform profiles: WI, WA, WD, A; status: SPECIFIED_NOT_RUN.
- Preconditions: Real enabled primary, secondary, warning, error, info and success controls on populated home and settings; both themes
- Steps: Change theme through existing setting; inspect rendered foreground/background pairs and actual composited colors
- Expected: Approved D01 pairs, text >=4.5:1 (large >=3:1), no white icon on dark-mode mint primary; state meaning conveyed by text/icon
- Failure: Use fixed white New Chat foreground on mint or local calendar palette with inadequate contrast
- Applicability: Only actual supported consumer and condition; use device/variant requirements in freeze catalog. W is real web, A actual Compose, I installed iPhone; no engine-as-device claim.
- Files: AK-089 `apps/android/app/src/main/java/de/madrasty/app/ui/SchoolTheme.kt` (SchoolTheme@45; SchoolWorkspaceTheme@54); CS-003 `apps/web/src/app/school.css` (shared variables; .plain-button/.primary-button/.hero-action; .auth-card/.auth-form; .group-row; .school-content; .class-settings-toggle; .comms-*; .family-*); CS-002 `apps/web/src/app/native-polish.css` ([data-platform=ios/android]; [data-reference-*]; .school-nav; .comms-hub; .comms-message; .final-new-chat)
- Test destinations: web: `qa/web/ui-native-v2-contract.spec.ts`; android: `apps/android/app/src/androidTest/java/de/madrasty/app/school/NativeV2ContractTest.kt`
- Evidence: candidate SHA + fixture ID + actual assertion result or reviewer checklist; failure trace / screenshot when failing; rendered geometry/semantics and annotated capture for visual assertions
- Additional consumer file IDs: AK-084, AK-089, CS-002, CS-003, CS-006, CS-009, CS-010, WU-001, WU-005, WU-011
- Consumer-specific trace assertions: P1-01: Actual semantic pairs across light/dark/state families including chat and pressed/disabled; theme no reset. | P1-02: Essential outline and focus >=3:1, normal text >=4.5 on actual composite; decorative separator exception only. | P2-03: Semantic icon name/size/color across roles; original brand preserved.

### UI-T01-02 — Shared presentation across personas
Kind: R; applicable platform profiles: WI, WA, WD, A; status: SPECIFIED_NOT_RUN.
- Preconditions: Admin, Teacher, Guardian fixtures with equivalent shared primitive types; same width, locale and theme
- Steps: Open each root and compare same semantic components, excluding content and authorized action differences
- Expected: Identical platform token mapping, min sizes, padding, shape and state behavior for like components; role only affects allowed content
- Failure: Reintroduce persona-specific radius or palette for identical primitive
- Applicability: Only actual supported consumer and condition; use device/variant requirements in freeze catalog. W is real web, A actual Compose, I installed iPhone; no engine-as-device claim.
- Files: WF-073 `apps/web/src/features/school/SchoolHome.tsx` (SchoolHome@32; TeacherHome@49; GuardianHome@72; TodayLessons@98); AK-077 `apps/android/app/src/main/java/de/madrasty/app/school/SchoolHomeScreen.kt` (SchoolHomeScreen@91; AdminHome@136; DashboardPanel@287; DashboardValue@293; AdminTasksScreen@301; TeacherHome@339; GuardianHome@371; HomeSchedule@393; HomeLesson@430; SchoolWorkQueueScreen@446; HomeUpdates@513); WU-011 `apps/web/src/ui/RoleHero.tsx` (RoleHero@6); AK-087 `apps/android/app/src/main/java/de/madrasty/app/ui/RoleHero.kt` (RoleHero@30; AdminRoleHero@34; GuardianRoleHero@38; RoleHeroContent@45)
- Test destinations: web: `qa/web/ui-native-v2-contract.spec.ts`; android: `apps/android/app/src/androidTest/java/de/madrasty/app/school/NativeV2ContractTest.kt`
- Evidence: candidate SHA + fixture ID + actual assertion result or reviewer checklist; failure trace / screenshot when failing; rendered geometry/semantics and annotated capture for visual assertions
- Additional consumer file IDs: none
- Consumer-specific trace assertions: see scenario steps

### UI-T01-03 — Essential outline and focus contrast
Kind: R; applicable platform profiles: WI, WA, WD, A; status: SPECIFIED_NOT_RUN.
- Preconditions: Enabled outlined fields/buttons and dark/light surfaces
- Steps: Measure outline and focus against adjacent colors; navigate by keyboard or supported native focus
- Expected: Outline/focus essential >=3:1; decorative separator not used as sole outline; 2px/2dp visual focus target where supported
- Failure: Replace control outline with low-contrast decorative separator
- Applicability: Only actual supported consumer and condition; use device/variant requirements in freeze catalog. W is real web, A actual Compose, I installed iPhone; no engine-as-device claim.
- Files: AK-084 `apps/android/app/src/main/java/de/madrasty/app/ui/NativePolish.kt` (PolishDetailHeader@42; PolishGroup@56; PolishEditor@68; PolishRow@75; PolishScopeSelector@99; PolishScopeSheet@110); CS-003 `apps/web/src/app/school.css` (shared variables; .plain-button/.primary-button/.hero-action; .auth-card/.auth-form; .group-row; .school-content; .class-settings-toggle; .comms-*; .family-*); CS-006 `apps/web/src/features/finance/FinanceWorkspace.module.css` (.balance; .metrics; .entries; .panel; .switchRow; .feeTabs; .financeNav; [data-finance-audience=guardian])
- Test destinations: web: `qa/web/ui-native-v2-contract.spec.ts`; android: `apps/android/app/src/androidTest/java/de/madrasty/app/school/NativeV2ContractTest.kt`
- Evidence: candidate SHA + fixture ID + actual assertion result or reviewer checklist; failure trace / screenshot when failing; rendered geometry/semantics and annotated capture for visual assertions
- Additional consumer file IDs: AK-084, AK-089, CS-002, CS-003, CS-009, CS-010, WF-061, WU-003
- Consumer-specific trace assertions: P1-02: Essential outline and focus >=3:1, normal text >=4.5 on actual composite; decorative separator exception only. | P1-12: 2px visual focus target and offset where supported; keyboard focus independent of selected/error. | P1-46: Visible focus, error+focus coexist, modal restoration and logical keyboard traversal.

### UI-T01-04 — Selected state semantic marker
Kind: R; applicable platform profiles: WI, WA, WD, A; status: SPECIFIED_NOT_RUN.
- Preconditions: Two or more authorized choices
- Steps: Select another item by tap and by accessible alternative
- Expected: Selected indicator beyond tint plus correct semantic selected state, exactly one selected for single selection
- Failure: Remove check/filled icon and selected semantics leaving only tint
- Applicability: Only actual supported consumer and condition; use device/variant requirements in freeze catalog. W is real web, A actual Compose, I installed iPhone; no engine-as-device claim.
- Files: WF-002 `apps/web/src/features/academics/AssessmentScope.tsx` (AssessmentScope@15); AK-005 `apps/android/app/src/main/java/de/madrasty/app/academics/AssessmentScope.kt` (AssessmentScope@35); WF-034 `apps/web/src/features/finance/FinanceNavigation.tsx` (FinanceNavigation@7; ParentFinanceTabs@20); AK-042 `apps/android/app/src/main/java/de/madrasty/app/finance/FinancePresentation.kt` (FinanceBalanceCard@56; FinanceRecordRow@66; FinanceRecordAmount@86; FinancePayerSummary@94; ParentFinanceTabs@124; ParentInvoiceRow@132; FinanceMonthPicker@154; FinanceScopePicker@193)
- Test destinations: web: `qa/web/ui-native-v2-contract.spec.ts`; android: `apps/android/app/src/androidTest/java/de/madrasty/app/school/NativeV2ContractTest.kt`
- Evidence: candidate SHA + fixture ID + actual assertion result or reviewer checklist; failure trace / screenshot when failing; rendered geometry/semantics and annotated capture for visual assertions
- Additional consumer file IDs: AK-084, AK-088, WF-034, WF-039, WU-013
- Consumer-specific trace assertions: P1-03: Visible selection indicator plus semantic selected/checked state, not tint alone.

### UI-T01-09 — Brand and icon meaning
Kind: P; applicable platform profiles: WI, WA, WD, A; status: SPECIFIED_NOT_RUN.
- Preconditions: Existing seal, back, edit, delete, media play and more actions
- Steps: Inspect actual assets and switch direction/theme
- Expected: Existing school identity retained; consistent action meaning, localized label for icon-only action; directional arrow mirrors, media/logo do not
- Failure: Mirror logo or use destructive icon for edit
- Applicability: Only actual supported consumer and condition; use device/variant requirements in freeze catalog. W is real web, A actual Compose, I installed iPhone; no engine-as-device claim.
- Files: WU-005 `apps/web/src/ui/Icon.tsx` (Icon@44); WU-001 `apps/web/src/ui/AccountIcon.tsx` (AccountIcon@2); AK-088 `apps/android/app/src/main/java/de/madrasty/app/ui/SchoolShell.kt` (SchoolShell@78; SchoolIcon@172; SchoolNavigationBar@177); AK-001 `apps/android/app/src/main/java/de/madrasty/app/MainActivity.kt` (onCreate@37; onNewIntent@97; acceptIntent@102)
- Test destinations: web: `qa/web/ui-native-v2-contract.spec.ts`; android: `apps/android/app/src/androidTest/java/de/madrasty/app/school/NativeV2ContractTest.kt`
- Evidence: candidate SHA + fixture ID + actual assertion result or reviewer checklist; failure trace / screenshot when failing; rendered geometry/semantics and annotated capture for visual assertions; baseline result and candidate result; isolated domain boundary evidence if mutation involved
- Additional consumer file IDs: AK-084, WU-001, WU-005, WU-011
- Consumer-specific trace assertions: P2-03: Semantic icon name/size/color across roles; original brand preserved.

### UI-T01-10 — Typography tokens at rendered consumers
Kind: R; applicable platform profiles: WI, WA, WD, A; status: SPECIFIED_NOT_RUN.
- Preconditions: Representative title, body, supporting, caption, KPI in both locales at base scale
- Steps: Measure computed web size/line-height or resolved Compose text style and verify actual rendered glyphs
- Expected: D01 role values including body 17/24 web, 16/24 Android, caption 12/16, Arabic normal/supporting >=1.5 and no clipping
- Failure: Override body or caption locally to tiny font or clip Arabic diacritics
- Applicability: Only actual supported consumer and condition; use device/variant requirements in freeze catalog. W is real web, A actual Compose, I installed iPhone; no engine-as-device claim.
- Files: CS-003 `apps/web/src/app/school.css` (shared variables; .plain-button/.primary-button/.hero-action; .auth-card/.auth-form; .group-row; .school-content; .class-settings-toggle; .comms-*; .family-*); CS-004 `apps/web/src/app/teacher-academic.css` (.teacher-academic-work; .teacher-gradebook > .header-actions; .group-list button.group-row); AK-089 `apps/android/app/src/main/java/de/madrasty/app/ui/SchoolTheme.kt` (SchoolTheme@45; SchoolWorkspaceTheme@54)
- Test destinations: web: `qa/web/ui-native-v2-contract.spec.ts`; android: `apps/android/app/src/androidTest/java/de/madrasty/app/school/NativeV2ContractTest.kt`
- Evidence: candidate SHA + fixture ID + actual assertion result or reviewer checklist; failure trace / screenshot when failing; rendered geometry/semantics and annotated capture for visual assertions
- Additional consumer file IDs: AK-083, AK-089, CS-003, CS-009, WU-008
- Consumer-specific trace assertions: A09: Measure actual Calendar eyebrow >=12/16 or approved redundant removal; no .69rem result. | P1-04: Measure size/line height/weight, Arabic >=1.5 normal/supporting and no clipping; G4 preserve font.

### UI-T01-12 — Theme continuity and first paint
Kind: R; applicable platform profiles: WI, WA, WD, A; status: SPECIFIED_NOT_RUN.
- Preconditions: Synthetic authorized clean detail and dirty editor; same identity, system theme and explicit preference paths.
- Steps: Set system dark with preference System; change OS theme during stable editor; set explicit light and change OS again; cold launch in stored dark.
- Expected: Correct active D01 palette on first stable render; explicit preference overrides OS; no avoidable opposite-theme app frame, no route/scope/draft reset or write.
- Failure: Theme switch remounts editor or system change overrides explicit theme.
- Applicability: Only actual supported consumer and condition; use device/variant requirements in freeze catalog. W is real web, A actual Compose, I installed iPhone; no engine-as-device claim.
- Files: CS-003 `apps/web/src/app/school.css` (shared variables; .plain-button/.primary-button/.hero-action; .auth-card/.auth-form; .group-row; .school-content; .class-settings-toggle; .comms-*; .family-*); CS-002 `apps/web/src/app/native-polish.css` ([data-platform=ios/android]; [data-reference-*]; .school-nav; .comms-hub; .comms-message; .final-new-chat); AK-089 `apps/android/app/src/main/java/de/madrasty/app/ui/SchoolTheme.kt` (SchoolTheme@45; SchoolWorkspaceTheme@54); WU-013 `apps/web/src/ui/Shell.tsx` (SchoolHeader@32; SchoolShell@55; ScopedShell@75; ScopeSheet@382); AK-064 `apps/android/app/src/main/java/de/madrasty/app/identity/SchoolWorkspace.kt` (SchoolWorkspace@329; SchoolWorkspaceContent@342; SchoolTabs@589; FamilyWorkspace@675; SchoolManagement@686; SettingsGroup@730; OpenPage@755; SchoolNavigation@187; workspaceTabOwner; WorkspacePage dispatch@466–581)
- Test destinations: web: `qa/web/ui-native-v2-contract.spec.ts`; android: `apps/android/app/src/androidTest/java/de/madrasty/app/school/NativeV2ContractTest.kt`
- Evidence: candidate SHA + fixture ID + actual assertion result; First-paint frame sequence + before/after route, input, and scope observations.
- Additional consumer file IDs: AK-089, CS-002, CS-003, CS-006, CS-009
- Consumer-specific trace assertions: P1-01: Actual semantic pairs across light/dark/state families including chat and pressed/disabled; theme no reset.


## B02 — Shell, navigation and privacy
Screen modes, existing navigation and guard contracts; use existing overlay controls until B04. G1 before predictive back.

### UI-T03-01 — Root header priority and scope row
Kind: R; applicable platform profiles: WI, WA, WD, A; status: SPECIFIED_NOT_RUN.
- Preconditions: All role roots with notifications, profile, permitted role switch and scope
- Steps: Open roots; inspect header and account menu; choose existing scope
- Expected: At most two trailing actions; notifications first and account second when present; profile/settings/role remain reachable; scope row directly below title
- Failure: Remove settings or role access, retain five crowded header actions
- Applicability: Only actual supported consumer and condition; use device/variant requirements in freeze catalog. W is real web, A actual Compose, I installed iPhone; no engine-as-device claim.
- Files: WU-013 `apps/web/src/ui/Shell.tsx` (SchoolHeader@32; SchoolShell@55; ScopedShell@75; ScopeSheet@382); AK-088 `apps/android/app/src/main/java/de/madrasty/app/ui/SchoolShell.kt` (SchoolShell@78; SchoolIcon@172; SchoolNavigationBar@177); AK-064 `apps/android/app/src/main/java/de/madrasty/app/identity/SchoolWorkspace.kt` (SchoolWorkspace@329; SchoolWorkspaceContent@342; SchoolTabs@589; FamilyWorkspace@675; SchoolManagement@686; SettingsGroup@730; OpenPage@755; SchoolNavigation@187; workspaceTabOwner; WorkspacePage dispatch@466–581)
- Test destinations: web: `qa/web/ui-native-v2-shell.spec.ts`; android: `apps/android/app/src/nativeQaAndroidTest/java/de/madrasty/app/qa/NativeV2JourneyTest.kt`
- Evidence: candidate SHA + fixture ID + actual assertion result or reviewer checklist; failure trace / screenshot when failing; rendered geometry/semantics and annotated capture for visual assertions
- Additional consumer file IDs: AK-035, AK-054, AK-088, CS-002, CS-003, WF-026, WU-003, WU-007, WU-013
- Consumer-specific trace assertions: N08: One mode authority; actual header visibility, title and actions match screen type. | R14: Max2 header actions; scope row, long labels and exact badge count no overlap. | P1-07: Max2 trailing; existing profile/settings/role and scope preserved, overflow reachable. | 3 Grows into menu: Tap compact expands all existing tabs; More/overflow only existing authorized actions.

### UI-T03-02 — Screen mode and tab visibility
Kind: R; applicable platform profiles: WI, WA, WD, A; status: SPECIFIED_NOT_RUN.
- Preconditions: Root, valid browse detail, profile, payment, wizard, chat, media and security routes
- Steps: Navigate by existing actions, inspect nav and header/back
- Expected: Matches V2.1 mode table: root/valid browse retains tabs, task/account/thread/media hides, correct caller and no duplicate title
- Failure: Show bottom tabs in payment or hide authorized browse tabs due to persona
- Applicability: Only actual supported consumer and condition; use device/variant requirements in freeze catalog. W is real web, A actual Compose, I installed iPhone; no engine-as-device claim.
- Files: WU-013 `apps/web/src/ui/Shell.tsx` (SchoolHeader@32; SchoolShell@55; ScopedShell@75; ScopeSheet@382); AK-064 `apps/android/app/src/main/java/de/madrasty/app/identity/SchoolWorkspace.kt` (SchoolWorkspace@329; SchoolWorkspaceContent@342; SchoolTabs@589; FamilyWorkspace@675; SchoolManagement@686; SettingsGroup@730; OpenPage@755; SchoolNavigation@187; workspaceTabOwner; WorkspacePage dispatch@466–581); WF-042 `apps/web/src/features/finance/RecordPayment.tsx` (RecordPayment@17; SimpleInvoicePayment@31; PaymentForm@92); WF-018 `apps/web/src/features/comms/Conversation.tsx` (Conversation@44; Timeline@211)
- Test destinations: web: `qa/web/ui-native-v2-shell.spec.ts`; android: `apps/android/app/src/nativeQaAndroidTest/java/de/madrasty/app/qa/NativeV2JourneyTest.kt`
- Evidence: candidate SHA + fixture ID + actual assertion result or reviewer checklist; failure trace / screenshot when failing; rendered geometry/semantics and annotated capture for visual assertions
- Additional consumer file IDs: AK-064, AK-084, AK-088, CS-002, CS-003, WU-006, WU-013
- Consumer-specific trace assertions: N01: First paint platform style stable; feature detection independently controls capability; no avoidable flash. | N04: Android guardian detail and other roles use explicit mode table, not persona styling; correct caller. | N06: Existing back action in compact header, no duplicate; original caller correct. | N08: One mode authority; actual header visibility, title and actions match screen type. | R13: Same screen-kind contracts across roles and actual adaptive widths. | P1-06: Each reachable mode uses matrix nav visibility, correct caller and no role exception invented. | 2 Floating pill: iOS expanded64/compact48 floating pill; Android native bar remains visible. | 7 Push-over drawer: Existing adaptive side nav only, no new drawer action or route; pane widths fit.

### UI-T03-03 — Single inset owner and safe areas
Kind: R; applicable platform profiles: WI, WA, WD, A; status: SPECIFIED_NOT_RUN.
- Preconditions: Portrait and landscape with simulated or real cutouts/system bar insets
- Steps: Measure content/toolbar and bottom action relative to actual window bounds
- Expected: 16 compact content inset plus applicable safe area once; no double inset or clipped system edge; 12 clearance where applicable
- Failure: Apply IME/safe padding twice or render under system bar
- Applicability: Only actual supported consumer and condition; use device/variant requirements in freeze catalog. W is real web, A actual Compose, I installed iPhone; no engine-as-device claim.
- Files: WU-013 `apps/web/src/ui/Shell.tsx` (SchoolHeader@32; SchoolShell@55; ScopedShell@75; ScopeSheet@382); AK-088 `apps/android/app/src/main/java/de/madrasty/app/ui/SchoolShell.kt` (SchoolShell@78; SchoolIcon@172; SchoolNavigationBar@177); AK-001 `apps/android/app/src/main/java/de/madrasty/app/MainActivity.kt` (onCreate@37; onNewIntent@97; acceptIntent@102)
- Test destinations: web: `qa/web/ui-native-v2-shell.spec.ts`; android: `apps/android/app/src/nativeQaAndroidTest/java/de/madrasty/app/qa/NativeV2JourneyTest.kt`
- Evidence: candidate SHA + fixture ID + actual assertion result or reviewer checklist; failure trace / screenshot when failing; rendered geometry/semantics and annotated capture for visual assertions
- Additional consumer file IDs: AK-064, AK-084, AK-088, CS-003, CS-006
- Consumer-specific trace assertions: R05: Compact inset16, standard card16, hero20; no duplicate nested padding. | R12: Android single inset owner,16/24/32 by window; no double safe-area padding.

### UI-T03-04 — Collapsing title and stable toolbar
Kind: R; applicable platform profiles: WI, WA, WD, A; status: SPECIFIED_NOT_RUN.
- Preconditions: Eligible root with long content and actual scroll
- Steps: Scroll from top through 52px web range; Android native collapse; return top
- Expected: Large title collapses to compact 17/23 web, native medium app bar on Android; one accessible heading; stable toolbar; editor/chat unaffected
- Failure: Duplicate accessible headings or collapse editor title
- Applicability: Only actual supported consumer and condition; use device/variant requirements in freeze catalog. W is real web, A actual Compose, I installed iPhone; no engine-as-device claim.
- Files: WU-013 `apps/web/src/ui/Shell.tsx` (SchoolHeader@32; SchoolShell@55; ScopedShell@75; ScopeSheet@382); AK-088 `apps/android/app/src/main/java/de/madrasty/app/ui/SchoolShell.kt` (SchoolShell@78; SchoolIcon@172; SchoolNavigationBar@177); WF-073 `apps/web/src/features/school/SchoolHome.tsx` (SchoolHome@32; TeacherHome@49; GuardianHome@72; TodayLessons@98); AK-077 `apps/android/app/src/main/java/de/madrasty/app/school/SchoolHomeScreen.kt` (SchoolHomeScreen@91; AdminHome@136; DashboardPanel@287; DashboardValue@293; AdminTasksScreen@301; TeacherHome@339; GuardianHome@371; HomeSchedule@393; HomeLesson@430; SchoolWorkQueueScreen@446; HomeUpdates@513)
- Test destinations: web: `qa/web/ui-native-v2-shell.spec.ts`; android: `apps/android/app/src/nativeQaAndroidTest/java/de/madrasty/app/qa/NativeV2JourneyTest.kt`
- Evidence: candidate SHA + fixture ID + actual assertion result or reviewer checklist; failure trace / screenshot when failing; rendered geometry/semantics and annotated capture for visual assertions
- Additional consumer file IDs: AK-088, WU-013
- Consumer-specific trace assertions: N05: Eligible header collapses over first52 web, native medium app bar Android; single accessible title. | 9 Collapsing title: Eligible root title collapses52 web, native scroll behavior; no duplicate heading.

### UI-T03-05 — Sticky action keyboard fallback
Kind: R; applicable platform profiles: WI, WA, WD, A; status: SPECIFIED_NOT_RUN.
- Preconditions: Existing editor on compact viewport, IME open; large text and landscape variant
- Steps: Focus lowest input and display validation error; scroll to submit
- Expected: Field/error and existing action visible above IME or normal-flow reachable; no covered focus/duplicate save
- Failure: Sticky footer covers input or becomes unreachable
- Applicability: Only actual supported consumer and condition; use device/variant requirements in freeze catalog. W is real web, A actual Compose, I installed iPhone; no engine-as-device claim.
- Files: WF-042 `apps/web/src/features/finance/RecordPayment.tsx` (RecordPayment@17; SimpleInvoicePayment@31; PaymentForm@92); AK-049 `apps/android/app/src/main/java/de/madrasty/app/finance/RecordPayment.kt` (RecordPayment@38; SimpleInvoicePayment@60; PaymentForm@121; ReceiptInvoicePicker@193); WF-056 `apps/web/src/features/identity/ProfileEditor.tsx` (ProfileEditor@21); AK-062 `apps/android/app/src/main/java/de/madrasty/app/identity/ProfileScreen.kt` (ProfileGreeting@55; ProfileScreen@85; ProfileValue@213; ProfileDate@224; ProfileEditLayout@241; PersonalProfileForm@255; ChildProfileForm@275)
- Test destinations: web: `qa/web/ui-native-v2-shell.spec.ts`; android: `apps/android/app/src/nativeQaAndroidTest/java/de/madrasty/app/qa/NativeV2JourneyTest.kt`
- Evidence: candidate SHA + fixture ID + actual assertion result or reviewer checklist; failure trace / screenshot when failing; rendered geometry/semantics and annotated capture for visual assertions
- Additional consumer file IDs: AK-025, AK-049, AK-088, WF-018, WF-042, WU-013
- Consumer-specific trace assertions: R08: IME cannot cover focused input/error/CTA; normal-flow fallback when cramped. | P1-41: Composer above IME, input grows to140 or available, older anchor/bottom based on follow-tail. | P1-45: 200%/system scale, landscape/IME and German/RTL; sticky bar yields, focus/CTA accessible.

### UI-T03-06 — Scroll ownership
Kind: R; applicable platform profiles: WI, WA, WD, A; status: SPECIFIED_NOT_RUN.
- Preconditions: Root long list, dense roster, thread and overlay
- Steps: Scroll within each pane from content, then use overlay scroll
- Expected: One vertical owner per pane; explicit timeline/table/overlay exception; header stable, no nested scroll trap
- Failure: Double root vertical scroll or composer scrolls away
- Applicability: Only actual supported consumer and condition; use device/variant requirements in freeze catalog. W is real web, A actual Compose, I installed iPhone; no engine-as-device claim.
- Files: WU-013 `apps/web/src/ui/Shell.tsx` (SchoolHeader@32; SchoolShell@55; ScopedShell@75; ScopeSheet@382); AK-088 `apps/android/app/src/main/java/de/madrasty/app/ui/SchoolShell.kt` (SchoolShell@78; SchoolIcon@172; SchoolNavigationBar@177); WF-013 `apps/web/src/features/attendance/DailySheet.tsx` (DailyAttendance@54; Pending@134; Sheet@182); AK-019 `apps/android/app/src/main/java/de/madrasty/app/attendance/DailySheetScreen.kt` (DailySheetScreen@72; ActiveSheet@157; AttendanceStatus@397; AttendanceConfirmationDialog@410); WF-018 `apps/web/src/features/comms/Conversation.tsx` (Conversation@44; Timeline@211); AK-025 `apps/android/app/src/main/java/de/madrasty/app/comms/Conversation.kt` (Conversation@111; ChatSendAction@300; MessageTimeline@310; ChatMessageItem@442; CommunicationBubble@518; ChatReactions@531; SharedChatMediaDialog@585)
- Test destinations: web: `qa/web/ui-native-v2-shell.spec.ts`; android: `apps/android/app/src/nativeQaAndroidTest/java/de/madrasty/app/qa/NativeV2JourneyTest.kt`
- Evidence: candidate SHA + fixture ID + actual assertion result or reviewer checklist; failure trace / screenshot when failing; rendered geometry/semantics and annotated capture for visual assertions
- Additional consumer file IDs: AK-025, AK-088, WF-018, WU-013
- Consumer-specific trace assertions: R07: One vertical owner per pane, timeline exception; no trap or header shift.

### UI-T04-01 — Authorized root destinations
Kind: P; applicable platform profiles: WI, WA, WD, A; status: SPECIFIED_NOT_RUN.
- Preconditions: Full admin, delegated admin, teacher and guardian sessions
- Steps: Enumerate visible destinations and open each authorized root
- Expected: Matches pinned baseline role/capability order; no Guardian More, unauthorized access unchanged
- Failure: Expose restricted admin route or add generic Guardian More
- Applicability: Only actual supported consumer and condition; use device/variant requirements in freeze catalog. W is real web, A actual Compose, I installed iPhone; no engine-as-device claim.
- Files: WU-013 `apps/web/src/ui/Shell.tsx` (SchoolHeader@32; SchoolShell@55; ScopedShell@75; ScopeSheet@382); AK-064 `apps/android/app/src/main/java/de/madrasty/app/identity/SchoolWorkspace.kt` (SchoolWorkspace@329; SchoolWorkspaceContent@342; SchoolTabs@589; FamilyWorkspace@675; SchoolManagement@686; SettingsGroup@730; OpenPage@755; SchoolNavigation@187; workspaceTabOwner; WorkspacePage dispatch@466–581); AK-088 `apps/android/app/src/main/java/de/madrasty/app/ui/SchoolShell.kt` (SchoolShell@78; SchoolIcon@172; SchoolNavigationBar@177)
- Test destinations: web: `qa/web/ui-native-v2-shell.spec.ts`; android: `apps/android/app/src/nativeQaAndroidTest/java/de/madrasty/app/qa/NativeV2JourneyTest.kt`
- Evidence: candidate SHA + fixture ID + actual assertion result or reviewer checklist; failure trace / screenshot when failing; baseline result and candidate result; isolated domain boundary evidence if mutation involved
- Additional consumer file IDs: none
- Consumer-specific trace assertions: see scenario steps

### UI-T04-02 — Restore clean tab context
Kind: R; applicable platform profiles: WI, WA, WD, A; status: SPECIFIED_NOT_RUN.
- Preconditions: Authorized browsing with selected child/filter, detail and known list scroll anchor
- Steps: Switch to another tab then return
- Expected: Restores last valid browsing context, filter, anchor and focus where valid; no duplicated persistent private data
- Failure: Reset every tab to root or restore wrong child/filter
- Applicability: Only actual supported consumer and condition; use device/variant requirements in freeze catalog. W is real web, A actual Compose, I installed iPhone; no engine-as-device claim.
- Files: WU-013 `apps/web/src/ui/Shell.tsx` (SchoolHeader@32; SchoolShell@55; ScopedShell@75; ScopeSheet@382); AK-064 `apps/android/app/src/main/java/de/madrasty/app/identity/SchoolWorkspace.kt` (SchoolWorkspace@329; SchoolWorkspaceContent@342; SchoolTabs@589; FamilyWorkspace@675; SchoolManagement@686; SettingsGroup@730; OpenPage@755; SchoolNavigation@187; workspaceTabOwner; WorkspacePage dispatch@466–581)
- Test destinations: web: `qa/web/ui-native-v2-shell.spec.ts`; android: `apps/android/app/src/nativeQaAndroidTest/java/de/madrasty/app/qa/NativeV2JourneyTest.kt`
- Evidence: candidate SHA + fixture ID + actual assertion result or reviewer checklist; failure trace / screenshot when failing
- Additional consumer file IDs: AK-025, AK-064, WF-018, WU-004, WU-013
- Consumer-specific trace assertions: N03: Restore valid tab anchor/filter/route; clear scoped transient metadata on account/persona switch. | R15: Preserve scroll/focus and chat anchor on refresh/insert/return; no layout jump.

### UI-T04-03 — Tab reselection behavior
Kind: R; applicable platform profiles: WI, WA, WD, A; status: SPECIFIED_NOT_RUN.
- Preconditions: Clean root scrolled; clean detail owned by root
- Steps: Reselect active root, then reselect from detail in separate run
- Expected: Root scrolls top without duplicate history; detail pops to authorized root once
- Failure: Reload root or create history loop / bypass exit guard
- Applicability: Only actual supported consumer and condition; use device/variant requirements in freeze catalog. W is real web, A actual Compose, I installed iPhone; no engine-as-device claim.
- Files: WU-013 `apps/web/src/ui/Shell.tsx` (SchoolHeader@32; SchoolShell@55; ScopedShell@75; ScopeSheet@382); AK-064 `apps/android/app/src/main/java/de/madrasty/app/identity/SchoolWorkspace.kt` (SchoolWorkspace@329; SchoolWorkspaceContent@342; SchoolTabs@589; FamilyWorkspace@675; SchoolManagement@686; SettingsGroup@730; OpenPage@755; SchoolNavigation@187; workspaceTabOwner; WorkspacePage dispatch@466–581)
- Test destinations: web: `qa/web/ui-native-v2-shell.spec.ts`; android: `apps/android/app/src/nativeQaAndroidTest/java/de/madrasty/app/qa/NativeV2JourneyTest.kt`
- Evidence: candidate SHA + fixture ID + actual assertion result or reviewer checklist; failure trace / screenshot when failing
- Additional consumer file IDs: AK-064, WU-013
- Consumer-specific trace assertions: N14: Reselect root scrolls top, detail pops once only if exit allowed.

### UI-T04-04 — Dirty editor exit guard
Kind: P; applicable platform profiles: WI, WA, WD, A; status: SPECIFIED_NOT_RUN.
- Preconditions: Unsaved grade/profile/attendance edit per existing policy
- Steps: Attempt back, tab switch, reselection, internal close and role change where applicable; cancel then follow approved exit
- Expected: Existing dirty/offline policy invoked before commit; cancel retains value, focus and context; no silent discard
- Failure: Switch stack or remount before checking dirty state
- Applicability: Only actual supported consumer and condition; use device/variant requirements in freeze catalog. W is real web, A actual Compose, I installed iPhone; no engine-as-device claim.
- Files: WF-007 `apps/web/src/features/academics/Gradebook.tsx` (Gradebook@34; GradeSheet@107; IndividualGrade@198); AK-010 `apps/android/app/src/main/java/de/madrasty/app/academics/GradebookScreen.kt` (GradebookScreen@54; GradingInbox@92; GradeRoster@124; TeacherGradeIdentity@227; GradeIndividually@243; GradeHistory@296; GradedCount@334); WF-013 `apps/web/src/features/attendance/DailySheet.tsx` (DailyAttendance@54; Pending@134; Sheet@182); AK-019 `apps/android/app/src/main/java/de/madrasty/app/attendance/DailySheetScreen.kt` (DailySheetScreen@72; ActiveSheet@157; AttendanceStatus@397; AttendanceConfirmationDialog@410); WF-056 `apps/web/src/features/identity/ProfileEditor.tsx` (ProfileEditor@21)
- Test destinations: web: `qa/web/ui-native-v2-shell.spec.ts`; android: `apps/android/app/src/nativeQaAndroidTest/java/de/madrasty/app/qa/NativeV2JourneyTest.kt`
- Evidence: candidate SHA + fixture ID + actual assertion result or reviewer checklist; failure trace / screenshot when failing; baseline result and candidate result; isolated domain boundary evidence if mutation involved
- Additional consumer file IDs: AK-030, AK-064, WF-007, WF-013, WF-042, WF-056, WU-013
- Consumer-specific trace assertions: A12: Profile internal exit uses shared confirmation; cancel retains draft; true browser unload protection retained. | F13: Guard existing dirty/offline/pending before back/tab/sheet; cancel retains draft. | N14: Reselect root scrolls top, detail pops once only if exit allowed. | P0-01: Dirty/pending/recording/upload/tab/reselect/back/role exit uses existing guard before commit; cancel retains draft; no new persistent data.

### UI-T04-05 — Pending and recording exit preservation
Kind: P; applicable platform profiles: WI, WA, WD, A; status: SPECIFIED_NOT_RUN.
- Preconditions: Held payment response, active recording and upload in isolated separate scenarios
- Steps: Attempt back/close/role switch using supported actions
- Expected: Existing pending/recording/upload policy honored, no invented cancel or loss; actual authoritative completion only
- Failure: Dismiss and drop draft or send second payment on return
- Applicability: Only actual supported consumer and condition; use device/variant requirements in freeze catalog. W is real web, A actual Compose, I installed iPhone; no engine-as-device claim.
- Files: WF-042 `apps/web/src/features/finance/RecordPayment.tsx` (RecordPayment@17; SimpleInvoicePayment@31; PaymentForm@92); AK-049 `apps/android/app/src/main/java/de/madrasty/app/finance/RecordPayment.kt` (RecordPayment@38; SimpleInvoicePayment@60; PaymentForm@121; ReceiptInvoicePicker@193); WF-018 `apps/web/src/features/comms/Conversation.tsx` (Conversation@44; Timeline@211); AK-025 `apps/android/app/src/main/java/de/madrasty/app/comms/Conversation.kt` (Conversation@111; ChatSendAction@300; MessageTimeline@310; ChatMessageItem@442; CommunicationBubble@518; ChatReactions@531; SharedChatMediaDialog@585); WF-020 `apps/web/src/features/comms/MediaComposer.tsx` (MediaComposer@54); AK-027 `apps/android/app/src/main/java/de/madrasty/app/comms/MediaComposer.kt` (MediaComposer@91; PrivateChatMedia@277; ChatMediaPreview@304; VoicePreview@327)
- Test destinations: web: `qa/web/ui-native-v2-shell.spec.ts`; android: `apps/android/app/src/nativeQaAndroidTest/java/de/madrasty/app/qa/NativeV2JourneyTest.kt`
- Evidence: candidate SHA + fixture ID + actual assertion result or reviewer checklist; failure trace / screenshot when failing; baseline result and candidate result; isolated domain boundary evidence if mutation involved
- Additional consumer file IDs: AK-030, AK-064, WF-007, WF-013, WF-020, WF-042, WF-056, WF-061, WU-003, WU-013
- Consumer-specific trace assertions: P0-01: Dirty/pending/recording/upload/tab/reselect/back/role exit uses existing guard before commit; cancel retains draft; no new persistent data. | P0-04: Dirty/recording/upload/pending overlay cannot silently discard; expired session hides protected view immediately.

### UI-T04-06 — Deep links and back ownership
Kind: P; applicable platform profiles: WI, WA, WD, A; status: SPECIFIED_NOT_RUN.
- Preconditions: Synthetic authorized notice target, unavailable target and direct child detail link
- Steps: Open via existing notification/deep link; back; web forward/back separately
- Expected: Existing authorized destination/return behavior, valid caller or recovery; no route/URL contract change
- Failure: Redirect all back actions to arbitrary Home or bypass access guard
- Applicability: Only actual supported consumer and condition; use device/variant requirements in freeze catalog. W is real web, A actual Compose, I installed iPhone; no engine-as-device claim.
- Files: AK-064 `apps/android/app/src/main/java/de/madrasty/app/identity/SchoolWorkspace.kt` (SchoolWorkspace@329; SchoolWorkspaceContent@342; SchoolTabs@589; FamilyWorkspace@675; SchoolManagement@686; SettingsGroup@730; OpenPage@755; SchoolNavigation@187; workspaceTabOwner; WorkspacePage dispatch@466–581); WU-013 `apps/web/src/ui/Shell.tsx` (SchoolHeader@32; SchoolShell@55; ScopedShell@75; ScopeSheet@382); WU-006 `apps/web/src/ui/MoreBackLink.tsx` (MoreBackLink@10; ApplicationMoreBackLink@35)
- Test destinations: web: `qa/web/ui-native-v2-shell.spec.ts`; android: `apps/android/app/src/nativeQaAndroidTest/java/de/madrasty/app/qa/NativeV2JourneyTest.kt`
- Evidence: candidate SHA + fixture ID + actual assertion result or reviewer checklist; failure trace / screenshot when failing; baseline result and candidate result; isolated domain boundary evidence if mutation involved
- Additional consumer file IDs: AK-064, AK-084, AK-088, WU-006, WU-012, WU-013
- Consumer-specific trace assertions: N02: Actual internal links preserve URL/history/prefetch contract and immediate pending feedback. | N04: Android guardian detail and other roles use explicit mode table, not persona styling; correct caller. | N06: Existing back action in compact header, no duplicate; original caller correct. | P1-09: G1 supported clean predictive cancel/commit once, old OS fallback; no migration/dependency.

### UI-T04-07 — Session and role switch isolation
Kind: P; applicable platform profiles: WI, WA, WD, A; status: SPECIFIED_NOT_RUN.
- Preconditions: Account A visible, held response and transition; switch to authorized B/role; revoke child scope separately
- Steps: Resolve old response after switch and inspect frames, UI and storage
- Expected: Old private content hidden immediately, stale response cannot paint, transient state cleared, no new persistent snapshots or private metadata
- Failure: Late account A response or animated snapshot appears in B
- Applicability: Only actual supported consumer and condition; use device/variant requirements in freeze catalog. W is real web, A actual Compose, I installed iPhone; no engine-as-device claim.
- Files: WU-013 `apps/web/src/ui/Shell.tsx` (SchoolHeader@32; SchoolShell@55; ScopedShell@75; ScopeSheet@382); AK-064 `apps/android/app/src/main/java/de/madrasty/app/identity/SchoolWorkspace.kt` (SchoolWorkspace@329; SchoolWorkspaceContent@342; SchoolTabs@589; FamilyWorkspace@675; SchoolManagement@686; SettingsGroup@730; OpenPage@755; SchoolNavigation@187; workspaceTabOwner; WorkspacePage dispatch@466–581); WU-002 `apps/web/src/ui/AccountScope.tsx` (AccountScope@20)
- Test destinations: web: `qa/web/ui-native-v2-shell.spec.ts`; android: `apps/android/app/src/nativeQaAndroidTest/java/de/madrasty/app/qa/NativeV2JourneyTest.kt`
- Evidence: candidate SHA + fixture ID + actual assertion result or reviewer checklist; failure trace / screenshot when failing; baseline result and candidate result; isolated domain boundary evidence if mutation involved
- Additional consumer file IDs: AK-064, WF-007, WF-013, WF-024, WF-026, WF-042, WF-056, WF-066, WU-002, WU-009, WU-013
- Consumer-specific trace assertions: N03: Restore valid tab anchor/filter/route; clear scoped transient metadata on account/persona switch. | P0-01: Dirty/pending/recording/upload/tab/reselect/back/role exit uses existing guard before commit; cancel retains draft; no new persistent data. | P0-02: Switch account/persona/child mid-transition and old response; no old private frame, visual state or unauthorized content; G2 fallback. | 27 Interruptible motion: Cancel/retarget from current transform; scope reset immediate, no stale data.

### UI-T04-08 — Rapid navigation interruption
Kind: R; applicable platform profiles: WI, WA, WD, A; status: SPECIFIED_NOT_RUN.
- Preconditions: Delayed next route and two allowed destinations
- Steps: Tap A then B rapidly; cancel with back where appropriate
- Expected: Feedback immediate, last valid action wins, no duplicate history/request caused by cosmetic transition
- Failure: Queue stale animation or dispatch redundant route transition
- Applicability: Only actual supported consumer and condition; use device/variant requirements in freeze catalog. W is real web, A actual Compose, I installed iPhone; no engine-as-device claim.
- Files: WU-012 `apps/web/src/ui/SchoolLink.tsx` (SchoolLink@6; PendingIndicator@15); WU-013 `apps/web/src/ui/Shell.tsx` (SchoolHeader@32; SchoolShell@55; ScopedShell@75; ScopeSheet@382); AK-064 `apps/android/app/src/main/java/de/madrasty/app/identity/SchoolWorkspace.kt` (SchoolWorkspace@329; SchoolWorkspaceContent@342; SchoolTabs@589; FamilyWorkspace@675; SchoolManagement@686; SettingsGroup@730; OpenPage@755; SchoolNavigation@187; workspaceTabOwner; WorkspacePage dispatch@466–581)
- Test destinations: web: `qa/web/ui-native-v2-shell.spec.ts`; android: `apps/android/app/src/nativeQaAndroidTest/java/de/madrasty/app/qa/NativeV2JourneyTest.kt`
- Evidence: candidate SHA + fixture ID + actual assertion result or reviewer checklist; failure trace / screenshot when failing
- Additional consumer file IDs: AK-064, AK-088, WF-018, WF-026, WU-009, WU-012, WU-013
- Consumer-specific trace assertions: N02: Actual internal links preserve URL/history/prefetch contract and immediate pending feedback. | P1-21: Local feedback target100, action initiated immediately regardless of motion duration; interruption not blocked. | P1-29: Pointer cancel, focus loss or competing interaction clears transient transform without committing data.

### UI-T04-09 — Predictive back clean and guarded
Kind: G; applicable platform profiles: A, AP; status: SPECIFIED_NOT_RUN.
- Preconditions: Supported Android system back gesture and older/unsupported configuration
- Steps: Start progress, cancel, then commit; repeat dirty and overlay contexts
- Expected: G1 proof required for feature: progress does not mutate stack, cancel restores, commit once; guarded/root fallback existing; no new nav dependency
- Failure: Pop during progress or reveal unauthorized screen; fallback misreported as feature pass
- Applicability: Native Android actual OS-supported and older fallback; G1; physical proof when emulator cannot prove system gesture.
- Files: AK-064 `apps/android/app/src/main/java/de/madrasty/app/identity/SchoolWorkspace.kt` (SchoolWorkspace@329; SchoolWorkspaceContent@342; SchoolTabs@589; FamilyWorkspace@675; SchoolManagement@686; SettingsGroup@730; OpenPage@755; SchoolNavigation@187; workspaceTabOwner; WorkspacePage dispatch@466–581); AK-070 `apps/android/app/src/main/java/de/madrasty/app/navigation/SchoolRoutes.kt` (schoolResourceFromUri@16)
- Test destinations: android: `apps/android/app/src/nativeQaAndroidTest/java/de/madrasty/app/qa/NativeV2JourneyTest.kt`
- Evidence: candidate SHA + fixture ID + actual assertion result or reviewer checklist; failure trace / screenshot when failing
- Additional consumer file IDs: AK-064, AK-088, AK-089, WU-008, WU-013
- Consumer-specific trace assertions: P1-09: G1 supported clean predictive cancel/commit once, old OS fallback; no migration/dependency. | P1-47: G1–G6 separately verified or specified fallback; physical acceptance not inferred from WebKit/emulator. | 10 Swipe back anywhere: Reject swipe back anywhere; actual system back or existing normal fallback.

### UI-T04-10 — Language change and scoped restoration
Kind: P; applicable platform profiles: WI, WA, WD, A; status: SPECIFIED_NOT_RUN.
- Preconditions: Existing unsaved draft and two locales
- Steps: Change presentation language through existing safe action; navigate back
- Expected: Existing language/draft contract and selected scope preserved, no cross-scope restore
- Failure: Reset editor draft or mix two account histories
- Applicability: Only actual supported consumer and condition; use device/variant requirements in freeze catalog. W is real web, A actual Compose, I installed iPhone; no engine-as-device claim.
- Files: WU-008 `apps/web/src/ui/PresentationLanguage.tsx` (PresentationDocument@18; LanguageSettings@25); AK-083 `apps/android/app/src/main/java/de/madrasty/app/ui/InterfaceLanguage.kt` (InterfaceLanguageProvider@54; InterfaceSettingsAction@77; InterfaceLanguageWorkspace@116); WU-013 `apps/web/src/ui/Shell.tsx` (SchoolHeader@32; SchoolShell@55; ScopedShell@75; ScopeSheet@382); AK-064 `apps/android/app/src/main/java/de/madrasty/app/identity/SchoolWorkspace.kt` (SchoolWorkspace@329; SchoolWorkspaceContent@342; SchoolTabs@589; FamilyWorkspace@675; SchoolManagement@686; SettingsGroup@730; OpenPage@755; SchoolNavigation@187; workspaceTabOwner; WorkspacePage dispatch@466–581)
- Test destinations: web: `qa/web/ui-native-v2-shell.spec.ts`; android: `apps/android/app/src/nativeQaAndroidTest/java/de/madrasty/app/qa/NativeV2JourneyTest.kt`
- Evidence: candidate SHA + fixture ID + actual assertion result or reviewer checklist; failure trace / screenshot when failing; baseline result and candidate result; isolated domain boundary evidence if mutation involved
- Additional consumer file IDs: none
- Consumer-specific trace assertions: see scenario steps

### UI-T03-09 — Finance secondary navigation in task mode
Kind: R; applicable platform profiles: WI, WA, WD, A; status: SPECIFIED_NOT_RUN.
- Preconditions: Authorized finance browse with existing tabs and selected invoice/period; clean and dirty payment fixture.
- Steps: Open existing finance section and invoice; enter RecordPayment through existing action; attempt navigation/back; cancel then complete allowed exit.
- Expected: Existing finance tabs/routes/active selection remain in browse; main and secondary navigation hidden in active payment/task per matrix; one existing back/cancel, guard before exit; previous valid finance context restored. No duplicate nav or changed payload.
- Failure: Nested finance nav stays interactive inside payment or back loses invoice/filter.
- Applicability: Only actual supported consumer and condition; use device/variant requirements in freeze catalog. W is real web, A actual Compose, I installed iPhone; no engine-as-device claim.
- Files: WF-034 `apps/web/src/features/finance/FinanceNavigation.tsx` (FinanceNavigation@7; ParentFinanceTabs@20); AK-042 `apps/android/app/src/main/java/de/madrasty/app/finance/FinancePresentation.kt` (FinanceBalanceCard@56; FinanceRecordRow@66; FinanceRecordAmount@86; FinancePayerSummary@94; ParentFinanceTabs@124; ParentInvoiceRow@132; FinanceMonthPicker@154; FinanceScopePicker@193); AK-045 `apps/android/app/src/main/java/de/madrasty/app/finance/InvoiceUi.kt` (FinancePage@46; FinanceDocumentGroup@66; FeeLineFields@117; FeeLineSummary@134; PupilFinancePicker@142); WR-042 `apps/web/src/app/[locale]/school/more/oversight/page.tsx` (OversightPage -> AdminClassMonitor); WU-013 `apps/web/src/ui/Shell.tsx` (SchoolHeader@32; SchoolShell@55; ScopedShell@75; ScopeSheet@382); AK-064 `apps/android/app/src/main/java/de/madrasty/app/identity/SchoolWorkspace.kt` (SchoolWorkspace@329; SchoolWorkspaceContent@342; SchoolTabs@589; FamilyWorkspace@675; SchoolManagement@686; SettingsGroup@730; OpenPage@755; SchoolNavigation@187; workspaceTabOwner; WorkspacePage dispatch@466–581)
- Test destinations: web: `qa/web/ui-native-v2-shell.spec.ts`; android: `apps/android/app/src/nativeQaAndroidTest/java/de/madrasty/app/qa/NativeV2JourneyTest.kt`
- Evidence: candidate SHA + fixture ID + actual assertion result; Browse/task screenshots, navigation history and retained draft observations.
- Additional consumer file IDs: AK-042, AK-045, AK-064, AK-088, WF-030, WF-032, WF-033, WF-034, WF-036, WU-013
- Consumer-specific trace assertions: F02: Finance month choices keep actual month/period params; selected context preserved. | N07: Finance secondary tabs browse only; hidden payment/editor; return correct invoice/period. | P1-06: Each reachable mode uses matrix nav visibility, correct caller and no role exception invented.

### UI-T03-10 — Account and public/security screen modes
Kind: R; applicable platform profiles: WI, WA, WD, A; status: SPECIFIED_NOT_RUN.
- Preconditions: Signed-out sign-in, invitation, recovery; signed-in profile/preferences/security from existing caller; both locales.
- Steps: Open each actual screen from current authorized entry; inspect shell, navigate back, check required legal/security labels.
- Expected: Account standalone, public/security/task modes have no main tabs; existing actions and password-only admin workflow retained; exactly one meaningful heading/back where applicable; no private data shown signed out; keyboard-safe shared frame.
- Failure: Shared shell accidentally exposes school tabs or changes recovery/security actions.
- Applicability: Only actual supported consumer and condition; use device/variant requirements in freeze catalog. W is real web, A actual Compose, I installed iPhone; no engine-as-device claim.
- Files: WR-004 `apps/web/src/app/[locale]/account/security/page.tsx` (SecurityPage -> AccountSecurity); WF-057 `apps/web/src/features/identity/SecurityForms.tsx` (RecoveryLink@42; EmailAction@46; AccountSecurity@118); WF-056 `apps/web/src/features/identity/ProfileEditor.tsx` (ProfileEditor@21); AK-065 `apps/android/app/src/main/java/de/madrasty/app/identity/SecurityScreen.kt` (RecoveryLink@40; SecurityScreen@50); AK-062 `apps/android/app/src/main/java/de/madrasty/app/identity/ProfileScreen.kt` (ProfileGreeting@55; ProfileScreen@85; ProfileValue@213; ProfileDate@224; ProfileEditLayout@241; PersonalProfileForm@255; ChildProfileForm@275); WU-013 `apps/web/src/ui/Shell.tsx` (SchoolHeader@32; SchoolShell@55; ScopedShell@75; ScopeSheet@382); AK-064 `apps/android/app/src/main/java/de/madrasty/app/identity/SchoolWorkspace.kt` (SchoolWorkspace@329; SchoolWorkspaceContent@342; SchoolTabs@589; FamilyWorkspace@675; SchoolManagement@686; SettingsGroup@730; OpenPage@755; SchoolNavigation@187; workspaceTabOwner; WorkspacePage dispatch@466–581)
- Test destinations: web: `qa/web/ui-native-v2-shell.spec.ts`; android: `apps/android/app/src/nativeQaAndroidTest/java/de/madrasty/app/qa/NativeV2JourneyTest.kt`
- Evidence: candidate SHA + fixture ID + actual assertion result; Route-by-mode captures and authorized caller/back trace.
- Additional consumer file IDs: AK-064, AK-065, AK-088, WF-057, WR-004, WU-013
- Consumer-specific trace assertions: N09: Public/security/profile/preferences use shared standalone frame; no school tabs on signed-out or task screen. | P1-06: Each reachable mode uses matrix nav visibility, correct caller and no role exception invented.


## B03 — Buttons, cards and lists
Shared primitives and representative integration; actual geometry and state families. G5 before measured list optimization.

### UI-T01-05 — Standard surface and group grammar
Kind: R; applicable platform profiles: WI, WA, WD, A; status: SPECIFIED_NOT_RUN.
- Preconditions: Populated identity list, financial summary and independent publications
- Steps: Measure rendered group and cards, inspect heading and separators
- Expected: Standard card radius 20/16, padding 16, card gap 12, section gap 24; related rows grouped; independent publication cards retained
- Failure: Create separate outlined card per family row or flatten separate posts into one ambiguous record
- Applicability: Only actual supported consumer and condition; use device/variant requirements in freeze catalog. W is real web, A actual Compose, I installed iPhone; no engine-as-device claim.
- Files: WF-066 `apps/web/src/features/school/Families.tsx` (Families@88; RecordPicker@138; RecordEditor@163; ProfileForm@201; Relationships@262; Children@327; ChildDetail@349); AK-073 `apps/android/app/src/main/java/de/madrasty/app/school/FamiliesScreen.kt` (FamiliesScreen@59; RecordPicker@102; FamilyRecord@154; ProfileForm@194; RelationshipEditor@235; ChildrenScreen@321; GuardianChildDirectory@399; ChildActionGroup@406); WF-035 `apps/web/src/features/finance/FinanceOverview.tsx` (FinanceOverview@10); AK-042 `apps/android/app/src/main/java/de/madrasty/app/finance/FinancePresentation.kt` (FinanceBalanceCard@56; FinanceRecordRow@66; FinanceRecordAmount@86; FinancePayerSummary@94; ParentFinanceTabs@124; ParentInvoiceRow@132; FinanceMonthPicker@154; FinanceScopePicker@193); WF-023 `apps/web/src/features/comms/SchoolPublishing.tsx` (SchoolPublishing@77; CalendarPublishing@83; PublishingWithOptions@103; PublishingPanel@108; MonthPicker@203; ContentCard@238; EventDate@249; PublishingEditor@256)
- Test destinations: web: `qa/web/ui-native-v2-contract.spec.ts`; android: `apps/android/app/src/androidTest/java/de/madrasty/app/school/NativeV2ContractTest.kt`
- Evidence: candidate SHA + fixture ID + actual assertion result or reviewer checklist; failure trace / screenshot when failing; rendered geometry/semantics and annotated capture for visual assertions
- Additional consumer file IDs: AK-077, AK-084, CS-003, CS-006, WF-023, WF-073
- Consumer-specific trace assertions: R05: Compact inset16, standard card16, hero20; no duplicate nested padding. | P1-14: Related data grouped, independent posts remain content cards, no extra nested border.

### UI-T01-06 — Row hierarchy and conditional chevron
Kind: R; applicable platform profiles: WI, WA, WD, A; status: SPECIFIED_NOT_RUN.
- Preconditions: Navigable row and read-only fact in same fixture
- Steps: Inspect leading/trailing order, activate actual row and inspect noninteractive fact
- Expected: Chevron 16 only on navigable row; value/fact not presented as link; inset separator under text; trailing critical value readable
- Failure: Add chevron to noninteractive fact or hide value behind ellipsis
- Applicability: Only actual supported consumer and condition; use device/variant requirements in freeze catalog. W is real web, A actual Compose, I installed iPhone; no engine-as-device claim.
- Files: WU-007 `apps/web/src/ui/MoreGroup.tsx` (MoreGroup@3); AK-084 `apps/android/app/src/main/java/de/madrasty/app/ui/NativePolish.kt` (PolishDetailHeader@42; PolishGroup@56; PolishEditor@68; PolishRow@75; PolishScopeSelector@99; PolishScopeSheet@110); WU-010 `apps/web/src/ui/RecordValues.tsx` (ConfirmedAt@17; CopyValue@22); AK-086 `apps/android/app/src/main/java/de/madrasty/app/ui/RecordValues.kt` (ConfirmedAt@56; CopyValue@65)
- Test destinations: web: `qa/web/ui-native-v2-contract.spec.ts`; android: `apps/android/app/src/androidTest/java/de/madrasty/app/school/NativeV2ContractTest.kt`
- Evidence: candidate SHA + fixture ID + actual assertion result or reviewer checklist; failure trace / screenshot when failing; rendered geometry/semantics and annotated capture for visual assertions
- Additional consumer file IDs: AK-084, WU-005, WU-007
- Consumer-specific trace assertions: P1-13: Chevron16 only for real navigating row, not static facts.

### UI-T01-07 — Stable avatar and fallback
Kind: R; applicable platform profiles: WI, WA, WD, A; status: SPECIFIED_NOT_RUN.
- Preconditions: Synthetic names in both locales; successful, delayed, broken and missing authorized photo
- Steps: Switch between identities while old image delayed, then fail or complete image
- Expected: 40 standard/48 inbox/80 profile box stays stable; current initial or neutral icon; no stale previous image
- Failure: Leave previous image during identity switch or resize avatar on error
- Applicability: Only actual supported consumer and condition; use device/variant requirements in freeze catalog. W is real web, A actual Compose, I installed iPhone; no engine-as-device claim.
- Files: WF-051 `apps/web/src/features/identity/ContactDirectory.tsx` (ContactDirectory@45; DirectoryCard@213); AK-056 `apps/android/app/src/main/java/de/madrasty/app/identity/DirectoryScreen.kt` (DirectoryScreen@74; DirectoryResults@111; ContactAvatar@249; DirectoryDetail@263); WF-026 `apps/web/src/features/comms/ThreadInbox.tsx` (ThreadInbox@32; ThreadRow@116; ContactProfile@141); AK-035 `apps/android/app/src/main/java/de/madrasty/app/comms/ThreadInbox.kt` (ThreadInbox@99; ThreadRows@168; ThreadBack@208; ThreadScreen@214; ContactProfileDialog@242; ThreadAvatar@284); WF-056 `apps/web/src/features/identity/ProfileEditor.tsx` (ProfileEditor@21); AK-062 `apps/android/app/src/main/java/de/madrasty/app/identity/ProfileScreen.kt` (ProfileGreeting@55; ProfileScreen@85; ProfileValue@213; ProfileDate@224; ProfileEditLayout@241; PersonalProfileForm@255; ChildProfileForm@275)
- Test destinations: web: `qa/web/ui-native-v2-contract.spec.ts`; android: `apps/android/app/src/androidTest/java/de/madrasty/app/school/NativeV2ContractTest.kt`
- Evidence: candidate SHA + fixture ID + actual assertion result or reviewer checklist; failure trace / screenshot when failing; rendered geometry/semantics and annotated capture for visual assertions
- Additional consumer file IDs: AK-035, AK-062, AK-073, WF-026, WF-066
- Consumer-specific trace assertions: P2-01: 40/48/80 fixed avatar box, current initial/neutral fallback, no old image from held response.

### UI-T01-08 — Count badge and exact accessibility
Kind: R; applicable platform profiles: WI, WA, WD, A; status: SPECIFIED_NOT_RUN.
- Preconditions: Counts 0,1,99,100 from synthetic unread fixture
- Steps: Update counts and inspect visible and semantic text
- Expected: No meaningless empty badge; 99+ allowed at >99 when constrained; accessible actual 100; no overlap
- Failure: Expose only 99+ to screen reader or cover tab label
- Applicability: Only actual supported consumer and condition; use device/variant requirements in freeze catalog. W is real web, A actual Compose, I installed iPhone; no engine-as-device claim.
- Files: WU-013 `apps/web/src/ui/Shell.tsx` (SchoolHeader@32; SchoolShell@55; ScopedShell@75; ScopeSheet@382); AK-088 `apps/android/app/src/main/java/de/madrasty/app/ui/SchoolShell.kt` (SchoolShell@78; SchoolIcon@172; SchoolNavigationBar@177); WF-026 `apps/web/src/features/comms/ThreadInbox.tsx` (ThreadInbox@32; ThreadRow@116; ContactProfile@141); AK-035 `apps/android/app/src/main/java/de/madrasty/app/comms/ThreadInbox.kt` (ThreadInbox@99; ThreadRows@168; ThreadBack@208; ThreadScreen@214; ContactProfileDialog@242; ThreadAvatar@284)
- Test destinations: web: `qa/web/ui-native-v2-contract.spec.ts`; android: `apps/android/app/src/androidTest/java/de/madrasty/app/school/NativeV2ContractTest.kt`
- Evidence: candidate SHA + fixture ID + actual assertion result or reviewer checklist; failure trace / screenshot when failing; rendered geometry/semantics and annotated capture for visual assertions
- Additional consumer file IDs: AK-035, AK-088, WF-026, WU-013
- Consumer-specific trace assertions: R14: Max2 header actions; scope row, long labels and exact badge count no overlap. | P2-02: 99+ constrained, accessible exact100, no meaningless zero badge or overlap.

### UI-T02-01 — Month arrows and close hit targets
Kind: R; applicable platform profiles: WI, WA, WD, A; status: SPECIFIED_NOT_RUN.
- Preconditions: School-year calendar opened with previous/next and existing close action
- Steps: Measure effective touch bounds and tap edges of each arrow/close
- Expected: 44x44 CSS px iOS/48x48dp Android; related gap 8; correct neighbor never fires
- Failure: Restore 36x35 arrow or overlapping expanded hit area
- Applicability: Only actual supported consumer and condition; use device/variant requirements in freeze catalog. W is real web, A actual Compose, I installed iPhone; no engine-as-device claim.
- Files: WF-061 `apps/web/src/features/school/Calendar.tsx` (SchoolCalendar@171; Modal@149; WeekSelector@159; Notice@143); CS-009 `apps/web/src/features/school/Calendar.module.css` (.root palette; .monthActions; .smallButton/.arrowButton; .removeButton; .iconButton; .weekSelector; .confirm; .modal); AK-071 `apps/android/app/src/main/java/de/madrasty/app/school/CalendarScreen.kt` (CalendarScreen@84; SettingsForm@144; YearForm@170; DayForm@206; Field@270; Submit@276)
- Test destinations: web: `qa/web/ui-native-v2-contract.spec.ts`; android: `apps/android/app/src/androidTest/java/de/madrasty/app/school/NativeV2ContractTest.kt`
- Evidence: candidate SHA + fixture ID + actual assertion result or reviewer checklist; failure trace / screenshot when failing; rendered geometry/semantics and annotated capture for visual assertions
- Additional consumer file IDs: CS-009, WF-061
- Consumer-specific trace assertions: T01: Measure previous/next hit boxes and edge taps, 44/48; no neighbor activation. | T02: Measure 8 related gap between month actions; wrap rather than overlap. | T04: Close effective 44/48, localized name; closes only active modal.

### UI-T02-02 — Staff form secondary action
Kind: R; applicable platform profiles: WI, WA, WD, A; status: SPECIFIED_NOT_RUN.
- Preconditions: Open staff creation form with valid authorized fixture
- Steps: Measure cancel and primary actual bounds, tap cancel
- Expected: Secondary min 48 high; independent action gap >=12; existing cancel route and data safety
- Failure: Restore 38px cancel or move into adjacent submit hit region
- Applicability: Only actual supported consumer and condition; use device/variant requirements in freeze catalog. W is real web, A actual Compose, I installed iPhone; no engine-as-device claim.
- Files: WF-063 `apps/web/src/features/school/DirectStaffForm.tsx` (DirectStaffForm@44); CS-010 `apps/web/src/features/school/StaffWorkspace.module.css` (.smallButton; .primary/.secondary; .toolbar; .card; .input/.select); AK-078 `apps/android/app/src/main/java/de/madrasty/app/school/StaffAssignmentsScreen.kt` (StaffAssignmentsScreen@56; StaffLifecycleActions@176; DirectStaffAccountForm@245; StaffProfileForm@331; ClassAssignments@374; AssignmentRow@434; DatedAssignmentForm@475; TeachingSummary@514; AssignmentDetails@532)
- Test destinations: web: `qa/web/ui-native-v2-contract.spec.ts`; android: `apps/android/app/src/androidTest/java/de/madrasty/app/school/NativeV2ContractTest.kt`
- Evidence: candidate SHA + fixture ID + actual assertion result or reviewer checklist; failure trace / screenshot when failing; rendered geometry/semantics and annotated capture for visual assertions
- Additional consumer file IDs: CS-010, WF-063, WF-076
- Consumer-specific trace assertions: T06: Staff smallButton cancel/secondary actual height >=48, existing handler. | T07: DirectStaffForm cancel >=48 and independent gap12, preserve current draft policy.

### UI-T02-03 — Class settings disclosure
Kind: R; applicable platform profiles: WI, WA, WD, A; status: SPECIFIED_NOT_RUN.
- Preconditions: Class settings collapsed
- Steps: Tap label, center and accessible action in separate resets
- Expected: Whole disclosure row operable; 52/56 min for one-line row, expands once
- Failure: Only tiny 26px icon responds or double toggles
- Applicability: Only actual supported consumer and condition; use device/variant requirements in freeze catalog. W is real web, A actual Compose, I installed iPhone; no engine-as-device claim.
- Files: WF-064 `apps/web/src/features/school/Enrollments.tsx` (ClassWorkspace@73; ClassForm@158; Roster@180; Rollover@291; Feedback@360); CS-003 `apps/web/src/app/school.css` (shared variables; .plain-button/.primary-button/.hero-action; .auth-card/.auth-form; .group-row; .school-content; .class-settings-toggle; .comms-*; .family-*); AK-072 `apps/android/app/src/main/java/de/madrasty/app/school/EnrollmentScreen.kt` (EnrollmentScreen@42; ClassForm@121; ClassRoster@141; TransferForm@234; RolloverEditor@256)
- Test destinations: web: `qa/web/ui-native-v2-contract.spec.ts`; android: `apps/android/app/src/androidTest/java/de/madrasty/app/school/NativeV2ContractTest.kt`
- Evidence: candidate SHA + fixture ID + actual assertion result or reviewer checklist; failure trace / screenshot when failing; rendered geometry/semantics and annotated capture for visual assertions
- Additional consumer file IDs: AK-084, CS-003, WF-008, WF-037, WF-064, WU-007
- Consumer-specific trace assertions: T08: Class settings title and row both toggle once; row min52/56. | F15: Actual homework/More/invoice disclosure row operable, expanded semantic state, retarget.

### UI-T02-04 — Family and profile action geometry
Kind: R; applicable platform profiles: WI, WA, WD, A; status: SPECIFIED_NOT_RUN.
- Preconditions: Family record with multiple permitted actions; profile with long name; narrow screen
- Steps: Measure effective bounds then click each action separately
- Expected: Independent gaps >=12, related >=8; full hit target; stack where needed; correct handler only
- Failure: Restore 6px independent spacing or shrink profile action below min
- Applicability: Only actual supported consumer and condition; use device/variant requirements in freeze catalog. W is real web, A actual Compose, I installed iPhone; no engine-as-device claim.
- Files: WF-066 `apps/web/src/features/school/Families.tsx` (Families@88; RecordPicker@138; RecordEditor@163; ProfileForm@201; Relationships@262; Children@327; ChildDetail@349); CS-003 `apps/web/src/app/school.css` (shared variables; .plain-button/.primary-button/.hero-action; .auth-card/.auth-form; .group-row; .school-content; .class-settings-toggle; .comms-*; .family-*); CS-001 `apps/web/src/app/mobile-account-polish.css` (.profile-data-row; .profile-security-links; profile header actions around line75); AK-073 `apps/android/app/src/main/java/de/madrasty/app/school/FamiliesScreen.kt` (FamiliesScreen@59; RecordPicker@102; FamilyRecord@154; ProfileForm@194; RelationshipEditor@235; ChildrenScreen@321; GuardianChildDirectory@399; ChildActionGroup@406); AK-062 `apps/android/app/src/main/java/de/madrasty/app/identity/ProfileScreen.kt` (ProfileGreeting@55; ProfileScreen@85; ProfileValue@213; ProfileDate@224; ProfileEditLayout@241; PersonalProfileForm@255; ChildProfileForm@275)
- Test destinations: web: `qa/web/ui-native-v2-contract.spec.ts`; android: `apps/android/app/src/androidTest/java/de/madrasty/app/school/NativeV2ContractTest.kt`
- Evidence: candidate SHA + fixture ID + actual assertion result or reviewer checklist; failure trace / screenshot when failing; rendered geometry/semantics and annotated capture for visual assertions
- Additional consumer file IDs: AK-084, CS-001, CS-003, CS-004, CS-005, CS-009, CS-010, WF-007, WF-013, WF-056, WF-066, WF-067
- Consumer-specific trace assertions: T12: Family/child independent action gap12, related8; stack if too narrow. | T13: Profile header action hit target remains44/48 at narrow/large text and accessible. | A11: Measure chat/attendance/gradebook action groups; independent12, related8, only documented dense exception. | R04: Independent action group wraps/stacks, full button label and hit target at320. | P1-05: Related8, independent12, documented connected/dense exceptions without overlap.

### UI-T02-08 — Button hierarchy and states
Kind: R; applicable platform profiles: WI, WA, WD, A; status: SPECIFIED_NOT_RUN.
- Preconditions: Real action group including primary, secondary and permitted destructive action
- Steps: Inspect dimensions and press disabled then enabled controls
- Expected: Primary min50/48, secondary min48, only one visual primary per group; destructive semantic style and existing confirmation; disabled no action
- Failure: Two equal primary actions or disabled invokes callback
- Applicability: Only actual supported consumer and condition; use device/variant requirements in freeze catalog. W is real web, A actual Compose, I installed iPhone; no engine-as-device claim.
- Files: CS-003 `apps/web/src/app/school.css` (shared variables; .plain-button/.primary-button/.hero-action; .auth-card/.auth-form; .group-row; .school-content; .class-settings-toggle; .comms-*; .family-*); AK-084 `apps/android/app/src/main/java/de/madrasty/app/ui/NativePolish.kt` (PolishDetailHeader@42; PolishGroup@56; PolishEditor@68; PolishRow@75; PolishScopeSelector@99; PolishScopeSheet@110); WF-042 `apps/web/src/features/finance/RecordPayment.tsx` (RecordPayment@17; SimpleInvoicePayment@31; PaymentForm@92); AK-049 `apps/android/app/src/main/java/de/madrasty/app/finance/RecordPayment.kt` (RecordPayment@38; SimpleInvoicePayment@60; PaymentForm@121; ReceiptInvoicePicker@193)
- Test destinations: web: `qa/web/ui-native-v2-contract.spec.ts`; android: `apps/android/app/src/androidTest/java/de/madrasty/app/school/NativeV2ContractTest.kt`
- Evidence: candidate SHA + fixture ID + actual assertion result or reviewer checklist; failure trace / screenshot when failing; rendered geometry/semantics and annotated capture for visual assertions
- Additional consumer file IDs: AK-084, WF-007, WF-023, WF-035, WF-042, WF-063, WU-011
- Consumer-specific trace assertions: F11: One primary, existing Save/Cancel/Confirm/Delete/Publish, stable busy state and guard. | 25 Von Restorff effect: One primary per action group; primary KPI prominent with actual value and unit.

### UI-T02-09 — Sibling row and trailing action isolation
Kind: R; applicable platform profiles: WI, WA, WD, A; status: SPECIFIED_NOT_RUN.
- Preconditions: Row with existing details and separate action
- Steps: Tap row and trailing action independently near boundary
- Expected: No nested interactive element or ambiguous expanded touch region; exact intended handler once
- Failure: Trigger row navigation when tapping action or hit rectangles overlap
- Applicability: Only actual supported consumer and condition; use device/variant requirements in freeze catalog. W is real web, A actual Compose, I installed iPhone; no engine-as-device claim.
- Files: WF-066 `apps/web/src/features/school/Families.tsx` (Families@88; RecordPicker@138; RecordEditor@163; ProfileForm@201; Relationships@262; Children@327; ChildDetail@349); AK-073 `apps/android/app/src/main/java/de/madrasty/app/school/FamiliesScreen.kt` (FamiliesScreen@59; RecordPicker@102; FamilyRecord@154; ProfileForm@194; RelationshipEditor@235; ChildrenScreen@321; GuardianChildDirectory@399; ChildActionGroup@406); WF-026 `apps/web/src/features/comms/ThreadInbox.tsx` (ThreadInbox@32; ThreadRow@116; ContactProfile@141); AK-035 `apps/android/app/src/main/java/de/madrasty/app/comms/ThreadInbox.kt` (ThreadInbox@99; ThreadRows@168; ThreadBack@208; ThreadScreen@214; ContactProfileDialog@242; ThreadAvatar@284)
- Test destinations: web: `qa/web/ui-native-v2-contract.spec.ts`; android: `apps/android/app/src/androidTest/java/de/madrasty/app/school/NativeV2ContractTest.kt`
- Evidence: candidate SHA + fixture ID + actual assertion result or reviewer checklist; failure trace / screenshot when failing; rendered geometry/semantics and annotated capture for visual assertions
- Additional consumer file IDs: AK-035, AK-073, WF-026, WF-066
- Consumer-specific trace assertions: P1-15: Adjacent row and trailing button separate semantics/hits; edge tap invokes correct handler once.

### UI-T01-11 — Shared control state family matrix
Kind: R; applicable platform profiles: WI, WA, WD, A; status: SPECIFIED_NOT_RUN.
- Preconditions: Actual controls in D20 families: buttons, rows, pickers, segments, check/radio/switch, text fields
- Steps: Exercise applicable default, hover pointer-only, pressed, focused, selected, disabled, busy and invalid states through real interaction
- Expected: Rendered states follow D20 paired tokens and semantics; inactive no callback, focus distinct from selected, read-only legible; no invented state
- Failure: Disable focus style on selected control or simulate busy without actual lifecycle
- Applicability: Only actual supported consumer and condition; use device/variant requirements in freeze catalog. W is real web, A actual Compose, I installed iPhone; no engine-as-device claim.
- Files: AK-084 `apps/android/app/src/main/java/de/madrasty/app/ui/NativePolish.kt` (PolishDetailHeader@42; PolishGroup@56; PolishEditor@68; PolishRow@75; PolishScopeSelector@99; PolishScopeSheet@110); CS-003 `apps/web/src/app/school.css` (shared variables; .plain-button/.primary-button/.hero-action; .auth-card/.auth-form; .group-row; .school-content; .class-settings-toggle; .comms-*; .family-*); CS-005 `apps/web/src/app/teacher-polish.css` (.teacher-attendance-controls; .teacher-attendance-links; .attendance-approval-actions); CS-006 `apps/web/src/features/finance/FinanceWorkspace.module.css` (.balance; .metrics; .entries; .panel; .switchRow; .feeTabs; .financeNav; [data-finance-audience=guardian])
- Test destinations: web: `qa/web/ui-native-v2-contract.spec.ts`; android: `apps/android/app/src/androidTest/java/de/madrasty/app/school/NativeV2ContractTest.kt`
- Evidence: candidate SHA + fixture ID + actual assertion result or reviewer checklist; failure trace / screenshot when failing; rendered geometry/semantics and annotated capture for visual assertions
- Additional consumer file IDs: AK-089, CS-002, CS-003, CS-006, CS-009
- Consumer-specific trace assertions: P1-01: Actual semantic pairs across light/dark/state families including chat and pressed/disabled; theme no reset.

### UI-T02-11 — Calendar remove and action label consumer
Kind: R; applicable platform profiles: WI, WA, WD, A; status: SPECIFIED_NOT_RUN.
- Preconditions: Authorized calendar settings, removable synthetic exception; German and Arabic; narrow and scaled text.
- Steps: Measure actual remove action and related neighbors; cancel confirmation, then confirm in separate fixture; inspect action text and accessible name.
- Expected: 44/48 minimum hit target; semantic destructive styling and existing confirmation; related gap8, independent12; D01 button text 17/23 web, 14/20 Android where button label; no clipping or adjacent action. Cancel no mutation; confirm one existing removal.
- Failure: Only month arrows fixed while remove remains undersized, or destructive operation occurs on cancel.
- Applicability: Only actual supported consumer and condition; use device/variant requirements in freeze catalog. W is real web, A actual Compose, I installed iPhone; no engine-as-device claim.
- Files: CS-009 `apps/web/src/features/school/Calendar.module.css` (.root palette; .monthActions; .smallButton/.arrowButton; .removeButton; .iconButton; .weekSelector; .confirm; .modal); WF-061 `apps/web/src/features/school/Calendar.tsx` (SchoolCalendar@171; Modal@149; WeekSelector@159; Notice@143); AK-071 `apps/android/app/src/main/java/de/madrasty/app/school/CalendarScreen.kt` (CalendarScreen@84; SettingsForm@144; YearForm@170; DayForm@206; Field@270; Submit@276)
- Test destinations: web: `qa/web/ui-native-v2-contract.spec.ts`; android: `apps/android/app/src/androidTest/java/de/madrasty/app/school/NativeV2ContractTest.kt`
- Evidence: candidate SHA + fixture ID + actual assertion result; Computed geometry + semantic tree + isolated operation record.
- Additional consumer file IDs: CS-009, WF-061
- Consumer-specific trace assertions: T03: Remove exception full hit target; cancel makes no write; confirm invokes existing operation once. | A10: Actual calendar action label uses button token and wraps; no tiny local override.


## B04 — Forms and overlays
Existing handlers, fields, focus, pending and exit policy; preserve actual domain payloads.

Required consumer rechecks: UI-T03-01, UI-T04-04, UI-T04-05, UI-T03-05, UI-T02-01, UI-T02-11. Rechecks are instances, not new case IDs.

### UI-T02-05 — Checkbox row full target
Kind: R; applicable platform profiles: WI, WA, WD, A; status: SPECIFIED_NOT_RUN.
- Preconditions: Valid review form, unchecked confirm
- Steps: Tap label away from checkbox, then tap checkbox itself
- Expected: Each action toggles exactly once; row >=48, selected semantics update; no duplicate listener
- Failure: Label does nothing or row and nested checkbox double toggle
- Applicability: Only actual supported consumer and condition; use device/variant requirements in freeze catalog. W is real web, A actual Compose, I installed iPhone; no engine-as-device claim.
- Files: WF-068 `apps/web/src/features/school/FamilyImport.tsx` (FamilyImport@79; ImportRow@277); AK-075 `apps/android/app/src/main/java/de/madrasty/app/school/FamilyWizard.kt` (FamilyWizard@40; FamilyChoice@19); AK-076 `apps/android/app/src/main/java/de/madrasty/app/school/ImportScreen.kt` (ImportScreen@67; RowDecision@249)
- Test destinations: web: `qa/web/ui-native-v2-contract.spec.ts`; android: `apps/android/app/src/androidTest/java/de/madrasty/app/school/NativeV2ContractTest.kt`
- Evidence: candidate SHA + fixture ID + actual assertion result or reviewer checklist; failure trace / screenshot when failing; rendered geometry/semantics and annotated capture for visual assertions
- Additional consumer file IDs: AK-075, AK-076, CS-003, WF-005, WF-057, WF-058, WF-068, WF-074
- Consumer-specific trace assertions: T09: Checkbox visual may remain 20; row>=48 and label tap toggles once. | A04: FamilyWizard tap text outside checkbox once; checked semantics reflect actual value. | A05: ImportScreen tap text outside checkbox once; no double toggle, disabled inert. | F05: ExamMarks/import/staff access/finance/family full check row one handler and correct checked value.

### UI-T02-06 — Switch and radio row target
Kind: R; applicable platform profiles: WI, WA, WD, A; status: SPECIFIED_NOT_RUN.
- Preconditions: Existing switch and single-choice controls with allowed operation
- Steps: Tap label and native control separately; test disabled state
- Expected: Switch row >=52/56; radio/check row >=48; one change per tap; disabled inert
- Failure: Only 20px control responds or duplicate server mutation
- Applicability: Only actual supported consumer and condition; use device/variant requirements in freeze catalog. W is real web, A actual Compose, I installed iPhone; no engine-as-device claim.
- Files: WF-028 `apps/web/src/features/finance/AutomaticBilling.tsx` (AutomaticBilling@12; BillingForm@17); WF-050 `apps/web/src/features/identity/AccountPreferences.tsx` (AccountPreferences@32); AK-041 `apps/android/app/src/main/java/de/madrasty/app/finance/FinanceExtras.kt` (FinancePdfButton@41; AutomaticIssueTimePicker@67; AutomaticBillingPanel@88; CashbookPanel@146; CashMovementCorrection@199); AK-054 `apps/android/app/src/main/java/de/madrasty/app/identity/AccountScreen.kt` (AccountScreen@82; SignOutRows@136; AppDeviceNotificationPreferences@160; PreferencesEditor@170; PreferenceMenu@219); WF-015 `apps/web/src/features/attendance/RowDetails.tsx` (RowDetails@20)
- Test destinations: web: `qa/web/ui-native-v2-contract.spec.ts`; android: `apps/android/app/src/androidTest/java/de/madrasty/app/school/NativeV2ContractTest.kt`
- Evidence: candidate SHA + fixture ID + actual assertion result or reviewer checklist; failure trace / screenshot when failing; rendered geometry/semantics and annotated capture for visual assertions
- Additional consumer file IDs: none
- Consumer-specific trace assertions: see scenario steps

### UI-T05-01 — Busy button stable geometry
Kind: R; applicable platform profiles: WI, WA, WD, A; status: SPECIFIED_NOT_RUN.
- Preconditions: Long German label and controlled held submit
- Steps: Long German and Arabic labels at normal and200%/narrow, same viewport idle and held submit; record effective hit and measured box before/during/after, accessible action name and status; attempt duplicate.
- Expected: Original visible/accessibility name retained; reserve spinner20+gap8 inline slot in both states or native equivalent; icon-only same box; no jump beyond <=1 rounding, no min target rounding; label wraps identically; progress announced once, no duplicate mutation.
- Failure: Replace label with longer string causing jump, collapse to spinner, clip text, or bypass submission guard.
- Applicability: Only actual supported consumer and condition; use device/variant requirements in freeze catalog. W is real web, A actual Compose, I installed iPhone; no engine-as-device claim.
- Files: WF-056 `apps/web/src/features/identity/ProfileEditor.tsx` (ProfileEditor@21); AK-062 `apps/android/app/src/main/java/de/madrasty/app/identity/ProfileScreen.kt` (ProfileGreeting@55; ProfileScreen@85; ProfileValue@213; ProfileDate@224; ProfileEditLayout@241; PersonalProfileForm@255; ChildProfileForm@275); WF-042 `apps/web/src/features/finance/RecordPayment.tsx` (RecordPayment@17; SimpleInvoicePayment@31; PaymentForm@92); AK-049 `apps/android/app/src/main/java/de/madrasty/app/finance/RecordPayment.kt` (RecordPayment@38; SimpleInvoicePayment@60; PaymentForm@121; ReceiptInvoicePicker@193)
- Test destinations: web: `qa/web/ui-native-v2-states.spec.ts`; android: `apps/android/app/src/nativeQaAndroidTest/java/de/madrasty/app/qa/NativeV2JourneyTest.kt`
- Evidence: candidate SHA + fixture ID + actual assertion result or reviewer checklist; failure trace / screenshot when failing
- Additional consumer file IDs: AK-049, AK-084, CS-003, WF-007, WF-013, WF-023, WF-038, WF-042, WF-063, WU-004, WU-012
- Consumer-specific trace assertions: F11: One primary, existing Save/Cancel/Confirm/Delete/Publish, stable busy state and guard. | P0-03: Hold real write response and repeat action; no premature success, one logical mutation, original payload/idempotency/retry. | P1-11: Busy geometry unchanged at same viewport, wrap long label, accessible progress once. | 22 Anticipation: Immediate press/pending feedback with real request, no synthetic success.

### UI-T05-02 — Payment confirmation authoritative
Kind: P; applicable platform profiles: WI, WA, WD, A; status: SPECIFIED_NOT_RUN.
- Preconditions: Isolated invoice with existing posting rights; controlled valid request and failure scenario
- Steps: Submit valid amount, hold response, release success; repeat failure in reset fixture
- Expected: No success before confirmed response, one logical payment, original amount serialization and idempotency/retry contract preserved; correct receipt or retained input/error
- Failure: Show receipt before result or issue duplicate transaction
- Applicability: Only actual supported consumer and condition; use device/variant requirements in freeze catalog. W is real web, A actual Compose, I installed iPhone; no engine-as-device claim.
- Files: WF-042 `apps/web/src/features/finance/RecordPayment.tsx` (RecordPayment@17; SimpleInvoicePayment@31; PaymentForm@92); AK-049 `apps/android/app/src/main/java/de/madrasty/app/finance/RecordPayment.kt` (RecordPayment@38; SimpleInvoicePayment@60; PaymentForm@121; ReceiptInvoicePicker@193)
- Test destinations: web: `qa/web/ui-native-v2-states.spec.ts`; android: `apps/android/app/src/nativeQaAndroidTest/java/de/madrasty/app/qa/NativeV2JourneyTest.kt`
- Evidence: candidate SHA + fixture ID + actual assertion result or reviewer checklist; failure trace / screenshot when failing; baseline result and candidate result; isolated domain boundary evidence if mutation involved
- Additional consumer file IDs: AK-049, AK-081, WF-007, WF-013, WF-023, WF-038, WF-042, WF-056, WU-004
- Consumer-specific trace assertions: L17: Payment/attendance/grade/publication/profile confirmed-only feedback at D11 placement. | P0-03: Hold real write response and repeat action; no premature success, one logical mutation, original payload/idempotency/retry. | 13 Exaggeration: Restrained press and confirmed success only, no artificial wait or fake transaction. | 28 Peak-end rule: Confirmed operation feedback in defined location; no false success.

### UI-T05-03 — Attendance and grade save authoritative
Kind: P; applicable platform profiles: WI, WA, WD, A; status: SPECIFIED_NOT_RUN.
- Preconditions: Edited roster and controlled save result
- Steps: Save, hold, return success or error in separate runs
- Expected: Status adjacent to actual save/summary, values preserved on failure, no invented successful publication
- Failure: Mark pending grades/hours as confirmed before response
- Applicability: Only actual supported consumer and condition; use device/variant requirements in freeze catalog. W is real web, A actual Compose, I installed iPhone; no engine-as-device claim.
- Files: WF-013 `apps/web/src/features/attendance/DailySheet.tsx` (DailyAttendance@54; Pending@134; Sheet@182); AK-019 `apps/android/app/src/main/java/de/madrasty/app/attendance/DailySheetScreen.kt` (DailySheetScreen@72; ActiveSheet@157; AttendanceStatus@397; AttendanceConfirmationDialog@410); WF-007 `apps/web/src/features/academics/Gradebook.tsx` (Gradebook@34; GradeSheet@107; IndividualGrade@198); AK-010 `apps/android/app/src/main/java/de/madrasty/app/academics/GradebookScreen.kt` (GradebookScreen@54; GradingInbox@92; GradeRoster@124; TeacherGradeIdentity@227; GradeIndividually@243; GradeHistory@296; GradedCount@334)
- Test destinations: web: `qa/web/ui-native-v2-states.spec.ts`; android: `apps/android/app/src/nativeQaAndroidTest/java/de/madrasty/app/qa/NativeV2JourneyTest.kt`
- Evidence: candidate SHA + fixture ID + actual assertion result or reviewer checklist; failure trace / screenshot when failing; baseline result and candidate result; isolated domain boundary evidence if mutation involved
- Additional consumer file IDs: AK-049, WF-007, WF-013, WF-023, WF-038, WF-042, WF-056, WU-004
- Consumer-specific trace assertions: L17: Payment/attendance/grade/publication/profile confirmed-only feedback at D11 placement. | P0-03: Hold real write response and repeat action; no premature success, one logical mutation, original payload/idempotency/retry. | 28 Peak-end rule: Confirmed operation feedback in defined location; no false success.

### UI-T05-04 — Publication result and draft
Kind: P; applicable platform profiles: WI, WA, WD, A; status: SPECIFIED_NOT_RUN.
- Preconditions: Existing draft with publish authorization
- Steps: Publish with held result; reject then retry according to existing rules
- Expected: No premature success or duplicate publication; existing draft recovery; confirmed state only after authoritative result
- Failure: Optimistically mark published despite rejection
- Applicability: Only actual supported consumer and condition; use device/variant requirements in freeze catalog. W is real web, A actual Compose, I installed iPhone; no engine-as-device claim.
- Files: WF-008 `apps/web/src/features/academics/Homework.tsx` (Homework@36; StaffHomework@57; WorkList@81; HomeworkDetails@120; HomeworkForm@153); AK-011 `apps/android/app/src/main/java/de/madrasty/app/academics/HomeworkScreen.kt` (HomeworkScreen@58; FamilyHomework@83; StaffHomework@99; HomeworkList@126; HomeworkDetails@187; FamilyHomeworkResult@218; HomeworkForm@233); WF-023 `apps/web/src/features/comms/SchoolPublishing.tsx` (SchoolPublishing@77; CalendarPublishing@83; PublishingWithOptions@103; PublishingPanel@108; MonthPicker@203; ContentCard@238; EventDate@249; PublishingEditor@256)
- Test destinations: web: `qa/web/ui-native-v2-states.spec.ts`; android: `apps/android/app/src/nativeQaAndroidTest/java/de/madrasty/app/qa/NativeV2JourneyTest.kt`
- Evidence: candidate SHA + fixture ID + actual assertion result or reviewer checklist; failure trace / screenshot when failing; baseline result and candidate result; isolated domain boundary evidence if mutation involved
- Additional consumer file IDs: AK-049, WF-007, WF-013, WF-023, WF-038, WF-042, WF-056, WU-004
- Consumer-specific trace assertions: L17: Payment/attendance/grade/publication/profile confirmed-only feedback at D11 placement. | P0-03: Hold real write response and repeat action; no premature success, one logical mutation, original payload/idempotency/retry. | 28 Peak-end rule: Confirmed operation feedback in defined location; no false success.

### UI-T06-01 — Field size and keyboard mapping
Kind: R; applicable platform profiles: WI, WA, WD, A; status: SPECIFIED_NOT_RUN.
- Preconditions: Existing email, password, phone and text fields; Arabic and German
- Steps: Focus each field, inspect input/IME options, type and reveal password
- Expected: 50px/56dp field min; proper email/tel/secure keyboard, localized reveal; value and password manager behavior preserved
- Failure: Use normal visible password field or force wrong input type
- Applicability: Only actual supported consumer and condition; use device/variant requirements in freeze catalog. W is real web, A actual Compose, I installed iPhone; no engine-as-device claim.
- Files: WF-058 `apps/web/src/features/identity/SessionControls.tsx` (SignInForm@52; SessionControls@118); AK-067 `apps/android/app/src/main/java/de/madrasty/app/identity/SignInScreen.kt` (IdentityViewModel@65; IdentityScreen@350; SignInScreen@390); WF-056 `apps/web/src/features/identity/ProfileEditor.tsx` (ProfileEditor@21); AK-062 `apps/android/app/src/main/java/de/madrasty/app/identity/ProfileScreen.kt` (ProfileGreeting@55; ProfileScreen@85; ProfileValue@213; ProfileDate@224; ProfileEditLayout@241; PersonalProfileForm@255; ChildProfileForm@275); WF-055 `apps/web/src/features/identity/PasswordField.tsx` (PasswordField@5); AK-060 `apps/android/app/src/main/java/de/madrasty/app/identity/PasswordField.kt` (PasswordField@29)
- Test destinations: web: `qa/web/ui-native-v2-states.spec.ts`; android: `apps/android/app/src/nativeQaAndroidTest/java/de/madrasty/app/qa/NativeV2JourneyTest.kt`
- Evidence: candidate SHA + fixture ID + actual assertion result or reviewer checklist; failure trace / screenshot when failing
- Additional consumer file IDs: AK-049, AK-060, WF-007, WF-042, WF-055, WF-056, WF-057, WF-058, WF-063
- Consumer-specific trace assertions: F08: Real login/profile/staff/family/finance controls appropriate IME type, retained value and validation. | P1-16: IME types and exact existing money/date/ID formatting and validation retained.

### UI-T06-02 — Money parsing and date/ID preservation
Kind: P; applicable platform profiles: WI, WA, WD, A; status: SPECIFIED_NOT_RUN.
- Preconditions: Independent fixture with valid localized amount and known date/IBAN/ID; expected payload recorded from baseline contract
- Steps: Enter same inputs and submit in isolated harness; inspect real boundary payload and displayed value
- Expected: Exactly existing minor units/date/locale serialization; IBAN/ID LTR isolation; no new trim/normalization
- Failure: Change comma/decimal parsing or shift selected date by timezone
- Applicability: Only actual supported consumer and condition; use device/variant requirements in freeze catalog. W is real web, A actual Compose, I installed iPhone; no engine-as-device claim.
- Files: WF-042 `apps/web/src/features/finance/RecordPayment.tsx` (RecordPayment@17; SimpleInvoicePayment@31; PaymentForm@92); AK-049 `apps/android/app/src/main/java/de/madrasty/app/finance/RecordPayment.kt` (RecordPayment@38; SimpleInvoicePayment@60; PaymentForm@121; ReceiptInvoicePicker@193); WF-033 `apps/web/src/features/finance/FinanceDateField.tsx` (FinanceDateField@22); AK-085 `apps/android/app/src/main/java/de/madrasty/app/ui/PolishDateField.kt` (PolishDateField@37)
- Test destinations: web: `qa/web/ui-native-v2-states.spec.ts`; android: `apps/android/app/src/nativeQaAndroidTest/java/de/madrasty/app/qa/NativeV2JourneyTest.kt`
- Evidence: candidate SHA + fixture ID + actual assertion result or reviewer checklist; failure trace / screenshot when failing; baseline result and candidate result; isolated domain boundary evidence if mutation involved
- Additional consumer file IDs: AK-042, AK-049, AK-060, AK-085, WF-007, WF-011, WF-030, WF-032, WF-033, WF-036, WF-042, WF-055, WF-056, WF-061, WF-078
- Consumer-specific trace assertions: F01: Actual date fields keep existing serialized date/model across locale, native picker when supported. | F02: Finance month choices keep actual month/period params; selected context preserved. | P1-16: IME types and exact existing money/date/ID formatting and validation retained.

### UI-T06-03 — Validation error and focus
Kind: R; applicable platform profiles: WI, WA, WD, A; status: SPECIFIED_NOT_RUN.
- Preconditions: Invalid submit with known field error and separately general server rejection
- Steps: Submit; inspect error, focused field and entered value; correct and retry
- Expected: Existing validation timing; localized field error/semantics and first known invalid focus, general error summary otherwise, input retained
- Failure: Clear value on reject or falsely attach general error to unrelated field
- Applicability: Only actual supported consumer and condition; use device/variant requirements in freeze catalog. W is real web, A actual Compose, I installed iPhone; no engine-as-device claim.
- Files: WF-063 `apps/web/src/features/school/DirectStaffForm.tsx` (DirectStaffForm@44); AK-078 `apps/android/app/src/main/java/de/madrasty/app/school/StaffAssignmentsScreen.kt` (StaffAssignmentsScreen@56; StaffLifecycleActions@176; DirectStaffAccountForm@245; StaffProfileForm@331; ClassAssignments@374; AssignmentRow@434; DatedAssignmentForm@475; TeachingSummary@514; AssignmentDetails@532); WF-056 `apps/web/src/features/identity/ProfileEditor.tsx` (ProfileEditor@21); AK-062 `apps/android/app/src/main/java/de/madrasty/app/identity/ProfileScreen.kt` (ProfileGreeting@55; ProfileScreen@85; ProfileValue@213; ProfileDate@224; ProfileEditLayout@241; PersonalProfileForm@255; ChildProfileForm@275)
- Test destinations: web: `qa/web/ui-native-v2-states.spec.ts`; android: `apps/android/app/src/nativeQaAndroidTest/java/de/madrasty/app/qa/NativeV2JourneyTest.kt`
- Evidence: candidate SHA + fixture ID + actual assertion result or reviewer checklist; failure trace / screenshot when failing
- Additional consumer file IDs: AK-049, AK-084, CS-006, CS-010, WF-007, WF-042, WF-056, WF-057, WF-058, WF-063, WU-004
- Consumer-specific trace assertions: T07: DirectStaffForm cancel >=48 and independent gap12, preserve current draft policy. | F08: Real login/profile/staff/family/finance controls appropriate IME type, retained value and validation. | F12: Field errors and general errors localized; focus first known invalid, retain values. | P1-17: Existing timing, field/server error mapping, first known invalid focus and retained values.

### UI-T06-04 — Search clear and query semantics
Kind: R; applicable platform profiles: WI, WA, WD, A; status: SPECIFIED_NOT_RUN.
- Preconditions: Search results containing known names, no-match query
- Steps: Type query, clear using visible action, use keyboard search where applicable
- Expected: 48/56 min, clear target44/48, existing query/filter behavior and focus retained; no new submit requirement
- Failure: Clear icon inaccessible or changes search semantics
- Applicability: Only actual supported consumer and condition; use device/variant requirements in freeze catalog. W is real web, A actual Compose, I installed iPhone; no engine-as-device claim.
- Files: WF-051 `apps/web/src/features/identity/ContactDirectory.tsx` (ContactDirectory@45; DirectoryCard@213); AK-056 `apps/android/app/src/main/java/de/madrasty/app/identity/DirectoryScreen.kt` (DirectoryScreen@74; DirectoryResults@111; ContactAvatar@249; DirectoryDetail@263); WF-076 `apps/web/src/features/school/StaffWorkspace.tsx` (StaffWorkspace@40); WF-026 `apps/web/src/features/comms/ThreadInbox.tsx` (ThreadInbox@32; ThreadRow@116; ContactProfile@141)
- Test destinations: web: `qa/web/ui-native-v2-states.spec.ts`; android: `apps/android/app/src/nativeQaAndroidTest/java/de/madrasty/app/qa/NativeV2JourneyTest.kt`
- Evidence: candidate SHA + fixture ID + actual assertion result or reviewer checklist; failure trace / screenshot when failing
- Additional consumer file IDs: WF-026, WF-031, WF-051, WF-059, WF-066, WF-076
- Consumer-specific trace assertions: F04: Directory, inbox, staff, families, invoice, monitor search retains existing query behavior/clear/focus. | 6 Search at bottom: Default search top; no new global search; any approved bottom placement preserves IME and query.

### UI-T06-05 — Scope picker selection
Kind: R; applicable platform profiles: WI, WA, WD, A; status: SPECIFIED_NOT_RUN.
- Preconditions: Two authorized scope choices and one unauthorized fixture entity
- Steps: Open, select another, close/reopen
- Expected: Current selection clearly marked; actual selected scope changes once; no unauthorized choice; 52/56 picker row min
- Failure: Show unauthorized entity or retain wrong selected label
- Applicability: Only actual supported consumer and condition; use device/variant requirements in freeze catalog. W is real web, A actual Compose, I installed iPhone; no engine-as-device claim.
- Files: WF-002 `apps/web/src/features/academics/AssessmentScope.tsx` (AssessmentScope@15); AK-005 `apps/android/app/src/main/java/de/madrasty/app/academics/AssessmentScope.kt` (AssessmentScope@35); WF-070 `apps/web/src/features/school/GuardianChildMenu.tsx` (GuardianChildMenu@8); AK-082 `apps/android/app/src/main/java/de/madrasty/app/ui/GuardianChildPicker.kt` (GuardianChildPicker@30)
- Test destinations: web: `qa/web/ui-native-v2-states.spec.ts`; android: `apps/android/app/src/nativeQaAndroidTest/java/de/madrasty/app/qa/NativeV2JourneyTest.kt`
- Evidence: candidate SHA + fixture ID + actual assertion result or reviewer checklist; failure trace / screenshot when failing
- Additional consumer file IDs: AK-005, AK-084, WF-002, WF-072, WF-074
- Consumer-specific trace assertions: F03: Actual assessment/class/child/subject picker selected semantics and allowed choice once.

### UI-T06-06 — Existing wizard steps
Kind: P; applicable platform profiles: WI, WA, WD, A; status: SPECIFIED_NOT_RUN.
- Preconditions: Synthetic valid family and import file
- Steps: Navigate existing next/back/review steps, edit earlier value, resume
- Expected: No added/removed stage, progress matches existing steps, values persist according to baseline, actions available
- Failure: Insert mandatory review not present or lose earlier data
- Applicability: Only actual supported consumer and condition; use device/variant requirements in freeze catalog. W is real web, A actual Compose, I installed iPhone; no engine-as-device claim.
- Files: WF-072 `apps/web/src/features/school/NewFamily.tsx` (YearPicker@70; ClassPicker@76; NewFamilyForm@90; AddFamilyChildForm@190); AK-075 `apps/android/app/src/main/java/de/madrasty/app/school/FamilyWizard.kt` (FamilyWizard@40; FamilyChoice@19); WF-068 `apps/web/src/features/school/FamilyImport.tsx` (FamilyImport@79; ImportRow@277); AK-076 `apps/android/app/src/main/java/de/madrasty/app/school/ImportScreen.kt` (ImportScreen@67; RowDecision@249)
- Test destinations: web: `qa/web/ui-native-v2-states.spec.ts`; android: `apps/android/app/src/nativeQaAndroidTest/java/de/madrasty/app/qa/NativeV2JourneyTest.kt`
- Evidence: candidate SHA + fixture ID + actual assertion result or reviewer checklist; failure trace / screenshot when failing; baseline result and candidate result; isolated domain boundary evidence if mutation involved
- Additional consumer file IDs: AK-046, AK-075, AK-076, WF-038, WF-068, WF-072
- Consumer-specific trace assertions: F14: Family wizard/import/issue invoice existing stages, no added or removed step; progress correct.

### UI-T06-07 — Multiline and file chooser preservation
Kind: P; applicable platform profiles: WI, WA, WD, A; status: SPECIFIED_NOT_RUN.
- Preconditions: Existing multiline composer and valid/invalid synthetic file
- Steps: Enter newline and existing send shortcut separately; choose allowed and disallowed file
- Expected: Existing newline/send semantics, actual picker, type/size restrictions and selected filename; no fake file status
- Failure: Change Return to submit unexpectedly or accept prohibited file
- Applicability: Only actual supported consumer and condition; use device/variant requirements in freeze catalog. W is real web, A actual Compose, I installed iPhone; no engine-as-device claim.
- Files: WF-020 `apps/web/src/features/comms/MediaComposer.tsx` (MediaComposer@54); AK-027 `apps/android/app/src/main/java/de/madrasty/app/comms/MediaComposer.kt` (MediaComposer@91; PrivateChatMedia@277; ChatMediaPreview@304; VoicePreview@327); WF-014 `apps/web/src/features/attendance/FamilyExcuse.tsx` (FamilyExcuse@22); AK-020 `apps/android/app/src/main/java/de/madrasty/app/attendance/FamilyExcuseScreen.kt` (FamilyExcuseScreen@59); WF-068 `apps/web/src/features/school/FamilyImport.tsx` (FamilyImport@79; ImportRow@277)
- Test destinations: web: `qa/web/ui-native-v2-states.spec.ts`; android: `apps/android/app/src/nativeQaAndroidTest/java/de/madrasty/app/qa/NativeV2JourneyTest.kt`
- Evidence: candidate SHA + fixture ID + actual assertion result or reviewer checklist; failure trace / screenshot when failing; baseline result and candidate result; isolated domain boundary evidence if mutation involved
- Additional consumer file IDs: AK-027, AK-076, WF-004, WF-008, WF-014, WF-016, WF-018, WF-020, WF-068
- Consumer-specific trace assertions: F09: Multiline chat/excuse/homework/evaluation/broadcast retains newline/send behavior and content. | F10: Actual import/media file picker and restrictions; no invented upload status.

### UI-T06-09 — Read-only versus disabled and credential workflow
Kind: P; applicable platform profiles: WI, WA, WD, A; status: SPECIFIED_NOT_RUN.
- Preconditions: Read-only record, disabled control, allowed admin with existing bank password confirmation
- Steps: Read-only vs disabled state; isolated baseline admin email/password login, bank change with allowed admin current password proof, wrong password and denied scope; inspect relevant visible state.
- Expected: Password-only admin login, existing bank permission and current-password proof preserved; no MFA/QR/authenticator restored; read-only contrast, disabled inert; no auth/business code changes.
- Failure: Restore MFA, bypass current-password or bank permission, or make read-only unreadable.
- Applicability: Only actual supported consumer and condition; use device/variant requirements in freeze catalog. W is real web, A actual Compose, I installed iPhone; no engine-as-device claim.
- Files: WF-057 `apps/web/src/features/identity/SecurityForms.tsx` (RecoveryLink@42; EmailAction@46; AccountSecurity@118); AK-065 `apps/android/app/src/main/java/de/madrasty/app/identity/SecurityScreen.kt` (RecoveryLink@40; SecurityScreen@50); WF-029 `apps/web/src/features/finance/BankSettings.tsx` (BankSettings@34; BankEditor@47); AK-037 `apps/android/app/src/main/java/de/madrasty/app/finance/BankSettings.kt` (BankSettings@46; BankEditor@65)
- Test destinations: web: `qa/web/ui-native-v2-states.spec.ts`; android: `apps/android/app/src/nativeQaAndroidTest/java/de/madrasty/app/qa/NativeV2JourneyTest.kt`
- Evidence: candidate SHA + fixture ID + actual assertion result or reviewer checklist; failure trace / screenshot when failing; baseline result and candidate result; isolated domain boundary evidence if mutation involved
- Additional consumer file IDs: WF-042, WF-056, WF-057, WF-058, WF-063
- Consumer-specific trace assertions: F08: Real login/profile/staff/family/finance controls appropriate IME type, retained value and validation.

### UI-T07-01 — Calendar modal focus and localization
Kind: R; applicable platform profiles: WI, WA, WD, A; status: SPECIFIED_NOT_RUN.
- Preconditions: Open calendar existing modal from known opener, both locales
- Steps: Keyboard tab/shift-tab on web; native focus/semantics; Escape/back and reopen
- Expected: Top modal only interactive, localized close, focus within and restored to existing authorized opener
- Failure: Focus moves behind modal or Close remains English in Arabic/German
- Applicability: Only actual supported consumer and condition; use device/variant requirements in freeze catalog. W is real web, A actual Compose, I installed iPhone; no engine-as-device claim.
- Files: WF-061 `apps/web/src/features/school/Calendar.tsx` (SchoolCalendar@171; Modal@149; WeekSelector@159; Notice@143); AK-071 `apps/android/app/src/main/java/de/madrasty/app/school/CalendarScreen.kt` (CalendarScreen@84; SettingsForm@144; YearForm@170; DayForm@206; Field@270; Submit@276)
- Test destinations: web: `qa/web/ui-native-v2-states.spec.ts`; android: `apps/android/app/src/androidTest/java/de/madrasty/app/school/NativeV2ContractTest.kt`
- Evidence: candidate SHA + fixture ID + actual assertion result or reviewer checklist; failure trace / screenshot when failing; rendered geometry/semantics and annotated capture for visual assertions
- Additional consumer file IDs: AK-084, AX-029, AX-030, CS-003, CS-009, WF-039, WF-061, WF-070, WU-003
- Consumer-specific trace assertions: T04: Close effective 44/48, localized name; closes only active modal. | A01: Calendar modal focus contained; underlying controls cannot be activated. | A02: Escape/back closes top modal only; return focus to opener. | A03: Calendar Close localized in DE/AR accessible name and visible label where present. | N12: Calendar/settings/filter/child/scope overlays share type, focus, back, IME and stacking policy. | P1-46: Visible focus, error+focus coexist, modal restoration and logical keyboard traversal.

### UI-T07-02 — Finance filter and scope selection sheet
Kind: R; applicable platform profiles: WI, WA, WD, A; status: SPECIFIED_NOT_RUN.
- Preconditions: Existing filter and child picker with several choices
- Steps: Open, scroll content, select and close; compare underlying selection
- Expected: Web medium60%/expanded<=94% when appropriate; native detents, radius28, no lost selection, content scroll wins until top
- Failure: Force drag dismiss during normal inner scroll or change filter on cancel
- Applicability: Only actual supported consumer and condition; use device/variant requirements in freeze catalog. W is real web, A actual Compose, I installed iPhone; no engine-as-device claim.
- Files: WF-039 `apps/web/src/features/finance/ParentFinanceFilters.tsx` (ParentFinanceFilters@18); AK-038 `apps/android/app/src/main/java/de/madrasty/app/finance/FamilyFinanceNavigation.kt` (FamilyFinanceFilters@18); WF-070 `apps/web/src/features/school/GuardianChildMenu.tsx` (GuardianChildMenu@8); AK-082 `apps/android/app/src/main/java/de/madrasty/app/ui/GuardianChildPicker.kt` (GuardianChildPicker@30)
- Test destinations: web: `qa/web/ui-native-v2-states.spec.ts`; android: `apps/android/app/src/androidTest/java/de/madrasty/app/school/NativeV2ContractTest.kt`
- Evidence: candidate SHA + fixture ID + actual assertion result or reviewer checklist; failure trace / screenshot when failing; rendered geometry/semantics and annotated capture for visual assertions
- Additional consumer file IDs: AK-005, AK-084, WF-002, WF-039, WF-061, WF-070, WF-072, WF-074, WU-003
- Consumer-specific trace assertions: F03: Actual assessment/class/child/subject picker selected semantics and allowed choice once. | N12: Calendar/settings/filter/child/scope overlays share type, focus, back, IME and stacking policy. | P1-18: Inner scroll wins until top, continuous handle movement, dirty guard, keyboard fit. | 15 Origin awareness: Existing menu opens from actual anchor, fit viewport and focus; no private capture.

### UI-T07-03 — Overlay stacking and outside dismissal
Kind: R; applicable platform profiles: WI, WA, WD, A; status: SPECIFIED_NOT_RUN.
- Preconditions: Existing safe sheet and confirmation on top
- Steps: Tap outside, Escape/back once then again; inspect underlying interaction
- Expected: At most one primary modal, top confirmation closes first, underlying inert, outside only if safe
- Failure: Close both layers or activate background button
- Applicability: Only actual supported consumer and condition; use device/variant requirements in freeze catalog. W is real web, A actual Compose, I installed iPhone; no engine-as-device claim.
- Files: WU-003 `apps/web/src/ui/AppSettingsSheet.tsx` (AppSettingsSheet@7); AK-084 `apps/android/app/src/main/java/de/madrasty/app/ui/NativePolish.kt` (PolishDetailHeader@42; PolishGroup@56; PolishEditor@68; PolishRow@75; PolishScopeSelector@99; PolishScopeSheet@110); WF-056 `apps/web/src/features/identity/ProfileEditor.tsx` (ProfileEditor@21); AK-062 `apps/android/app/src/main/java/de/madrasty/app/identity/ProfileScreen.kt` (ProfileGreeting@55; ProfileScreen@85; ProfileValue@213; ProfileDate@224; ProfileEditLayout@241; PersonalProfileForm@255; ChildProfileForm@275)
- Test destinations: web: `qa/web/ui-native-v2-states.spec.ts`; android: `apps/android/app/src/androidTest/java/de/madrasty/app/school/NativeV2ContractTest.kt`
- Evidence: candidate SHA + fixture ID + actual assertion result or reviewer checklist; failure trace / screenshot when failing; rendered geometry/semantics and annotated capture for visual assertions
- Additional consumer file IDs: AK-081, AK-084, WF-039, WF-061, WF-070, WU-003, WU-004, WU-013
- Consumer-specific trace assertions: A02: Escape/back closes top modal only; return focus to opener. | N12: Calendar/settings/filter/child/scope overlays share type, focus, back, IME and stacking policy. | P1-19: One primary modal, top-only close, snackbar does not cover CTA/composer; critical persistent.

### UI-T07-04 — Dirty sheet and active operation dismissal
Kind: P; applicable platform profiles: WI, WA, WD, A; status: SPECIFIED_NOT_RUN.
- Preconditions: Existing dirty editor or active upload/recording; safe control case
- Steps: Drag handle/outside/back; cancel confirmation; repeat safe case
- Expected: Existing exit policy first; dirty/pending data preserved; clean closes normally; no fake beforeunload
- Failure: Drag discards draft or cancels pending upload silently
- Applicability: Only actual supported consumer and condition; use device/variant requirements in freeze catalog. W is real web, A actual Compose, I installed iPhone; no engine-as-device claim.
- Files: WF-056 `apps/web/src/features/identity/ProfileEditor.tsx` (ProfileEditor@21); AK-062 `apps/android/app/src/main/java/de/madrasty/app/identity/ProfileScreen.kt` (ProfileGreeting@55; ProfileScreen@85; ProfileValue@213; ProfileDate@224; ProfileEditLayout@241; PersonalProfileForm@255; ChildProfileForm@275); WF-020 `apps/web/src/features/comms/MediaComposer.tsx` (MediaComposer@54); AK-027 `apps/android/app/src/main/java/de/madrasty/app/comms/MediaComposer.kt` (MediaComposer@91; PrivateChatMedia@277; ChatMediaPreview@304; VoicePreview@327)
- Test destinations: web: `qa/web/ui-native-v2-states.spec.ts`; android: `apps/android/app/src/androidTest/java/de/madrasty/app/school/NativeV2ContractTest.kt`
- Evidence: candidate SHA + fixture ID + actual assertion result or reviewer checklist; failure trace / screenshot when failing; rendered geometry/semantics and annotated capture for visual assertions; baseline result and candidate result; isolated domain boundary evidence if mutation involved
- Additional consumer file IDs: AK-030, AK-064, WF-020, WF-056, WF-061, WU-003, WU-013
- Consumer-specific trace assertions: A12: Profile internal exit uses shared confirmation; cancel retains draft; true browser unload protection retained. | F13: Guard existing dirty/offline/pending before back/tab/sheet; cancel retains draft. | P0-04: Dirty/recording/upload/pending overlay cannot silently discard; expired session hides protected view immediately.

### UI-T07-05 — Context menu origin and accessible path
Kind: R; applicable platform profiles: WI, WA, WD, A; status: SPECIFIED_NOT_RUN.
- Preconditions: Row/message near viewport edges, touch/keyboard and long locale
- Steps: Open existing menu via visible action or accessible alternative; inspect bounds and select permitted option
- Expected: Anchored menu within safe viewport, web width180–320 constrained to available, full row targets, same existing actions
- Failure: Menu offscreen or actions hover-only
- Applicability: Only actual supported consumer and condition; use device/variant requirements in freeze catalog. W is real web, A actual Compose, I installed iPhone; no engine-as-device claim.
- Files: WF-026 `apps/web/src/features/comms/ThreadInbox.tsx` (ThreadInbox@32; ThreadRow@116; ContactProfile@141); AK-035 `apps/android/app/src/main/java/de/madrasty/app/comms/ThreadInbox.kt` (ThreadInbox@99; ThreadRows@168; ThreadBack@208; ThreadScreen@214; ContactProfileDialog@242; ThreadAvatar@284); WF-018 `apps/web/src/features/comms/Conversation.tsx` (Conversation@44; Timeline@211); AK-025 `apps/android/app/src/main/java/de/madrasty/app/comms/Conversation.kt` (Conversation@111; ChatSendAction@300; MessageTimeline@310; ChatMessageItem@442; CommunicationBubble@518; ChatReactions@531; SharedChatMediaDialog@585)
- Test destinations: web: `qa/web/ui-native-v2-states.spec.ts`; android: `apps/android/app/src/androidTest/java/de/madrasty/app/school/NativeV2ContractTest.kt`
- Evidence: candidate SHA + fixture ID + actual assertion result or reviewer checklist; failure trace / screenshot when failing; rendered geometry/semantics and annotated capture for visual assertions
- Additional consumer file IDs: AK-025, AK-035, AK-084, CS-002, WF-018, WF-026, WF-039, WU-003
- Consumer-specific trace assertions: A06: Inbox actions reachable without hover or gesture; same permitted menu actions. | 8 Hold for shortcuts: Existing thread/message shortcuts by valid hold and visible alternative. | 15 Origin awareness: Existing menu opens from actual anchor, fit viewport and focus; no private capture.

### UI-T07-06 — Sheet keyboard height and focus return
Kind: R; applicable platform profiles: WI, WA, WD, A; status: SPECIFIED_NOT_RUN.
- Preconditions: Existing sheet containing input or long localized choices; IME and cramped height
- Steps: Focus input, scroll/expand, dismiss safely
- Expected: Actions and focused field visible; expanded or normal-scroll fallback; opener restored or authorized heading fallback
- Failure: Keyboard hides action or focus restored to removed node
- Applicability: Only actual supported consumer and condition; use device/variant requirements in freeze catalog. W is real web, A actual Compose, I installed iPhone; no engine-as-device claim.
- Files: WU-003 `apps/web/src/ui/AppSettingsSheet.tsx` (AppSettingsSheet@7); AK-084 `apps/android/app/src/main/java/de/madrasty/app/ui/NativePolish.kt` (PolishDetailHeader@42; PolishGroup@56; PolishEditor@68; PolishRow@75; PolishScopeSelector@99; PolishScopeSheet@110); WF-061 `apps/web/src/features/school/Calendar.tsx` (SchoolCalendar@171; Modal@149; WeekSelector@159; Notice@143)
- Test destinations: web: `qa/web/ui-native-v2-states.spec.ts`; android: `apps/android/app/src/androidTest/java/de/madrasty/app/school/NativeV2ContractTest.kt`
- Evidence: candidate SHA + fixture ID + actual assertion result or reviewer checklist; failure trace / screenshot when failing; rendered geometry/semantics and annotated capture for visual assertions
- Additional consumer file IDs: AK-049, AK-084, AK-088, WF-039, WF-042, WF-061, WF-070, WU-003, WU-013
- Consumer-specific trace assertions: N12: Calendar/settings/filter/child/scope overlays share type, focus, back, IME and stacking policy. | R08: IME cannot cover focused input/error/CTA; normal-flow fallback when cramped. | P1-18: Inner scroll wins until top, continuous handle movement, dirty guard, keyboard fit.

### UI-T07-07 — Dialog action priority
Kind: R; applicable platform profiles: WI, WA, WD, A; status: SPECIFIED_NOT_RUN.
- Preconditions: Existing destructive/dirty confirmation
- Steps: Open via current action; inspect localized verb and cancel; cancel first then confirm in safe fixture
- Expected: Explicit destructive verb, safe cancel where applicable, gap12, radius24/28, exact existing action only on confirm
- Failure: Default destructive focus/action or generic ambiguous confirm triggers wrong mutation
- Applicability: Only actual supported consumer and condition; use device/variant requirements in freeze catalog. W is real web, A actual Compose, I installed iPhone; no engine-as-device claim.
- Files: WF-056 `apps/web/src/features/identity/ProfileEditor.tsx` (ProfileEditor@21); AK-062 `apps/android/app/src/main/java/de/madrasty/app/identity/ProfileScreen.kt` (ProfileGreeting@55; ProfileScreen@85; ProfileValue@213; ProfileDate@224; ProfileEditLayout@241; PersonalProfileForm@255; ChildProfileForm@275); WF-061 `apps/web/src/features/school/Calendar.tsx` (SchoolCalendar@171; Modal@149; WeekSelector@159; Notice@143); AK-071 `apps/android/app/src/main/java/de/madrasty/app/school/CalendarScreen.kt` (CalendarScreen@84; SettingsForm@144; YearForm@170; DayForm@206; Field@270; Submit@276)
- Test destinations: web: `qa/web/ui-native-v2-states.spec.ts`; android: `apps/android/app/src/androidTest/java/de/madrasty/app/school/NativeV2ContractTest.kt`
- Evidence: candidate SHA + fixture ID + actual assertion result or reviewer checklist; failure trace / screenshot when failing; rendered geometry/semantics and annotated capture for visual assertions
- Additional consumer file IDs: AK-084, CS-009, WF-007, WF-023, WF-042, WF-061, WF-063
- Consumer-specific trace assertions: T03: Remove exception full hit target; cancel makes no write; confirm invokes existing operation once. | F11: One primary, existing Save/Cancel/Confirm/Delete/Publish, stable busy state and guard.

### UI-T07-08 — Media overlay and account menu preservation
Kind: P; applicable platform profiles: WI, WA, WD, A; status: SPECIFIED_NOT_RUN.
- Preconditions: Authorized media and account with current settings/profile/role controls
- Steps: Open/close media; open account menu then role picker
- Expected: Current allowed media controls preserved; account overlay closes before role picker; no new destinations/history for cosmetic modal
- Failure: Expose new export or leave stacked menus active
- Applicability: Only actual supported consumer and condition; use device/variant requirements in freeze catalog. W is real web, A actual Compose, I installed iPhone; no engine-as-device claim.
- Files: WF-024 `apps/web/src/features/comms/SharedChatMedia.tsx` (SharedChatMedia@12); AK-025 `apps/android/app/src/main/java/de/madrasty/app/comms/Conversation.kt` (Conversation@111; ChatSendAction@300; MessageTimeline@310; ChatMessageItem@442; CommunicationBubble@518; ChatReactions@531; SharedChatMediaDialog@585); WU-003 `apps/web/src/ui/AppSettingsSheet.tsx` (AppSettingsSheet@7); AK-054 `apps/android/app/src/main/java/de/madrasty/app/identity/AccountScreen.kt` (AccountScreen@82; SignOutRows@136; AppDeviceNotificationPreferences@160; PreferencesEditor@170; PreferenceMenu@219)
- Test destinations: web: `qa/web/ui-native-v2-states.spec.ts`; android: `apps/android/app/src/androidTest/java/de/madrasty/app/school/NativeV2ContractTest.kt`
- Evidence: candidate SHA + fixture ID + actual assertion result or reviewer checklist; failure trace / screenshot when failing; rendered geometry/semantics and annotated capture for visual assertions; baseline result and candidate result; isolated domain boundary evidence if mutation involved
- Additional consumer file IDs: AK-054, AK-088, WU-003, WU-007, WU-013
- Consumer-specific trace assertions: P1-07: Max2 trailing; existing profile/settings/role and scope preserved, overflow reachable. | 3 Grows into menu: Tap compact expands all existing tabs; More/overflow only existing authorized actions.

### UI-T06-11 — Switch and radio actual consumer persistence
Kind: R; applicable platform profiles: WI, WA, WD, A; status: SPECIFIED_NOT_RUN.
- Preconditions: Use actual AutomaticBilling, preferences, notification settings and existing single-choice controls only; authorized fixtures and known previous values.
- Steps: Tap label away from thumb, tap native control after reset, inspect checked state and existing pending request; simulate rejection; reopen confirmed setting; repeat existing radio choices.
- Expected: Switch row52/56, radio row48 minimum; exactly one change per intentional action; one selected radio; disabled inert; current persisted/failed setting and payload match baseline, no fabricated success or new request.
- Failure: Label toggles nothing/twice, optimistic setting survives rejection contrary to baseline, radio selection becomes multi-select.
- Applicability: Only actual supported consumer and condition; use device/variant requirements in freeze catalog. W is real web, A actual Compose, I installed iPhone; no engine-as-device claim.
- Files: WF-028 `apps/web/src/features/finance/AutomaticBilling.tsx` (AutomaticBilling@12; BillingForm@17); WF-050 `apps/web/src/features/identity/AccountPreferences.tsx` (AccountPreferences@32); WF-021 `apps/web/src/features/comms/NotificationCenter.tsx` (NotificationCenter@101; ScopedNotificationCenter@105; NoticeDetail@184; NotificationOnboarding@225; PushPreferences@242; ScopedPushPreferences@246); AK-054 `apps/android/app/src/main/java/de/madrasty/app/identity/AccountScreen.kt` (AccountScreen@82; SignOutRows@136; AppDeviceNotificationPreferences@160; PreferencesEditor@170; PreferenceMenu@219); AK-041 `apps/android/app/src/main/java/de/madrasty/app/finance/FinanceExtras.kt` (FinancePdfButton@41; AutomaticIssueTimePicker@67; AutomaticBillingPanel@88; CashbookPanel@146; CashMovementCorrection@199); WF-015 `apps/web/src/features/attendance/RowDetails.tsx` (RowDetails@20); WF-072 `apps/web/src/features/school/NewFamily.tsx` (YearPicker@70; ClassPicker@76; NewFamilyForm@90; AddFamilyChildForm@190); WF-045 `apps/web/src/features/finance/StopReview.tsx` (StopReview@19; ReviewDocument@42; RefundForm@78; ResolutionForm@112); AK-018 `apps/android/app/src/main/java/de/madrasty/app/attendance/AttendanceRowDetails.kt` (AttendanceRowDetails@35; WatchAttendance@84)
- Test destinations: web: `qa/web/ui-native-v2-states.spec.ts`; android: `apps/android/app/src/nativeQaAndroidTest/java/de/madrasty/app/qa/NativeV2JourneyTest.kt`
- Evidence: candidate SHA + fixture ID + actual assertion result; Effective hit geometry, semantics and real isolated handler/persistence record.
- Additional consumer file IDs: AK-018, AK-041, AK-054, CS-006, WF-015, WF-021, WF-028, WF-032, WF-045, WF-050, WF-072
- Consumer-specific trace assertions: T10: Billing/payer switch label tap exactly once; row52/56, persisted value unchanged on rejected operation per baseline. | F06: Existing attendance/finance/family single-choice radio one selection, row48, no new choices. | F07: AutomaticBilling/preferences/notifications switch rows52/56, one change and baseline persisted value.


## B05 — Motion and gestures
G2/G3/G6 before optional effects; no delays, no privacy leakage, real gesture measurement.

### UI-T08-01 — Floating pill exact hysteresis
Kind: R; applicable platform profiles: WI, I; status: SPECIFIED_NOT_RUN.
- Preconditions: Eligible clean long list; viewport fits all 44px targets; normal motion
- Steps: On clean eligible iOS long list, scroll monotonically to96, then down47/48; separate 143/144 tests; reverse19/20; direction reset, top/pill/focus/overlay/IME/reduced-motion; rapid direction changes.
- Expected: Expanded through143 on uninterrupted path; compact at144 with 48 down beyond96; expand after20 up or top/tap/focus/overlay/exclusion; reset accumulators, constant expanded clearance; no Home/finance overview minimization.
- Failure: Collapse early, count first96, ignore direction reset or change content clearance.
- Applicability: iOS-style eligible mobile only; verify exclusion/fallback on other contexts if applicable, never impose minimization on Material bar.
- Files: WU-013 `apps/web/src/ui/Shell.tsx` (SchoolHeader@32; SchoolShell@55; ScopedShell@75; ScopeSheet@382); CS-002 `apps/web/src/app/native-polish.css` ([data-platform=ios/android]; [data-reference-*]; .school-nav; .comms-hub; .comms-message; .final-new-chat)
- Test destinations: web: `qa/web/ui-native-v2-motion.spec.ts`
- Evidence: candidate SHA + fixture ID + actual assertion result or reviewer checklist; failure trace / screenshot when failing; timestamped gesture/frame trace or motion recording where movement is asserted
- Additional consumer file IDs: AK-088, CS-002, WF-020, WF-026, WF-051, WU-003, WU-007, WU-013
- Consumer-specific trace assertions: N13: Eligible iOS pill stable fallback; Android bar does not hide on scroll. | P1-08: Actual 48 beyond96/20 upward, stable clearance, no compact during focus/IME/overlay/reduced motion; G6 fallback. | 1 Shrinks on scroll: Eligible iOS compact exact hysteresis and static fallback. | 2 Floating pill: iOS expanded64/compact48 floating pill; Android native bar remains visible. | 3 Grows into menu: Tap compact expands all existing tabs; More/overflow only existing authorized actions. | 16 Morph: Existing search/mic/pill morph retargetable, no new feature.

### UI-T08-02 — Minimization exclusion matrix
Kind: R; applicable platform profiles: WI, I; status: SPECIFIED_NOT_RUN.
- Preconditions: Eligible list plus calendar, thread, dirty editor, open menu, nav focus, IME, reduced motion and oversized text variants
- Steps: Attempt same scroll and observe state; open overlay while compact
- Expected: Compact only eligible clean list with adequate labels; excluded states expanded/static, all destinations reachable
- Failure: Minimize during keyboard or form, hide focused nav item
- Applicability: iOS-style eligible mobile only; verify exclusion/fallback on other contexts if applicable, never impose minimization on Material bar.
- Files: WU-013 `apps/web/src/ui/Shell.tsx` (SchoolHeader@32; SchoolShell@55; ScopedShell@75; ScopeSheet@382); CS-002 `apps/web/src/app/native-polish.css` ([data-platform=ios/android]; [data-reference-*]; .school-nav; .comms-hub; .comms-message; .final-new-chat)
- Test destinations: web: `qa/web/ui-native-v2-motion.spec.ts`
- Evidence: candidate SHA + fixture ID + actual assertion result or reviewer checklist; failure trace / screenshot when failing; timestamped gesture/frame trace or motion recording where movement is asserted
- Additional consumer file IDs: AK-088, CS-002, WU-013
- Consumer-specific trace assertions: N13: Eligible iOS pill stable fallback; Android bar does not hide on scroll. | P1-08: Actual 48 beyond96/20 upward, stable clearance, no compact during focus/IME/overlay/reduced motion; G6 fallback. | 1 Shrinks on scroll: Eligible iOS compact exact hysteresis and static fallback.

### UI-T08-03 — Material native navigation motion
Kind: R; applicable platform profiles: A; status: SPECIFIED_NOT_RUN.
- Preconditions: Compact Android root, scroll long list then select tab
- Steps: Scroll and tap another authorized tab
- Expected: Material NavigationBar stays visible on scroll, native selected indicator/ripple; no iOS floating pill
- Failure: Apply iOS minimization to Android
- Applicability: Only actual supported consumer and condition; use device/variant requirements in freeze catalog. W is real web, A actual Compose, I installed iPhone; no engine-as-device claim.
- Files: AK-088 `apps/android/app/src/main/java/de/madrasty/app/ui/SchoolShell.kt` (SchoolShell@78; SchoolIcon@172; SchoolNavigationBar@177); AK-064 `apps/android/app/src/main/java/de/madrasty/app/identity/SchoolWorkspace.kt` (SchoolWorkspace@329; SchoolWorkspaceContent@342; SchoolTabs@589; FamilyWorkspace@675; SchoolManagement@686; SettingsGroup@730; OpenPage@755; SchoolNavigation@187; workspaceTabOwner; WorkspacePage dispatch@466–581)
- Test destinations: android: `apps/android/app/src/androidTest/java/de/madrasty/app/school/NativeV2ContractTest.kt`
- Evidence: candidate SHA + fixture ID + actual assertion result or reviewer checklist; failure trace / screenshot when failing; timestamped gesture/frame trace or motion recording where movement is asserted
- Additional consumer file IDs: AK-088, CS-002, WF-020, WU-013
- Consumer-specific trace assertions: N13: Eligible iOS pill stable fallback; Android bar does not hide on scroll. | 2 Floating pill: iOS expanded64/compact48 floating pill; Android native bar remains visible. | 5 Animated icons: Selection/send-mic/check/password/switch motions only existing controls; native ripple allowed.

### UI-T08-04 — Press feedback and action interruption
Kind: R; applicable platform profiles: WI, WA, WD, A; status: SPECIFIED_NOT_RUN.
- Preconditions: Enabled shared action and disabled control; captured monotonic input time
- Steps: Press, release, quickly press different action; cancel pointer
- Expected: Local feedback target <=100ms, eligible web scale .98 and 90/140ms targets; native ripple; new action not blocked; canceled state clears
- Failure: Queue animations blocking input or animate disabled action
- Applicability: Only actual supported consumer and condition; use device/variant requirements in freeze catalog. W is real web, A actual Compose, I installed iPhone; no engine-as-device claim.
- Files: WU-013 `apps/web/src/ui/Shell.tsx` (SchoolHeader@32; SchoolShell@55; ScopedShell@75; ScopeSheet@382); CS-003 `apps/web/src/app/school.css` (shared variables; .plain-button/.primary-button/.hero-action; .auth-card/.auth-form; .group-row; .school-content; .class-settings-toggle; .comms-*; .family-*); AK-084 `apps/android/app/src/main/java/de/madrasty/app/ui/NativePolish.kt` (PolishDetailHeader@42; PolishGroup@56; PolishEditor@68; PolishRow@75; PolishScopeSelector@99; PolishScopeSheet@110)
- Test destinations: web: `qa/web/ui-native-v2-motion.spec.ts`; android: `apps/android/app/src/androidTest/java/de/madrasty/app/school/NativeV2ContractTest.kt`
- Evidence: candidate SHA + fixture ID + actual assertion result or reviewer checklist; failure trace / screenshot when failing; timestamped gesture/frame trace or motion recording where movement is asserted
- Additional consumer file IDs: AK-081, AK-084, AK-088, CS-003, WF-042, WU-004, WU-012, WU-013
- Consumer-specific trace assertions: P1-21: Local feedback target100, action initiated immediately regardless of motion duration; interruption not blocked. | 13 Exaggeration: Restrained press and confirmed success only, no artificial wait or fake transaction. | 18 Squash/stretch: Eligible web press .98, native ripple, never exaggerated layout shift. | 21 Doherty threshold: Local response target100ms measured separately from animation/network; no field INP claim from lab. | 22 Anticipation: Immediate press/pending feedback with real request, no synthetic success.

### UI-T08-05 — Shared element conditional safe origin
Kind: R; applicable platform profiles: WI, WA, WD, A; status: SPECIFIED_NOT_RUN.
- Preconditions: Authorized same identity ready, missing image, held destination and scope change variants
- Steps: Open existing detail/media then cancel or switch identity
- Expected: Only G2-qualified same-scope ready element moves; max380 target, no request delay; unsupported/missing -> direct/150ms non-snapshot fade; security reset immediate
- Failure: Wait for image/network or retain private snapshot
- Applicability: Only actual supported consumer and condition; use device/variant requirements in freeze catalog. W is real web, A actual Compose, I installed iPhone; no engine-as-device claim.
- Files: WF-066 `apps/web/src/features/school/Families.tsx` (Families@88; RecordPicker@138; RecordEditor@163; ProfileForm@201; Relationships@262; Children@327; ChildDetail@349); AK-073 `apps/android/app/src/main/java/de/madrasty/app/school/FamiliesScreen.kt` (FamiliesScreen@59; RecordPicker@102; FamilyRecord@154; ProfileForm@194; RelationshipEditor@235; ChildrenScreen@321; GuardianChildDirectory@399; ChildActionGroup@406); WF-051 `apps/web/src/features/identity/ContactDirectory.tsx` (ContactDirectory@45; DirectoryCard@213); AK-056 `apps/android/app/src/main/java/de/madrasty/app/identity/DirectoryScreen.kt` (DirectoryScreen@74; DirectoryResults@111; ContactAvatar@249; DirectoryDetail@263); WF-024 `apps/web/src/features/comms/SharedChatMedia.tsx` (SharedChatMedia@12); AK-025 `apps/android/app/src/main/java/de/madrasty/app/comms/Conversation.kt` (Conversation@111; ChatSendAction@300; MessageTimeline@310; ChatMessageItem@442; CommunicationBubble@518; ChatReactions@531; SharedChatMediaDialog@585)
- Test destinations: web: `qa/web/ui-native-v2-motion.spec.ts`; android: `apps/android/app/src/androidTest/java/de/madrasty/app/school/NativeV2ContractTest.kt`
- Evidence: candidate SHA + fixture ID + actual assertion result or reviewer checklist; failure trace / screenshot when failing; timestamped gesture/frame trace or motion recording where movement is asserted
- Additional consumer file IDs: AK-062, AK-064, AK-084, AK-089, WF-024, WF-039, WF-066, WF-076, WU-002, WU-003, WU-008, WU-013
- Consumer-specific trace assertions: P0-02: Switch account/persona/child mid-transition and old response; no old private frame, visual state or unauthorized content; G2 fallback. | P1-20: Same ready authorized identity only, no network delay/private snapshot; direct/150 fallback G2. | P1-47: G1–G6 separately verified or specified fallback; physical acceptance not inferred from WebKit/emulator. | 14 Shared element: G2 same-scope ready element or direct/fade fallback, no snapshots across identity. | 15 Origin awareness: Existing menu opens from actual anchor, fit viewport and focus; no private capture.

### UI-T08-06 — Confirmed KPI motion and reduced motion
Kind: R; applicable platform profiles: WI, WA, WD, A; status: SPECIFIED_NOT_RUN.
- Preconditions: Confirmed two distinct dashboard totals, then unknown/changed unit and reduced-motion variants
- Steps: Trigger actual data update and inspect accessibility during movement
- Expected: Confirmed decorative roll max500, authoritative final exact value accessible immediately; unknown not zero; unit change direct; no animated editable value
- Failure: Expose intermediate amount as authoritative or animate payment input
- Applicability: Only actual supported consumer and condition; use device/variant requirements in freeze catalog. W is real web, A actual Compose, I installed iPhone; no engine-as-device claim.
- Files: WF-035 `apps/web/src/features/finance/FinanceOverview.tsx` (FinanceOverview@10); WF-036 `apps/web/src/features/finance/FinanceReports.tsx` (FinanceReports@54; ReportBody@109; StatementLine@190); AK-043 `apps/android/app/src/main/java/de/madrasty/app/finance/FinanceReports.kt` (FinanceReports@57; ReportForm@131; ReportResults@160; ReportTotals@186; ReportLine@210; ExportStatement@243); AK-077 `apps/android/app/src/main/java/de/madrasty/app/school/SchoolHomeScreen.kt` (SchoolHomeScreen@91; AdminHome@136; DashboardPanel@287; DashboardValue@293; AdminTasksScreen@301; TeacherHome@339; GuardianHome@371; HomeSchedule@393; HomeLesson@430; SchoolWorkQueueScreen@446; HomeUpdates@513); WF-077 `apps/web/src/features/school/WorkQueues.tsx` (SchoolUpdates@47; AdminWork@70; WorkQueue@186)
- Test destinations: web: `qa/web/ui-native-v2-motion.spec.ts`; android: `apps/android/app/src/androidTest/java/de/madrasty/app/school/NativeV2ContractTest.kt`
- Evidence: candidate SHA + fixture ID + actual assertion result or reviewer checklist; failure trace / screenshot when failing; timestamped gesture/frame trace or motion recording where movement is asserted
- Additional consumer file IDs: AK-043, WF-007, WF-035, WF-036, WF-077
- Consumer-specific trace assertions: P1-23: Only confirmed dashboard values roll <=500; exact value immediately available, edit/unknown/unit changes direct. | 11 Rolling numbers: Confirmed KPI decorative roll only, exact value accessible immediately.

### UI-T08-07 — Initial dashboard stagger only
Kind: R; applicable platform profiles: WI, WA, WD, A; status: SPECIFIED_NOT_RUN.
- Preconditions: Initial ready home with >=5 sections, later refresh
- Steps: Capture first display and refresh
- Expected: At most first4 visible sections, offsets0/30/60/90 and 220 target; no delay to access, no stagger on refresh/reduced motion
- Failure: Animate all sections again on background refresh
- Applicability: Only actual supported consumer and condition; use device/variant requirements in freeze catalog. W is real web, A actual Compose, I installed iPhone; no engine-as-device claim.
- Files: WF-073 `apps/web/src/features/school/SchoolHome.tsx` (SchoolHome@32; TeacherHome@49; GuardianHome@72; TodayLessons@98); AK-077 `apps/android/app/src/main/java/de/madrasty/app/school/SchoolHomeScreen.kt` (SchoolHomeScreen@91; AdminHome@136; DashboardPanel@287; DashboardValue@293; AdminTasksScreen@301; TeacherHome@339; GuardianHome@371; HomeSchedule@393; HomeLesson@430; SchoolWorkQueueScreen@446; HomeUpdates@513)
- Test destinations: web: `qa/web/ui-native-v2-motion.spec.ts`; android: `apps/android/app/src/androidTest/java/de/madrasty/app/school/NativeV2ContractTest.kt`
- Evidence: candidate SHA + fixture ID + actual assertion result or reviewer checklist; failure trace / screenshot when failing; timestamped gesture/frame trace or motion recording where movement is asserted
- Additional consumer file IDs: AK-077, WF-073
- Consumer-specific trace assertions: 12 Staggering: Initial Home first4 max, offsets0/30/60/90; no refresh/reduced motion stagger.

### UI-T08-08 — Disclosure and selected indicator motion
Kind: R; applicable platform profiles: WI, WA, WD, A; status: SPECIFIED_NOT_RUN.
- Preconditions: Existing disclosure and segmented controls
- Steps: Open/close rapidly, then switch selection
- Expected: Disclosure240 and selection180 custom targets, cancel/retarget current position, final state correct; native defaults allowed
- Failure: Animate stale state after second tap or queue old selection
- Applicability: Only actual supported consumer and condition; use device/variant requirements in freeze catalog. W is real web, A actual Compose, I installed iPhone; no engine-as-device claim.
- Files: WU-007 `apps/web/src/ui/MoreGroup.tsx` (MoreGroup@3); AK-084 `apps/android/app/src/main/java/de/madrasty/app/ui/NativePolish.kt` (PolishDetailHeader@42; PolishGroup@56; PolishEditor@68; PolishRow@75; PolishScopeSelector@99; PolishScopeSheet@110); WF-008 `apps/web/src/features/academics/Homework.tsx` (Homework@36; StaffHomework@57; WorkList@81; HomeworkDetails@120; HomeworkForm@153); AK-011 `apps/android/app/src/main/java/de/madrasty/app/academics/HomeworkScreen.kt` (HomeworkScreen@58; FamilyHomework@83; StaffHomework@99; HomeworkList@126; HomeworkDetails@187; FamilyHomeworkResult@218; HomeworkForm@233); WF-034 `apps/web/src/features/finance/FinanceNavigation.tsx` (FinanceNavigation@7; ParentFinanceTabs@20)
- Test destinations: web: `qa/web/ui-native-v2-motion.spec.ts`; android: `apps/android/app/src/androidTest/java/de/madrasty/app/school/NativeV2ContractTest.kt`
- Evidence: candidate SHA + fixture ID + actual assertion result or reviewer checklist; failure trace / screenshot when failing; timestamped gesture/frame trace or motion recording where movement is asserted
- Additional consumer file IDs: AK-084, AK-088, CS-006, WF-008, WF-026, WF-032, WF-034, WF-037, WU-007, WU-009
- Consumer-specific trace assertions: T14: Fee tabs retain current selected destination, gap8 or connected documented exception; scroll if narrow. | F15: Actual homework/More/invoice disclosure row operable, expanded semantic state, retarget. | P1-22: G3 shared spring/tween, retarget current position, reduced motion, fallback no library.

### UI-T08-09 — Gesture axis lock and cancellation
Kind: R; applicable platform profiles: WI, WA, WD, A; status: SPECIFIED_NOT_RUN.
- Preconditions: Scrollable inbox and active pointer
- Steps: Use actual pointer traces for <10 and >=10 slop, horizontal at |dx|>=1.5|dy|, vertical at |dy|>=1.5|dx|, ambiguous diagonal, cancellation/second pointer/focus loss. Observe before release.
- Expected: Only intended local gesture after threshold; ambiguous diagonal waits without blocking scroll, never steal native scroll; cancellation resets with zero commits. Native built-in system gestures retain defaults.
- Failure: Global gesture steals vertical scroll, commits on pointercancel, or moves wrong logical direction.
- Applicability: Only actual supported consumer and condition; use device/variant requirements in freeze catalog. W is real web, A actual Compose, I installed iPhone; no engine-as-device claim.
- Files: WU-009 `apps/web/src/ui/PullToRefresh.tsx` (usePullToRefresh@12; PullRefreshIndicator@60; PullToRefresh@68); WF-026 `apps/web/src/features/comms/ThreadInbox.tsx` (ThreadInbox@32; ThreadRow@116; ContactProfile@141); AK-035 `apps/android/app/src/main/java/de/madrasty/app/comms/ThreadInbox.kt` (ThreadInbox@99; ThreadRows@168; ThreadBack@208; ThreadScreen@214; ContactProfileDialog@242; ThreadAvatar@284); AK-025 `apps/android/app/src/main/java/de/madrasty/app/comms/Conversation.kt` (Conversation@111; ChatSendAction@300; MessageTimeline@310; ChatMessageItem@442; CommunicationBubble@518; ChatReactions@531; SharedChatMediaDialog@585)
- Test destinations: web: `qa/web/ui-native-v2-motion.spec.ts`; android: `apps/android/app/src/androidTest/java/de/madrasty/app/school/NativeV2ContractTest.kt`
- Evidence: candidate SHA + fixture ID + actual assertion result or reviewer checklist; failure trace / screenshot when failing; timestamped gesture/frame trace or motion recording where movement is asserted
- Additional consumer file IDs: AK-035, AK-064, WF-018, WF-026, WU-009, WU-013
- Consumer-specific trace assertions: N15: System/text/overlay priority, axis lock, cancel no commit; visible alternatives. | R11: RTL push/pop/local swipe logical direction; media not mirrored. | P1-26: Horizontal intent >=10 and ratio1.5; vertical native scrolling not consumed. | P1-29: Pointer cancel, focus loss or competing interaction clears transient transform without committing data. | 27 Interruptible motion: Cancel/retarget from current transform; scope reset immediate, no stale data.

### UI-T08-10 — Pull refresh threshold and request count
Kind: R; applicable platform profiles: WI, WA, WD, A; status: SPECIFIED_NOT_RUN.
- Preconditions: Eligible clean list at scroll start with safe existing refresh callback
- Steps: At scroll start pull raw143 and144 separately at low speed; sample visual displacement; raw240 cap; cross144 then retreat143 and release; cancel/second pointer/dirty/IME/pending/off-top/wrong axis. Native separate actual threshold.
- Expected: Web visible=min(120,max(0,raw)*.5), 143→0,144→1 existing logical refresh only if eligible, cap120 at>=240; retreat disarms; cancelled/excluded zero; native uses native component threshold and exactly one logical refresh.
- Failure: Use raw72 as trigger, subtract slop twice, trigger after retreat/cancel, or issue duplicate reload.
- Applicability: Only actual supported consumer and condition; use device/variant requirements in freeze catalog. W is real web, A actual Compose, I installed iPhone; no engine-as-device claim.
- Files: WU-009 `apps/web/src/ui/PullToRefresh.tsx` (usePullToRefresh@12; PullRefreshIndicator@60; PullToRefresh@68); AK-088 `apps/android/app/src/main/java/de/madrasty/app/ui/SchoolShell.kt` (SchoolShell@78; SchoolIcon@172; SchoolNavigationBar@177); WF-026 `apps/web/src/features/comms/ThreadInbox.tsx` (ThreadInbox@32; ThreadRow@116; ContactProfile@141); AK-035 `apps/android/app/src/main/java/de/madrasty/app/comms/ThreadInbox.kt` (ThreadInbox@99; ThreadRows@168; ThreadBack@208; ThreadScreen@214; ContactProfileDialog@242; ThreadAvatar@284)
- Test destinations: web: `qa/web/ui-native-v2-motion.spec.ts`; android: `apps/android/app/src/androidTest/java/de/madrasty/app/school/NativeV2ContractTest.kt`
- Evidence: candidate SHA + fixture ID + actual assertion result or reviewer checklist; failure trace / screenshot when failing; timestamped gesture/frame trace or motion recording where movement is asserted
- Additional consumer file IDs: AK-035, AK-064, AK-081, AK-088, WF-026, WU-004, WU-009, WU-013
- Consumer-specific trace assertions: L15: Refreshing old permitted content remains; indicator geometry preserves anchor and one request. | N10: Web clean lists with actual reload only, one refresh request, no draft/IME conflict. | N11: Android native refresh one owner in applicable clean screen, no nested refresh. | P1-27: Eligible clean existing reload once, no native/custom duplicate; G6 unsupported fallback. | 19 Rubber banding: Scoped resistance .5/max120 pull, .20/max24 swipe, native scroll untouched.

### UI-T08-11 — Continuous sheet drag and settling
Kind: R; applicable platform profiles: WI, WA, WD, A; status: SPECIFIED_NOT_RUN.
- Preconditions: Safe medium/expanded sheet and content scrolled away from top
- Steps: Drag existing safe sheet handle and content at top; distance below/at25% visible height, fling below/at800 with>=10 intent, cancel, internal scroll, dirty pending guard; native detents separate.
- Expected: Follows actual finger, adjacent detent only, no dismiss on dirty/pending unless existing exit policy permits; threshold or directional fling; cancel restores; native Material behavior allowed.
- Failure: Jump only at release, close multiple detents, steal inner scroll or lose draft.
- Applicability: Only actual supported consumer and condition; use device/variant requirements in freeze catalog. W is real web, A actual Compose, I installed iPhone; no engine-as-device claim.
- Files: WU-003 `apps/web/src/ui/AppSettingsSheet.tsx` (AppSettingsSheet@7); AK-084 `apps/android/app/src/main/java/de/madrasty/app/ui/NativePolish.kt` (PolishDetailHeader@42; PolishGroup@56; PolishEditor@68; PolishRow@75; PolishScopeSelector@99; PolishScopeSheet@110); WF-061 `apps/web/src/features/school/Calendar.tsx` (SchoolCalendar@171; Modal@149; WeekSelector@159; Notice@143)
- Test destinations: web: `qa/web/ui-native-v2-motion.spec.ts`; android: `apps/android/app/src/androidTest/java/de/madrasty/app/school/NativeV2ContractTest.kt`
- Evidence: candidate SHA + fixture ID + actual assertion result or reviewer checklist; failure trace / screenshot when failing; timestamped gesture/frame trace or motion recording where movement is asserted
- Additional consumer file IDs: AK-064, AK-084, AK-088, WF-018, WF-026, WF-039, WF-061, WU-003, WU-009
- Consumer-specific trace assertions: P1-18: Inner scroll wins until top, continuous handle movement, dirty guard, keyboard fit. | P1-22: G3 shared spring/tween, retarget current position, reduced motion, fallback no library. | P1-29: Pointer cancel, focus loss or competing interaction clears transient transform without committing data.

### UI-T08-12 — Reduced motion end-state equivalence
Kind: R; applicable platform profiles: WI, WA, WD, A; status: SPECIFIED_NOT_RUN.
- Preconditions: Platform reduced-motion setting enabled; supported system settings path
- Steps: Navigate, select, update KPI, open sheet, load image and skeleton
- Expected: Nonessential custom motion immediate, no stagger/rolling/blur change; same final state and focus; meaningful progress retained
- Failure: Leave rolling or shimmer loop running or suppress functional progress
- Applicability: Only actual supported consumer and condition; use device/variant requirements in freeze catalog. W is real web, A actual Compose, I installed iPhone; no engine-as-device claim.
- Files: WU-013 `apps/web/src/ui/Shell.tsx` (SchoolHeader@32; SchoolShell@55; ScopedShell@75; ScopeSheet@382); CS-003 `apps/web/src/app/school.css` (shared variables; .plain-button/.primary-button/.hero-action; .auth-card/.auth-form; .group-row; .school-content; .class-settings-toggle; .comms-*; .family-*); AK-089 `apps/android/app/src/main/java/de/madrasty/app/ui/SchoolTheme.kt` (SchoolTheme@45; SchoolWorkspaceTheme@54); AK-084 `apps/android/app/src/main/java/de/madrasty/app/ui/NativePolish.kt` (PolishDetailHeader@42; PolishGroup@56; PolishEditor@68; PolishRow@75; PolishScopeSelector@99; PolishScopeSheet@110)
- Test destinations: web: `qa/web/ui-native-v2-motion.spec.ts`; android: `apps/android/app/src/androidTest/java/de/madrasty/app/school/NativeV2ContractTest.kt`
- Evidence: candidate SHA + fixture ID + actual assertion result or reviewer checklist; failure trace / screenshot when failing; timestamped gesture/frame trace or motion recording where movement is asserted
- Additional consumer file IDs: AK-064, AK-084, AK-088, AK-089, WF-026, WU-008, WU-009, WU-013
- Consumer-specific trace assertions: P1-22: G3 shared spring/tween, retarget current position, reduced motion, fallback no library. | P1-47: G1–G6 separately verified or specified fallback; physical acceptance not inferred from WebKit/emulator. | 27 Interruptible motion: Cancel/retarget from current transform; scope reset immediate, no stale data.

### UI-T08-13 — Haptic and native gesture evidence
Kind: V; applicable platform profiles: A, AP; status: SPECIFIED_NOT_RUN.
- Preconditions: Physical Android with haptics enabled and disabled; eligible gesture
- Steps: Cross threshold then oscillate within gesture; scroll normally; disable feedback
- Expected: Supported feedback once per gesture/intent; no normal-scroll haptic; respects system, no duplicate native feedback
- Failure: Repeated vibrations on every frame or force feedback when disabled
- Applicability: Native Android haptics; emulator may test event count/logic; physical feedback/system settings require AP.
- Files: AK-088 `apps/android/app/src/main/java/de/madrasty/app/ui/SchoolShell.kt` (SchoolShell@78; SchoolIcon@172; SchoolNavigationBar@177); AK-035 `apps/android/app/src/main/java/de/madrasty/app/comms/ThreadInbox.kt` (ThreadInbox@99; ThreadRows@168; ThreadBack@208; ThreadScreen@214; ContactProfileDialog@242; ThreadAvatar@284); AK-025 `apps/android/app/src/main/java/de/madrasty/app/comms/Conversation.kt` (Conversation@111; ChatSendAction@300; MessageTimeline@310; ChatMessageItem@442; CommunicationBubble@518; ChatReactions@531; SharedChatMediaDialog@585)
- Test destinations: android: `apps/android/app/src/androidTest/java/de/madrasty/app/school/NativeV2ContractTest.kt`
- Evidence: candidate SHA + fixture ID + actual assertion result or reviewer checklist; failure trace / screenshot when failing; timestamped gesture/frame trace or motion recording where movement is asserted; capture inventory or measured evidence; independent acceptance result; blocked when device unavailable
- Additional consumer file IDs: AK-025, AK-035, AK-064, AK-084
- Consumer-specific trace assertions: P2-05: Native supported feedback once per threshold intent, no normal-scroll/repeated/fake PWA feedback.

### UI-T08-14 — No synthetic iOS haptics or gesture trapping
Kind: P; applicable platform profiles: WI, WA, WD, I; status: SPECIFIED_NOT_RUN.
- Preconditions: PWA with normal system gestures, text and browser zoom
- Steps: Try long press, horizontal action, text selection and browser back
- Expected: Existing OS gestures/zoom preserved; visual feedback only, no fake vibration/audio, visible alternate action
- Failure: Global touch-action:none or browser edge interception
- Applicability: Web only, no fake haptic; native system/browser scrolling respected.
- Files: WU-013 `apps/web/src/ui/Shell.tsx` (SchoolHeader@32; SchoolShell@55; ScopedShell@75; ScopeSheet@382); WU-009 `apps/web/src/ui/PullToRefresh.tsx` (usePullToRefresh@12; PullRefreshIndicator@60; PullToRefresh@68); WF-018 `apps/web/src/features/comms/Conversation.tsx` (Conversation@44; Timeline@211)
- Test destinations: web: `qa/web/ui-native-v2-motion.spec.ts`
- Evidence: candidate SHA + fixture ID + actual assertion result or reviewer checklist; failure trace / screenshot when failing; timestamped gesture/frame trace or motion recording where movement is asserted; baseline result and candidate result; isolated domain boundary evidence if mutation involved
- Additional consumer file IDs: AK-025, AK-035, AK-064, AK-084, WF-018, WF-026, WU-009, WU-013
- Consumer-specific trace assertions: N15: System/text/overlay priority, axis lock, cancel no commit; visible alternatives. | P2-05: Native supported feedback once per threshold intent, no normal-scroll/repeated/fake PWA feedback. | 10 Swipe back anywhere: Reject swipe back anywhere; actual system back or existing normal fallback.

### UI-T08-15 — List mutation and media crossfade
Kind: R; applicable platform profiles: WI, WA, WD, A; status: SPECIFIED_NOT_RUN.
- Preconditions: Visible list plus offscreen entries, existing insert/delete/reorder or refresh; delayed current image
- Steps: Trigger existing update, then resolve image, repeat with reduced motion
- Expected: Only affected visible stable-ID rows move; no full-list entrance; actual image crossfade <=150 if supported and no stale identity; no motion for reduced setting
- Failure: Reanimate all rows or reuse old user's avatar
- Applicability: Only actual supported consumer and condition; use device/variant requirements in freeze catalog. W is real web, A actual Compose, I installed iPhone; no engine-as-device claim.
- Files: WF-066 `apps/web/src/features/school/Families.tsx` (Families@88; RecordPicker@138; RecordEditor@163; ProfileForm@201; Relationships@262; Children@327; ChildDetail@349); AK-073 `apps/android/app/src/main/java/de/madrasty/app/school/FamiliesScreen.kt` (FamiliesScreen@59; RecordPicker@102; FamilyRecord@154; ProfileForm@194; RelationshipEditor@235; ChildrenScreen@321; GuardianChildDirectory@399; ChildActionGroup@406); WF-026 `apps/web/src/features/comms/ThreadInbox.tsx` (ThreadInbox@32; ThreadRow@116; ContactProfile@141); AK-035 `apps/android/app/src/main/java/de/madrasty/app/comms/ThreadInbox.kt` (ThreadInbox@99; ThreadRows@168; ThreadBack@208; ThreadScreen@214; ContactProfileDialog@242; ThreadAvatar@284); AK-025 `apps/android/app/src/main/java/de/madrasty/app/comms/Conversation.kt` (Conversation@111; ChatSendAction@300; MessageTimeline@310; ChatMessageItem@442; CommunicationBubble@518; ChatReactions@531; SharedChatMediaDialog@585)
- Test destinations: web: `qa/web/ui-native-v2-motion.spec.ts`; android: `apps/android/app/src/androidTest/java/de/madrasty/app/school/NativeV2ContractTest.kt`
- Evidence: candidate SHA + fixture ID + actual assertion result or reviewer checklist; failure trace / screenshot when failing; timestamped gesture/frame trace or motion recording where movement is asserted
- Additional consumer file IDs: AK-025, AK-088, WF-013, WF-018, WF-020, WF-026, WF-028, WF-055
- Consumer-specific trace assertions: P1-42: New visible item moves once, no full timeline animation or forced scroll for old reader. | P2-04: Actual switch/icon/error/badge/search/image/disclosure/IME motion per D09, native defaults, reduced motion. | 26 Change blindness: Only changed visible item moves; preserve existing anchor and data on update.

### UI-T08-16 — Search/icon/mic morph and auxiliary motion
Kind: R; applicable platform profiles: WI, WA, WD, A; status: SPECIFIED_NOT_RUN.
- Preconditions: Existing search affordance, password reveal, native switch, badge, inline invalid input and recording controls; actual supported branches only.
- Steps: Activate each existing affordance; interrupt halfway by reverse action; enter reduced motion; inspect scroll-edge effect on eligible toolbar.
- Expected: Search expands only where existing trigger is present, same field/query/focus, no global search; selection/icon/switch custom180, error/badge150, image150 and eligible scroll-edge stable; native default allowed; no queued obsolete animation or additional requests. Mic opens real recording controls only via existing permission flow.
- Failure: Search morph loses typed query, password reveal resets value, motion runs under reduced motion, or fake recording starts.
- Applicability: Only actual supported consumer and condition; use device/variant requirements in freeze catalog. W is real web, A actual Compose, I installed iPhone; no engine-as-device claim.
- Files: WF-051 `apps/web/src/features/identity/ContactDirectory.tsx` (ContactDirectory@45; DirectoryCard@213); WF-026 `apps/web/src/features/comms/ThreadInbox.tsx` (ThreadInbox@32; ThreadRow@116; ContactProfile@141); WF-076 `apps/web/src/features/school/StaffWorkspace.tsx` (StaffWorkspace@40); WF-066 `apps/web/src/features/school/Families.tsx` (Families@88; RecordPicker@138; RecordEditor@163; ProfileForm@201; Relationships@262; Children@327; ChildDetail@349); WF-020 `apps/web/src/features/comms/MediaComposer.tsx` (MediaComposer@54); WF-055 `apps/web/src/features/identity/PasswordField.tsx` (PasswordField@5); WF-028 `apps/web/src/features/finance/AutomaticBilling.tsx` (AutomaticBilling@12; BillingForm@17); WU-013 `apps/web/src/ui/Shell.tsx` (SchoolHeader@32; SchoolShell@55; ScopedShell@75; ScopeSheet@382); AK-088 `apps/android/app/src/main/java/de/madrasty/app/ui/SchoolShell.kt` (SchoolShell@78; SchoolIcon@172; SchoolNavigationBar@177); AK-027 `apps/android/app/src/main/java/de/madrasty/app/comms/MediaComposer.kt` (MediaComposer@91; PrivateChatMedia@277; ChatMediaPreview@304; VoicePreview@327)
- Test destinations: web: `qa/web/ui-native-v2-motion.spec.ts`; android: `apps/android/app/src/nativeQaAndroidTest/java/de/madrasty/app/qa/NativeV2JourneyTest.kt`
- Evidence: candidate SHA + fixture ID + actual assertion result; Monotonic before/mid/after visual trace, focus/value and actual callback checks.
- Additional consumer file IDs: AK-088, WF-018, WF-020, WF-026, WF-028, WF-051, WF-055, WU-013
- Consumer-specific trace assertions: P2-04: Actual switch/icon/error/badge/search/image/disclosure/IME motion per D09, native defaults, reduced motion. | 5 Animated icons: Selection/send-mic/check/password/switch motions only existing controls; native ripple allowed. | 6 Search at bottom: Default search top; no new global search; any approved bottom placement preserves IME and query. | 16 Morph: Existing search/mic/pill morph retargetable, no new feature.

### UI-T08-17 — Related pager snap and rejection of global swipe
Kind: R; applicable platform profiles: WI, WA, WD, A; status: SPECIFIED_NOT_RUN.
- Preconditions: Existing eligible week or child strip; unrelated primary tabs; RTL and LTR.
- Steps: Drag strip and release between items; fling in permitted direction; drag across unrelated tabs and on text selection; cancel gesture mid-drag.
- Expected: Existing eligible strip settles to a valid item with selected context preserved and accessible alternative; one week per release under D10; no global tab swipe/back interception, no automatic destructive action. Native behavior retained where applicable.
- Failure: Global listener changes main tab/back, snap hides child action, or canceled gesture changes week.
- Applicability: Only actual supported consumer and condition; use device/variant requirements in freeze catalog. W is real web, A actual Compose, I installed iPhone; no engine-as-device claim.
- Files: WF-078 `apps/web/src/features/school/timetable/Timetable.tsx` (Timetable@33; WeekRows@158); AK-080 `apps/android/app/src/main/java/de/madrasty/app/school/TimetableScreen.kt` (TimetableScreen@57; WeekRows@179); WF-034 `apps/web/src/features/finance/FinanceNavigation.tsx` (FinanceNavigation@7; ParentFinanceTabs@20); WU-013 `apps/web/src/ui/Shell.tsx` (SchoolHeader@32; SchoolShell@55; ScopedShell@75; ScopeSheet@382); AK-064 `apps/android/app/src/main/java/de/madrasty/app/identity/SchoolWorkspace.kt` (SchoolWorkspace@329; SchoolWorkspaceContent@342; SchoolTabs@589; FamilyWorkspace@675; SchoolManagement@686; SettingsGroup@730; OpenPage@755; SchoolNavigation@187; workspaceTabOwner; WorkspacePage dispatch@466–581)
- Test destinations: web: `qa/web/ui-native-v2-motion.spec.ts`; android: `apps/android/app/src/nativeQaAndroidTest/java/de/madrasty/app/qa/NativeV2JourneyTest.kt`
- Evidence: candidate SHA + fixture ID + actual assertion result; Pointer trajectory and selected-date/route log; G6 fallback evidence where needed.
- Additional consumer file IDs: AK-035, AK-064, AK-080, WF-026, WF-034, WF-078, WU-013
- Consumer-specific trace assertions: 4 Swipe between tabs: Only existing related pager/week swipe; unrelated global tabs do not change. | 10 Swipe back anywhere: Reject swipe back anywhere; actual system back or existing normal fallback. | 17 Scroll snap: Existing eligible child/week strip snaps to valid item, visible alternative. | 29 Fling: Native fling or scoped velocity/settle, one action only, cancellation safe.


## B06 — Loading and feedback
Only actual pending regions; controlled latency and existing data, offline and failure paths.

### UI-T05-05 — Snackbar placement and timing
Kind: R; applicable platform profiles: WI, WA, WD, A; status: SPECIFIED_NOT_RUN.
- Preconditions: Copy/profile saved and existing action-bearing feedback
- Steps: Trigger simple and actionable feedback; focus bottom controls
- Expected: Simple ~3s target, action-bearing >=8s and platform accessibility adjustment, persistent critical outcome; no covering composer/CTA
- Failure: Dismiss actionable error automatically or overlap save
- Applicability: Only actual supported consumer and condition; use device/variant requirements in freeze catalog. W is real web, A actual Compose, I installed iPhone; no engine-as-device claim.
- Files: WU-004 `apps/web/src/ui/AsyncSurface.tsx` (AsyncSurface@20; ColdLoad@52; DelayedStatus@75; Forbidden@84; Retry@94); AK-081 `apps/android/app/src/main/java/de/madrasty/app/ui/AsyncSurface.kt` (AsyncSurface@53; ColdLoad@98; SkeletonBar@131; DelayedRefresh@137; Notice@145); WU-010 `apps/web/src/ui/RecordValues.tsx` (ConfirmedAt@17; CopyValue@22); AK-086 `apps/android/app/src/main/java/de/madrasty/app/ui/RecordValues.kt` (ConfirmedAt@56; CopyValue@65)
- Test destinations: web: `qa/web/ui-native-v2-states.spec.ts`; android: `apps/android/app/src/nativeQaAndroidTest/java/de/madrasty/app/qa/NativeV2JourneyTest.kt`
- Evidence: candidate SHA + fixture ID + actual assertion result or reviewer checklist; failure trace / screenshot when failing
- Additional consumer file IDs: AK-049, AK-081, AK-084, WF-007, WF-013, WF-023, WF-042, WF-056, WU-003, WU-004, WU-013
- Consumer-specific trace assertions: L17: Payment/attendance/grade/publication/profile confirmed-only feedback at D11 placement. | P1-19: One primary modal, top-only close, snackbar does not cover CTA/composer; critical persistent. | P1-32: Simple ~3s, actionable >=8s plus accessible extension, critical persistent and unobscured. | 28 Peak-end rule: Confirmed operation feedback in defined location; no false success.

### UI-T05-06 — Feedback deduplication and scope clear
Kind: R; applicable platform profiles: WI, WA, WD, A; status: SPECIFIED_NOT_RUN.
- Preconditions: Two identical noncritical confirmations and pending account switch
- Steps: Trigger duplicate feedback, switch scope
- Expected: One noncritical notice at a time, duplicate coalesced; old scope notice cleared
- Failure: Toast stack hides controls or old account success remains visible
- Applicability: Only actual supported consumer and condition; use device/variant requirements in freeze catalog. W is real web, A actual Compose, I installed iPhone; no engine-as-device claim.
- Files: WU-013 `apps/web/src/ui/Shell.tsx` (SchoolHeader@32; SchoolShell@55; ScopedShell@75; ScopeSheet@382); AK-064 `apps/android/app/src/main/java/de/madrasty/app/identity/SchoolWorkspace.kt` (SchoolWorkspace@329; SchoolWorkspaceContent@342; SchoolTabs@589; FamilyWorkspace@675; SchoolManagement@686; SettingsGroup@730; OpenPage@755; SchoolNavigation@187; workspaceTabOwner; WorkspacePage dispatch@466–581); WU-004 `apps/web/src/ui/AsyncSurface.tsx` (AsyncSurface@20; ColdLoad@52; DelayedStatus@75; Forbidden@84; Retry@94); AK-081 `apps/android/app/src/main/java/de/madrasty/app/ui/AsyncSurface.kt` (AsyncSurface@53; ColdLoad@98; SkeletonBar@131; DelayedRefresh@137; Notice@145)
- Test destinations: web: `qa/web/ui-native-v2-states.spec.ts`; android: `apps/android/app/src/nativeQaAndroidTest/java/de/madrasty/app/qa/NativeV2JourneyTest.kt`
- Evidence: candidate SHA + fixture ID + actual assertion result or reviewer checklist; failure trace / screenshot when failing
- Additional consumer file IDs: AK-081, AK-084, WU-003, WU-004, WU-013
- Consumer-specific trace assertions: P1-19: One primary modal, top-only close, snackbar does not cover CTA/composer; critical persistent.

### UI-T09-01 — Fast cold load no placeholder
Kind: R; applicable platform profiles: WI, WA, WD, A; status: SPECIFIED_NOT_RUN.
- Preconditions: Controlled request resolved at100ms after pending start; actual real screen
- Steps: Start cold load and release data before180ms
- Expected: No skeleton flash, ready content renders immediately, shell remains stable
- Failure: Always show skeleton regardless of fast completion
- Applicability: Only actual supported consumer and condition; use device/variant requirements in freeze catalog. W is real web, A actual Compose, I installed iPhone; no engine-as-device claim.
- Files: WU-004 `apps/web/src/ui/AsyncSurface.tsx` (AsyncSurface@20; ColdLoad@52; DelayedStatus@75; Forbidden@84; Retry@94); AK-081 `apps/android/app/src/main/java/de/madrasty/app/ui/AsyncSurface.kt` (AsyncSurface@53; ColdLoad@98; SkeletonBar@131; DelayedRefresh@137; Notice@145)
- Test destinations: web: `qa/web/ui-native-v2-states.spec.ts`; android: `apps/android/app/src/nativeQaAndroidTest/java/de/madrasty/app/qa/NativeV2JourneyTest.kt`
- Evidence: candidate SHA + fixture ID + actual assertion result or reviewer checklist; failure trace / screenshot when failing; rendered geometry/semantics and annotated capture for visual assertions
- Additional consumer file IDs: AK-081, WR-019, WU-004
- Consumer-specific trace assertions: L01: Held route and leaf load show one contextual placeholder; generic only when unknown; shell stable. | L18: Controlled completion before180 none; pending at180 contextual, at2500 localized slow; completion wins same tick and next committed render is real content. | P1-30: Fast response no flash; no imposed minimum skeleton dwell; ready immediately.

### UI-T09-02 — Held load threshold and immediate settle
Kind: R; applicable platform profiles: WI, WA, WD, A; status: SPECIFIED_NOT_RUN.
- Preconditions: Controlled pending clock and held actual data
- Steps: Hold actual async response; flush controlled clock/render at179/181ms and2499/2501ms; release before, at and after thresholds separately; observe next committed render.
- Expected: Pending inclusive at180 matching skeleton, at2500 localized slow status; same-tick completion wins; no minimum dwell or delayed real content; no stale screen after next commit.
- Failure: Flash placeholder before180, introduce minimum dwell, fake timeout or show stale data.
- Applicability: Only actual supported consumer and condition; use device/variant requirements in freeze catalog. W is real web, A actual Compose, I installed iPhone; no engine-as-device claim.
- Files: WU-004 `apps/web/src/ui/AsyncSurface.tsx` (AsyncSurface@20; ColdLoad@52; DelayedStatus@75; Forbidden@84; Retry@94); AK-081 `apps/android/app/src/main/java/de/madrasty/app/ui/AsyncSurface.kt` (AsyncSurface@53; ColdLoad@98; SkeletonBar@131; DelayedRefresh@137; Notice@145)
- Test destinations: web: `qa/web/ui-native-v2-states.spec.ts`; android: `apps/android/app/src/nativeQaAndroidTest/java/de/madrasty/app/qa/NativeV2JourneyTest.kt`
- Evidence: candidate SHA + fixture ID + actual assertion result or reviewer checklist; failure trace / screenshot when failing; rendered geometry/semantics and annotated capture for visual assertions
- Additional consumer file IDs: AK-076, AK-081, WF-042, WF-068, WR-019, WU-004, WU-012
- Consumer-specific trace assertions: L01: Held route and leaf load show one contextual placeholder; generic only when unknown; shell stable. | L18: Controlled completion before180 none; pending at180 contextual, at2500 localized slow; completion wins same tick and next committed render is real content. | P1-30: Fast response no flash; no imposed minimum skeleton dwell; ready immediately. | 20 Labor illusion: Reject fake labor/progress, use real stage/indeterminate; no artificial delay. | 22 Anticipation: Immediate press/pending feedback with real request, no synthetic success.

### UI-T09-03 — Home and task skeleton shape
Kind: R; applicable platform profiles: WI, WA, WD, A; status: SPECIFIED_NOT_RUN.
- Preconditions: Hold actual home/queue/class region request using isolated fixture
- Steps: Capture shell and loading then ready
- Expected: Hero/summary/actions or task/class rows match region; no double route and leaf skeleton; no fabricated requests
- Failure: Generic three-line placeholder for all known regions or duplicate skeleton
- Applicability: Only actual supported consumer and condition; use device/variant requirements in freeze catalog. W is real web, A actual Compose, I installed iPhone; no engine-as-device claim.
- Files: WF-073 `apps/web/src/features/school/SchoolHome.tsx` (SchoolHome@32; TeacherHome@49; GuardianHome@72; TodayLessons@98); AK-077 `apps/android/app/src/main/java/de/madrasty/app/school/SchoolHomeScreen.kt` (SchoolHomeScreen@91; AdminHome@136; DashboardPanel@287; DashboardValue@293; AdminTasksScreen@301; TeacherHome@339; GuardianHome@371; HomeSchedule@393; HomeLesson@430; SchoolWorkQueueScreen@446; HomeUpdates@513); WF-077 `apps/web/src/features/school/WorkQueues.tsx` (SchoolUpdates@47; AdminWork@70; WorkQueue@186); WF-060 `apps/web/src/features/school/AdminTeachingOverview.tsx` (AdminTeachingOverview@37)
- Test destinations: web: `qa/web/ui-native-v2-states.spec.ts`; android: `apps/android/app/src/nativeQaAndroidTest/java/de/madrasty/app/qa/NativeV2JourneyTest.kt`
- Evidence: candidate SHA + fixture ID + actual assertion result or reviewer checklist; failure trace / screenshot when failing; rendered geometry/semantics and annotated capture for visual assertions
- Additional consumer file IDs: AK-004, AK-077, AK-081, WF-059, WF-060, WF-073, WF-077, WU-004
- Consumer-specific trace assertions: L02: Home cold pending hero/metric/action silhouette matches actual layout. | L03: Hold existing upcoming event/queue data; row skeleton only if pending branch exists, no new query. | L04: AdminTeachingOverview and class monitor actual list pending has class/roster skeleton. | 23 Skeleton screens: Contextual actual pending regions, no generic repeated or fabricated request.

### UI-T09-04 — Identity and roster skeleton shape
Kind: R; applicable platform profiles: WI, WA, WD, A; status: SPECIFIED_NOT_RUN.
- Preconditions: Hold actual identity list/roster initial response
- Steps: Capture pending and ready, compare leading avatar/control and row geometry
- Expected: Identity avatar/name rows or roster/status/score silhouettes match eventual layout; noninteractive placeholders; no draft destruction
- Failure: Show editable fake scores or generic card with unrelated geometry
- Applicability: Only actual supported consumer and condition; use device/variant requirements in freeze catalog. W is real web, A actual Compose, I installed iPhone; no engine-as-device claim.
- Files: WF-066 `apps/web/src/features/school/Families.tsx` (Families@88; RecordPicker@138; RecordEditor@163; ProfileForm@201; Relationships@262; Children@327; ChildDetail@349); AK-073 `apps/android/app/src/main/java/de/madrasty/app/school/FamiliesScreen.kt` (FamiliesScreen@59; RecordPicker@102; FamilyRecord@154; ProfileForm@194; RelationshipEditor@235; ChildrenScreen@321; GuardianChildDirectory@399; ChildActionGroup@406); WF-076 `apps/web/src/features/school/StaffWorkspace.tsx` (StaffWorkspace@40); WF-013 `apps/web/src/features/attendance/DailySheet.tsx` (DailyAttendance@54; Pending@134; Sheet@182); WF-007 `apps/web/src/features/academics/Gradebook.tsx` (Gradebook@34; GradeSheet@107; IndividualGrade@198); AK-010 `apps/android/app/src/main/java/de/madrasty/app/academics/GradebookScreen.kt` (GradebookScreen@54; GradingInbox@92; GradeRoster@124; TeacherGradeIdentity@227; GradeIndividually@243; GradeHistory@296; GradedCount@334)
- Test destinations: web: `qa/web/ui-native-v2-states.spec.ts`; android: `apps/android/app/src/nativeQaAndroidTest/java/de/madrasty/app/qa/NativeV2JourneyTest.kt`
- Evidence: candidate SHA + fixture ID + actual assertion result or reviewer checklist; failure trace / screenshot when failing; rendered geometry/semantics and annotated capture for visual assertions
- Additional consumer file IDs: AK-007, AK-009, AK-010, AK-011, AK-019, AK-073, AK-081, WF-004, WF-006, WF-007, WF-008, WF-013, WF-066, WF-067, WU-004
- Consumer-specific trace assertions: L08: Families/group identity list avatar rows, profile identity/facts; hold only actual pending. | L10: DailySheet roster and status placeholder, no editable fake values or draft overwrite. | L11: GradeSheet cold roster+score placeholder; refresh cannot erase entered score. | L13: Homework/exams/evaluations existing pending groups use matched list/detail shapes. | 23 Skeleton screens: Contextual actual pending regions, no generic repeated or fabricated request.

### UI-T09-05 — Finance and record detail skeleton shape
Kind: R; applicable platform profiles: WI, WA, WD, A; status: SPECIFIED_NOT_RUN.
- Preconditions: Hold existing summary/list/detail response separately
- Steps: Inspect pending region and release real data
- Expected: Balance/metrics/existing chart or record group silhouette; no fake amounts; no new request
- Failure: Show placeholder numeric balance 0 or invent a chart/request
- Applicability: Only actual supported consumer and condition; use device/variant requirements in freeze catalog. W is real web, A actual Compose, I installed iPhone; no engine-as-device claim.
- Files: WF-035 `apps/web/src/features/finance/FinanceOverview.tsx` (FinanceOverview@10); AK-043 `apps/android/app/src/main/java/de/madrasty/app/finance/FinanceReports.kt` (FinanceReports@57; ReportForm@131; ReportResults@160; ReportTotals@186; ReportLine@210; ExportStatement@243); WF-037 `apps/web/src/features/finance/InvoiceDetails.tsx` (InvoiceDetails@25; GuardianInvoiceDocument@123; InvoiceCorrection@164); AK-044 `apps/android/app/src/main/java/de/madrasty/app/finance/InvoiceDetails.kt` (InvoiceDetails@54; InvoiceList@77; InvoiceDocument@129; InvoiceSectionHeading@214; InvoiceValueRow@219; InvoiceIdentityRow@227; InvoiceCorrectionPanel@240); WF-040 `apps/web/src/features/finance/ReceiptDetails.tsx` (ReceiptDetails@16; ReceiptActions@66; RefundSection@157; RefundForm@165)
- Test destinations: web: `qa/web/ui-native-v2-states.spec.ts`; android: `apps/android/app/src/nativeQaAndroidTest/java/de/madrasty/app/qa/NativeV2JourneyTest.kt`
- Evidence: candidate SHA + fixture ID + actual assertion result or reviewer checklist; failure trace / screenshot when failing; rendered geometry/semantics and annotated capture for visual assertions
- Additional consumer file IDs: AK-043, AK-044, AK-081, WF-035, WF-036, WF-037, WU-004
- Consumer-specific trace assertions: L06: Actual finance overview/report balance+metrics/existing plot skeleton; no fake amounts. | L07: Invoice detail cold region balance+facts placeholders, existing data retained on refresh. | 23 Skeleton screens: Contextual actual pending regions, no generic repeated or fabricated request.

### UI-T09-06 — Calendar and communication skeleton shape
Kind: R; applicable platform profiles: WI, WA, WD, A; status: SPECIFIED_NOT_RUN.
- Preconditions: Hold actual agenda/week/inbox/thread response
- Steps: Capture appropriate loading variants and ready state
- Expected: Calendar grid/agenda, week/lesson, avatar preview, bubble placeholders; composer stays stable
- Failure: Generic list skeleton for chat or calendar; composer shifts unnecessarily
- Applicability: Only actual supported consumer and condition; use device/variant requirements in freeze catalog. W is real web, A actual Compose, I installed iPhone; no engine-as-device claim.
- Files: WF-061 `apps/web/src/features/school/Calendar.tsx` (SchoolCalendar@171; Modal@149; WeekSelector@159; Notice@143); WF-023 `apps/web/src/features/comms/SchoolPublishing.tsx` (SchoolPublishing@77; CalendarPublishing@83; PublishingWithOptions@103; PublishingPanel@108; MonthPicker@203; ContentCard@238; EventDate@249; PublishingEditor@256); AK-080 `apps/android/app/src/main/java/de/madrasty/app/school/TimetableScreen.kt` (TimetableScreen@57; WeekRows@179); WF-026 `apps/web/src/features/comms/ThreadInbox.tsx` (ThreadInbox@32; ThreadRow@116; ContactProfile@141); WF-018 `apps/web/src/features/comms/Conversation.tsx` (Conversation@44; Timeline@211); AK-025 `apps/android/app/src/main/java/de/madrasty/app/comms/Conversation.kt` (Conversation@111; ChatSendAction@300; MessageTimeline@310; ChatMessageItem@442; CommunicationBubble@518; ChatReactions@531; SharedChatMediaDialog@585)
- Test destinations: web: `qa/web/ui-native-v2-states.spec.ts`; android: `apps/android/app/src/nativeQaAndroidTest/java/de/madrasty/app/qa/NativeV2JourneyTest.kt`
- Evidence: candidate SHA + fixture ID + actual assertion result or reviewer checklist; failure trace / screenshot when failing; rendered geometry/semantics and annotated capture for visual assertions
- Additional consumer file IDs: AK-025, AK-071, AK-081, WF-018, WF-061, WU-004
- Consumer-specific trace assertions: L05: Held calendar grid/agenda regions match final date layout; no invented dates. | L09: Chat initial timeline bubble silhouette, warm refresh preserves older anchor. | 23 Skeleton screens: Contextual actual pending regions, no generic repeated or fabricated request.

### UI-T09-07 — Refresh with existing valid data
Kind: R; applicable platform profiles: WI, WA, WD, A; status: SPECIFIED_NOT_RUN.
- Preconditions: Populated list with known scroll anchor; hold reload, then success/failure
- Steps: Trigger existing refresh and inspect data before release
- Expected: Authorized old data remains visible, indicator does not move anchor, failure retains permitted data with warning
- Failure: Replace existing data with cold skeleton or jump scroll
- Applicability: Only actual supported consumer and condition; use device/variant requirements in freeze catalog. W is real web, A actual Compose, I installed iPhone; no engine-as-device claim.
- Files: WU-004 `apps/web/src/ui/AsyncSurface.tsx` (AsyncSurface@20; ColdLoad@52; DelayedStatus@75; Forbidden@84; Retry@94); AK-081 `apps/android/app/src/main/java/de/madrasty/app/ui/AsyncSurface.kt` (AsyncSurface@53; ColdLoad@98; SkeletonBar@131; DelayedRefresh@137; Notice@145); WU-009 `apps/web/src/ui/PullToRefresh.tsx` (usePullToRefresh@12; PullRefreshIndicator@60; PullToRefresh@68); AK-077 `apps/android/app/src/main/java/de/madrasty/app/school/SchoolHomeScreen.kt` (SchoolHomeScreen@91; AdminHome@136; DashboardPanel@287; DashboardValue@293; AdminTasksScreen@301; TeacherHome@339; GuardianHome@371; HomeSchedule@393; HomeLesson@430; SchoolWorkQueueScreen@446; HomeUpdates@513)
- Test destinations: web: `qa/web/ui-native-v2-states.spec.ts`; android: `apps/android/app/src/nativeQaAndroidTest/java/de/madrasty/app/qa/NativeV2JourneyTest.kt`
- Evidence: candidate SHA + fixture ID + actual assertion result or reviewer checklist; failure trace / screenshot when failing; rendered geometry/semantics and annotated capture for visual assertions
- Additional consumer file IDs: AK-025, AK-035, AK-064, AK-081, AK-088, WF-013, WF-018, WF-026, WU-004, WU-009, WU-013
- Consumer-specific trace assertions: L15: Refreshing old permitted content remains; indicator geometry preserves anchor and one request. | N10: Web clean lists with actual reload only, one refresh request, no draft/IME conflict. | N11: Android native refresh one owner in applicable clean screen, no nested refresh. | R15: Preserve scroll/focus and chat anchor on refresh/insert/return; no layout jump. | P1-27: Eligible clean existing reload once, no native/custom duplicate; G6 unsupported fallback. | 26 Change blindness: Only changed visible item moves; preserve existing anchor and data on update.

### UI-T09-08 — Empty versus filtered empty
Kind: R; applicable platform profiles: WI, WA, WD, A; status: SPECIFIED_NOT_RUN.
- Preconditions: True empty fixture and nonempty fixture with query yielding zero
- Steps: Open and apply filter; clear through existing action
- Expected: Localized true empty distinct from filtered empty; existing valid recovery only; no invented create action
- Failure: Offer unauthorized action or call empty result an error
- Applicability: Only actual supported consumer and condition; use device/variant requirements in freeze catalog. W is real web, A actual Compose, I installed iPhone; no engine-as-device claim.
- Files: WF-051 `apps/web/src/features/identity/ContactDirectory.tsx` (ContactDirectory@45; DirectoryCard@213); AK-056 `apps/android/app/src/main/java/de/madrasty/app/identity/DirectoryScreen.kt` (DirectoryScreen@74; DirectoryResults@111; ContactAvatar@249; DirectoryDetail@263); WF-008 `apps/web/src/features/academics/Homework.tsx` (Homework@36; StaffHomework@57; WorkList@81; HomeworkDetails@120; HomeworkForm@153); AK-011 `apps/android/app/src/main/java/de/madrasty/app/academics/HomeworkScreen.kt` (HomeworkScreen@58; FamilyHomework@83; StaffHomework@99; HomeworkList@126; HomeworkDetails@187; FamilyHomeworkResult@218; HomeworkForm@233); WF-031 `apps/web/src/features/finance/FamilyFinance.tsx` (Balances@15; FamilyFinance@24)
- Test destinations: web: `qa/web/ui-native-v2-states.spec.ts`; android: `apps/android/app/src/nativeQaAndroidTest/java/de/madrasty/app/qa/NativeV2JourneyTest.kt`
- Evidence: candidate SHA + fixture ID + actual assertion result or reviewer checklist; failure trace / screenshot when failing; rendered geometry/semantics and annotated capture for visual assertions
- Additional consumer file IDs: AK-081, WU-004
- Consumer-specific trace assertions: L16: Distinguish empty dataset and no filter match; existing recovery action only.

### UI-T09-09 — Network failure and retry
Kind: P; applicable platform profiles: WI, WA, WD, A; status: SPECIFIED_NOT_RUN.
- Preconditions: Cold network rejection and separately stale authorized data
- Steps: Trigger real existing error and retry once
- Expected: Cold error surface plus existing retry; stale data remains with inline warning; no endless loading or fake success
- Failure: Hide data on recoverable refresh error or retry twice
- Applicability: Only actual supported consumer and condition; use device/variant requirements in freeze catalog. W is real web, A actual Compose, I installed iPhone; no engine-as-device claim.
- Files: WU-004 `apps/web/src/ui/AsyncSurface.tsx` (AsyncSurface@20; ColdLoad@52; DelayedStatus@75; Forbidden@84; Retry@94); AK-081 `apps/android/app/src/main/java/de/madrasty/app/ui/AsyncSurface.kt` (AsyncSurface@53; ColdLoad@98; SkeletonBar@131; DelayedRefresh@137; Notice@145); WF-036 `apps/web/src/features/finance/FinanceReports.tsx` (FinanceReports@54; ReportBody@109; StatementLine@190); AK-043 `apps/android/app/src/main/java/de/madrasty/app/finance/FinanceReports.kt` (FinanceReports@57; ReportForm@131; ReportResults@160; ReportTotals@186; ReportLine@210; ExportStatement@243)
- Test destinations: web: `qa/web/ui-native-v2-states.spec.ts`; android: `apps/android/app/src/nativeQaAndroidTest/java/de/madrasty/app/qa/NativeV2JourneyTest.kt`
- Evidence: candidate SHA + fixture ID + actual assertion result or reviewer checklist; failure trace / screenshot when failing; rendered geometry/semantics and annotated capture for visual assertions; baseline result and candidate result; isolated domain boundary evidence if mutation involved
- Additional consumer file IDs: AK-021, AK-069, AK-081, AK-084, CS-006, CS-010, WF-020, WU-004
- Consumer-specific trace assertions: F12: Field errors and general errors localized; focus first known invalid, retain values. | P1-33: Distinct network/error-with-data/offline/conflict/forbidden/expired/media denial; safe recovery only.

### UI-T09-10 — Offline draft, conflict and recovery
Kind: P; applicable platform profiles: WI, WA, WD, A; status: SPECIFIED_NOT_RUN.
- Preconditions: Authorized cached synthetic attendance, offline edit, reconnect with conflict fixture
- Steps: Go offline; edit according to current policy; reconnect and resolve existing conflict
- Expected: Persistent offline/stale state, current lock/draft/sync behavior preserved, no silent overwrite or fake fresh data
- Failure: Clear offline draft or auto-overwrite conflicting record
- Applicability: Only actual supported consumer and condition; use device/variant requirements in freeze catalog. W is real web, A actual Compose, I installed iPhone; no engine-as-device claim.
- Files: WF-012 `apps/web/src/features/attendance/CachedAttendance.tsx` (CachedAttendance@15); AK-021 `apps/android/app/src/main/java/de/madrasty/app/attendance/OfflineAttendanceScreen.kt` (OfflineAttendanceScreen@53; CachedAttendanceEditor@148); OF-002 `apps/web/public/offline/attendance.html` (attendance offline document/entry); OF-004 `apps/web/public/offline/connection.html` (offline connection document)
- Test destinations: web: `qa/web/ui-native-v2-states.spec.ts`; android: `apps/android/app/src/nativeQaAndroidTest/java/de/madrasty/app/qa/NativeV2JourneyTest.kt`
- Evidence: candidate SHA + fixture ID + actual assertion result or reviewer checklist; failure trace / screenshot when failing; rendered geometry/semantics and annotated capture for visual assertions; baseline result and candidate result; isolated domain boundary evidence if mutation involved
- Additional consumer file IDs: AK-021, AK-069, AK-081, WF-020, WU-004
- Consumer-specific trace assertions: P1-33: Distinct network/error-with-data/offline/conflict/forbidden/expired/media denial; safe recovery only.

### UI-T09-11 — Forbidden/expired scope state
Kind: P; applicable platform profiles: WI, WA, WD, A; status: SPECIFIED_NOT_RUN.
- Preconditions: Permission revoked or expired session while data request pending
- Steps: Release forbidden/session response then try old route
- Expected: Protected content removed, existing safe recovery; no stale data painted or generic success
- Failure: Keep old protected record visible under expired session
- Applicability: Only actual supported consumer and condition; use device/variant requirements in freeze catalog. W is real web, A actual Compose, I installed iPhone; no engine-as-device claim.
- Files: WU-004 `apps/web/src/ui/AsyncSurface.tsx` (AsyncSurface@20; ColdLoad@52; DelayedStatus@75; Forbidden@84; Retry@94); AK-081 `apps/android/app/src/main/java/de/madrasty/app/ui/AsyncSurface.kt` (AsyncSurface@53; ColdLoad@98; SkeletonBar@131; DelayedRefresh@137; Notice@145); WU-013 `apps/web/src/ui/Shell.tsx` (SchoolHeader@32; SchoolShell@55; ScopedShell@75; ScopeSheet@382); AK-064 `apps/android/app/src/main/java/de/madrasty/app/identity/SchoolWorkspace.kt` (SchoolWorkspace@329; SchoolWorkspaceContent@342; SchoolTabs@589; FamilyWorkspace@675; SchoolManagement@686; SettingsGroup@730; OpenPage@755; SchoolNavigation@187; workspaceTabOwner; WorkspacePage dispatch@466–581)
- Test destinations: web: `qa/web/ui-native-v2-states.spec.ts`; android: `apps/android/app/src/nativeQaAndroidTest/java/de/madrasty/app/qa/NativeV2JourneyTest.kt`
- Evidence: candidate SHA + fixture ID + actual assertion result or reviewer checklist; failure trace / screenshot when failing; rendered geometry/semantics and annotated capture for visual assertions; baseline result and candidate result; isolated domain boundary evidence if mutation involved
- Additional consumer file IDs: AK-021, AK-030, AK-064, AK-069, AK-081, WF-020, WF-061, WU-003, WU-004, WU-013
- Consumer-specific trace assertions: P0-04: Dirty/recording/upload/pending overlay cannot silently discard; expired session hides protected view immediately. | P1-33: Distinct network/error-with-data/offline/conflict/forbidden/expired/media denial; safe recovery only.

### UI-T09-12 — Import and upload actual progress
Kind: R; applicable platform profiles: WI, WA, WD, A; status: SPECIFIED_NOT_RUN.
- Preconditions: Existing import stages and media upload with known/unknown total variants
- Steps: Hold stages, deliver actual progress, fail and retry as supported
- Expected: Actual stage name/progress, determinate only for known total, otherwise indeterminate; no fake percentage
- Failure: Fake progress reaches100 before completion
- Applicability: Only actual supported consumer and condition; use device/variant requirements in freeze catalog. W is real web, A actual Compose, I installed iPhone; no engine-as-device claim.
- Files: WF-068 `apps/web/src/features/school/FamilyImport.tsx` (FamilyImport@79; ImportRow@277); AK-076 `apps/android/app/src/main/java/de/madrasty/app/school/ImportScreen.kt` (ImportScreen@67; RowDecision@249); WF-020 `apps/web/src/features/comms/MediaComposer.tsx` (MediaComposer@54); AK-027 `apps/android/app/src/main/java/de/madrasty/app/comms/MediaComposer.kt` (MediaComposer@91; PrivateChatMedia@277; ChatMediaPreview@304; VoicePreview@327)
- Test destinations: web: `qa/web/ui-native-v2-states.spec.ts`; android: `apps/android/app/src/nativeQaAndroidTest/java/de/madrasty/app/qa/NativeV2JourneyTest.kt`
- Evidence: candidate SHA + fixture ID + actual assertion result or reviewer checklist; failure trace / screenshot when failing; rendered geometry/semantics and annotated capture for visual assertions
- Additional consumer file IDs: AK-027, AK-076, WF-020, WF-068, WU-004
- Consumer-specific trace assertions: L14: Import actual stage label; determinate only known real total, never invented percent. | F10: Actual import/media file picker and restrictions; no invented upload status. | 20 Labor illusion: Reject fake labor/progress, use real stage/indeterminate; no artificial delay.

### UI-T09-14 — Profile cold-load and stale identity
Kind: R; applicable platform profiles: WI, WA, WD, A; status: SPECIFIED_NOT_RUN.
- Preconditions: Real profile cold async branch if exposed; synthetic current profile with delayed image, held response; existing warm profile/edit.
- Steps: Hold actual initial read for >180ms, inspect reserved identity region, release; refresh warm authorized profile; switch scope during old held response.
- Expected: Avatar80 header and grouped facts placeholder matches eventual profile only at real cold branch; no fake name/value or new fetch; warm data retained where authorized; never previous identity after scope change. Synchronous branch recorded N/A, not fabricated.
- Failure: Generic bars only, edit replaced by cold skeleton, or stale old profile paints.
- Applicability: Only actual supported consumer and condition; use device/variant requirements in freeze catalog. W is real web, A actual Compose, I installed iPhone; no engine-as-device claim.
- Files: WF-056 `apps/web/src/features/identity/ProfileEditor.tsx` (ProfileEditor@21); AK-062 `apps/android/app/src/main/java/de/madrasty/app/identity/ProfileScreen.kt` (ProfileGreeting@55; ProfileScreen@85; ProfileValue@213; ProfileDate@224; ProfileEditLayout@241; PersonalProfileForm@255; ChildProfileForm@275); WU-004 `apps/web/src/ui/AsyncSurface.tsx` (AsyncSurface@20; ColdLoad@52; DelayedStatus@75; Forbidden@84; Retry@94); AK-081 `apps/android/app/src/main/java/de/madrasty/app/ui/AsyncSurface.kt` (AsyncSurface@53; ColdLoad@98; SkeletonBar@131; DelayedRefresh@137; Notice@145)
- Test destinations: web: `qa/web/ui-native-v2-states.spec.ts`; android: `apps/android/app/src/nativeQaAndroidTest/java/de/madrasty/app/qa/NativeV2JourneyTest.kt`
- Evidence: candidate SHA + fixture ID + actual assertion result; Cold/ready bounding captures, request count, identity and draft observations.
- Additional consumer file IDs: AK-062, AK-073, AK-081, WF-025, WF-028, WF-029, WF-032, WF-056, WF-066, WF-067, WF-068, WU-004
- Consumer-specific trace assertions: L08: Families/group identity list avatar rows, profile identity/facts; hold only actual pending. | L12: Profile real cold header avatar80 + grouped facts; no new fetch or old identity paint. | P1-31: Every actual async branch including settings/profile registered or explicit synchronous N/A; no invented query. | 23 Skeleton screens: Contextual actual pending regions, no generic repeated or fabricated request.


## B07 — Calendar, timetable and dense UI
Date/roster/finance integration; preserve model and edit behavior.

Required consumer rechecks: UI-T08-09, UI-T08-17, UI-T06-01, UI-T02-01, UI-T02-11, UI-T09-04, UI-T09-06. Rechecks are instances, not new case IDs.

### UI-T02-07 — Week-strip and segmented density
Kind: R; applicable platform profiles: WI, WA, WD, A; status: SPECIFIED_NOT_RUN.
- Preconditions: Narrow and wide viewport with seven days and fee segments
- Steps: Measure day/segment bounds and select last item via scroll if needed
- Expected: Week target 44/48, min 56 high, gap4; segmented 44/48 min, related gap8 or documented connected exception; all reachable
- Failure: Compress day targets to 42 or clip last fee tab
- Applicability: Only actual supported consumer and condition; use device/variant requirements in freeze catalog. W is real web, A actual Compose, I installed iPhone; no engine-as-device claim.
- Files: WF-078 `apps/web/src/features/school/timetable/Timetable.tsx` (Timetable@33; WeekRows@158); CS-011 `apps/web/src/features/school/timetable/Timetable.module.css` (.dayOption; .dayStrip; .weekControls; .lesson; .dayGroups); AK-080 `apps/android/app/src/main/java/de/madrasty/app/school/TimetableScreen.kt` (TimetableScreen@57; WeekRows@179); WF-032 `apps/web/src/features/finance/FeeSettings.tsx` (FeeSettings@20; SettingsForm@26; PayerForm@88)
- Test destinations: web: `qa/web/ui-native-v2-contract.spec.ts`; android: `apps/android/app/src/androidTest/java/de/madrasty/app/school/NativeV2ContractTest.kt`
- Evidence: candidate SHA + fixture ID + actual assertion result or reviewer checklist; failure trace / screenshot when failing; rendered geometry/semantics and annotated capture for visual assertions
- Additional consumer file IDs: AK-080, AK-084, CS-003, CS-006, CS-009, CS-010, CS-011, WF-032, WF-034, WF-078
- Consumer-specific trace assertions: T11: Timetable day target44/48, 56 height; narrow strip scroll, not compressed. | T14: Fee tabs retain current selected destination, gap8 or connected documented exception; scroll if narrow. | A07: WeekRows effective native bounds, min width48, height56, gap4; use scroll at <360 inner. | P1-05: Related8, independent12, documented connected/dense exceptions without overlap.

### UI-T06-08 — Dense editable roster stable identity
Kind: R; applicable platform profiles: WI, WA, WD, A; status: SPECIFIED_NOT_RUN.
- Preconditions: Large synthetic roster, one focused edited row, held refresh or list update
- Steps: Edit score/status, scroll and trigger permitted update/reorder
- Expected: Stable record identity and edited value, no keyboard loss or row swapping, no hidden student/score
- Failure: Use positional keys and attach edit to different pupil
- Applicability: Only actual supported consumer and condition; use device/variant requirements in freeze catalog. W is real web, A actual Compose, I installed iPhone; no engine-as-device claim.
- Files: WF-007 `apps/web/src/features/academics/Gradebook.tsx` (Gradebook@34; GradeSheet@107; IndividualGrade@198); AK-010 `apps/android/app/src/main/java/de/madrasty/app/academics/GradebookScreen.kt` (GradebookScreen@54; GradingInbox@92; GradeRoster@124; TeacherGradeIdentity@227; GradeIndividually@243; GradeHistory@296; GradedCount@334); WF-013 `apps/web/src/features/attendance/DailySheet.tsx` (DailyAttendance@54; Pending@134; Sheet@182); AK-019 `apps/android/app/src/main/java/de/madrasty/app/attendance/DailySheetScreen.kt` (DailySheetScreen@72; ActiveSheet@157; AttendanceStatus@397; AttendanceConfirmationDialog@410)
- Test destinations: web: `qa/web/ui-native-v2-states.spec.ts`; android: `apps/android/app/src/nativeQaAndroidTest/java/de/madrasty/app/qa/NativeV2JourneyTest.kt`
- Evidence: candidate SHA + fixture ID + actual assertion result or reviewer checklist; failure trace / screenshot when failing
- Additional consumer file IDs: AK-010, AK-064, CS-003, CS-004, CS-005, WF-007, WF-013, WF-042, WF-056, WU-013
- Consumer-specific trace assertions: A11: Measure chat/attendance/gradebook action groups; independent12, related8, only documented dense exception. | L11: GradeSheet cold roster+score placeholder; refresh cannot erase entered score. | P0-01: Dirty/pending/recording/upload/tab/reselect/back/role exit uses existing guard before commit; cancel retains draft; no new persistent data.

### UI-T06-10 — Financial and import task action preservation
Kind: P; applicable platform profiles: WI, WA, WD, A; status: SPECIFIED_NOT_RUN.
- Preconditions: Isolated invoice issuance, refund/reversal and import review fixtures
- Steps: Use existing confirm/cancel steps and compare pre/post domain outcome
- Expected: Same allowed operations and validation, exactly existing request payload/effect; action hierarchy does not remove existing controls
- Failure: Hide refund action or change issue calculation
- Applicability: Only actual supported consumer and condition; use device/variant requirements in freeze catalog. W is real web, A actual Compose, I installed iPhone; no engine-as-device claim.
- Files: WF-038 `apps/web/src/features/finance/IssueInvoices.tsx` (IssueInvoices@22; InvoiceIssuer@30; InlinePayerEditor@143; PayerFields@147); AK-046 `apps/android/app/src/main/java/de/madrasty/app/finance/IssueInvoices.kt` (IssueInvoices@34; InvoiceIssueForm@49; InvoiceClassFilter@174; InvoiceIssueReview@188; InlineIssuePayer@218); WF-040 `apps/web/src/features/finance/ReceiptDetails.tsx` (ReceiptDetails@16; ReceiptActions@66; RefundSection@157; RefundForm@165); AK-047 `apps/android/app/src/main/java/de/madrasty/app/finance/ReceiptDetails.kt` (ReceiptDetails@35; ReceiptDocument@55; MoneyFact@120; ReceiptActions@135; AllocationEditor@185; ReversalEditor@217; ReceiptRefundPanel@244); WF-068 `apps/web/src/features/school/FamilyImport.tsx` (FamilyImport@79; ImportRow@277)
- Test destinations: web: `qa/web/ui-native-v2-states.spec.ts`; android: `apps/android/app/src/nativeQaAndroidTest/java/de/madrasty/app/qa/NativeV2JourneyTest.kt`
- Evidence: candidate SHA + fixture ID + actual assertion result or reviewer checklist; failure trace / screenshot when failing; baseline result and candidate result; isolated domain boundary evidence if mutation involved
- Additional consumer file IDs: AK-046, AK-049, AK-075, AK-076, WF-007, WF-013, WF-038, WF-042, WF-068, WF-072, WU-004
- Consumer-specific trace assertions: F14: Family wizard/import/issue invoice existing stages, no added or removed step; progress correct. | P0-03: Hold real write response and repeat action; no premature success, one logical mutation, original payload/idempotency/retry.

### UI-T10-01 — Week strip width boundaries
Kind: R; applicable platform profiles: WI, WA, WD, A; status: SPECIFIED_NOT_RUN.
- Preconditions: Measure actual inner width331/332 web and359/360 Android; no extra safe/card padding counted
- Steps: Render week and tap first/last; scroll if below threshold
- Expected: Below threshold scroll with full targets; at threshold seven fit if labels fit; min56, gap4; no overlapping target
- Failure: Compress all days below44/48 to fit
- Applicability: Only actual supported consumer and condition; use device/variant requirements in freeze catalog. W is real web, A actual Compose, I installed iPhone; no engine-as-device claim.
- Files: WF-078 `apps/web/src/features/school/timetable/Timetable.tsx` (Timetable@33; WeekRows@158); AK-080 `apps/android/app/src/main/java/de/madrasty/app/school/TimetableScreen.kt` (TimetableScreen@57; WeekRows@179); WF-061 `apps/web/src/features/school/Calendar.tsx` (SchoolCalendar@171; Modal@149; WeekSelector@159; Notice@143); AK-071 `apps/android/app/src/main/java/de/madrasty/app/school/CalendarScreen.kt` (CalendarScreen@84; SettingsForm@144; YearForm@170; DayForm@206; Field@270; Submit@276)
- Test destinations: web: `qa/web/ui-native-v2-motion.spec.ts`; android: `apps/android/app/src/nativeQaAndroidTest/java/de/madrasty/app/qa/NativeV2JourneyTest.kt`
- Evidence: candidate SHA + fixture ID + actual assertion result or reviewer checklist; failure trace / screenshot when failing; rendered geometry/semantics and annotated capture for visual assertions; timestamped gesture/frame trace or motion recording where movement is asserted
- Additional consumer file IDs: AK-080, CS-009, CS-011, WF-061, WF-078
- Consumer-specific trace assertions: T11: Timetable day target44/48, 56 height; narrow strip scroll, not compressed. | A07: WeekRows effective native bounds, min width48, height56, gap4; use scroll at <360 inner. | R03: Seven-day width measured after padding; week scroll, month documented alternate. | P1-34: Inner widths332/360 for seven week targets; month dense >=32 exception and accessible alternative. | 17 Scroll snap: Existing eligible child/week strip snaps to valid item, visible alternative.

### UI-T10-02 — Month grid dense exception and fallback
Kind: R; applicable platform profiles: WI, WA, WD, A; status: SPECIFIED_NOT_RUN.
- Preconditions: Actual cell widths >=target,32–target, and <32 or large text not fitting
- Steps: Select exact date through grid and alternate DateField; test narrow fallback
- Expected: Full nonoverlap cells, min height44/48; 32+ documented exception and full-size alternate; <32/overflow Agenda-first plus DateField
- Failure: Use tiny cells without alternate date access
- Applicability: Only actual supported consumer and condition; use device/variant requirements in freeze catalog. W is real web, A actual Compose, I installed iPhone; no engine-as-device claim.
- Files: WF-061 `apps/web/src/features/school/Calendar.tsx` (SchoolCalendar@171; Modal@149; WeekSelector@159; Notice@143); AK-071 `apps/android/app/src/main/java/de/madrasty/app/school/CalendarScreen.kt` (CalendarScreen@84; SettingsForm@144; YearForm@170; DayForm@206; Field@270; Submit@276); WF-023 `apps/web/src/features/comms/SchoolPublishing.tsx` (SchoolPublishing@77; CalendarPublishing@83; PublishingWithOptions@103; PublishingPanel@108; MonthPicker@203; ContentCard@238; EventDate@249; PublishingEditor@256); AK-033 `apps/android/app/src/main/java/de/madrasty/app/comms/SchoolPublishing.kt` (SchoolPublicationScreen@92; PublicationFeed@148; MonthGrid@233; PublicationCard@280; EventTimingLine@294; PublicationEditor@326; LocalizedFields@503; PickDate@512; PickTime@521)
- Test destinations: web: `qa/web/ui-native-v2-motion.spec.ts`; android: `apps/android/app/src/nativeQaAndroidTest/java/de/madrasty/app/qa/NativeV2JourneyTest.kt`
- Evidence: candidate SHA + fixture ID + actual assertion result or reviewer checklist; failure trace / screenshot when failing; rendered geometry/semantics and annotated capture for visual assertions; timestamped gesture/frame trace or motion recording where movement is asserted
- Additional consumer file IDs: AK-080, AK-084, CS-009, CS-011, WF-061, WF-076, WF-078
- Consumer-specific trace assertions: T05: Measure each nonoverlapping day cell; dense exception >=32 width and full-size same-date alternate; below32 agenda. | R03: Seven-day width measured after padding; week scroll, month documented alternate. | P1-34: Inner widths332/360 for seven week targets; month dense >=32 exception and accessible alternative. | 24 Fitts's law: Effective nonoverlap44/48 targets; dense date exception documented with alternative.

### UI-T10-03 — Today selected event holiday combined
Kind: R; applicable platform profiles: WI, WA, WD, A; status: SPECIFIED_NOT_RUN.
- Preconditions: Fixture where today is selected and has event/holiday flags; other dates separate
- Steps: Select today and another date; inspect colors, markers and accessible description
- Expected: Selected primary/onPrimary, distinct today indicator, actual events/holiday semantics retained together
- Failure: One state hides other meaning or aria label omits date
- Applicability: Only actual supported consumer and condition; use device/variant requirements in freeze catalog. W is real web, A actual Compose, I installed iPhone; no engine-as-device claim.
- Files: WF-061 `apps/web/src/features/school/Calendar.tsx` (SchoolCalendar@171; Modal@149; WeekSelector@159; Notice@143); AK-071 `apps/android/app/src/main/java/de/madrasty/app/school/CalendarScreen.kt` (CalendarScreen@84; SettingsForm@144; YearForm@170; DayForm@206; Field@270; Submit@276); WF-023 `apps/web/src/features/comms/SchoolPublishing.tsx` (SchoolPublishing@77; CalendarPublishing@83; PublishingWithOptions@103; PublishingPanel@108; MonthPicker@203; ContentCard@238; EventDate@249; PublishingEditor@256); AK-033 `apps/android/app/src/main/java/de/madrasty/app/comms/SchoolPublishing.kt` (SchoolPublicationScreen@92; PublicationFeed@148; MonthGrid@233; PublicationCard@280; EventTimingLine@294; PublicationEditor@326; LocalizedFields@503; PickDate@512; PickTime@521)
- Test destinations: web: `qa/web/ui-native-v2-motion.spec.ts`; android: `apps/android/app/src/nativeQaAndroidTest/java/de/madrasty/app/qa/NativeV2JourneyTest.kt`
- Evidence: candidate SHA + fixture ID + actual assertion result or reviewer checklist; failure trace / screenshot when failing; rendered geometry/semantics and annotated capture for visual assertions; timestamped gesture/frame trace or motion recording where movement is asserted
- Additional consumer file IDs: AK-033, AK-071, WF-023, WF-061
- Consumer-specific trace assertions: L05: Held calendar grid/agenda regions match final date layout; no invented dates. | P1-35: Same day selected+today+event+holiday shows independent marker/semantic status without loss.

### UI-T10-04 — Calendar arithmetic and localized dates
Kind: P; applicable platform profiles: WI, WA, WD, A; status: SPECIFIED_NOT_RUN.
- Preconditions: Known month/year edge, leap day, localized Arabic/German and current timezone fixture
- Steps: Previous/next month, pick date, Today if existing; navigate across year
- Expected: Actual existing model/date payload, week order/timezone unchanged; localized exact date
- Failure: Shift date one day or change school week start
- Applicability: Only actual supported consumer and condition; use device/variant requirements in freeze catalog. W is real web, A actual Compose, I installed iPhone; no engine-as-device claim.
- Files: WF-061 `apps/web/src/features/school/Calendar.tsx` (SchoolCalendar@171; Modal@149; WeekSelector@159; Notice@143); AK-071 `apps/android/app/src/main/java/de/madrasty/app/school/CalendarScreen.kt` (CalendarScreen@84; SettingsForm@144; YearForm@170; DayForm@206; Field@270; Submit@276); AK-085 `apps/android/app/src/main/java/de/madrasty/app/ui/PolishDateField.kt` (PolishDateField@37)
- Test destinations: web: `qa/web/ui-native-v2-motion.spec.ts`; android: `apps/android/app/src/nativeQaAndroidTest/java/de/madrasty/app/qa/NativeV2JourneyTest.kt`
- Evidence: candidate SHA + fixture ID + actual assertion result or reviewer checklist; failure trace / screenshot when failing; rendered geometry/semantics and annotated capture for visual assertions; timestamped gesture/frame trace or motion recording where movement is asserted; baseline result and candidate result; isolated domain boundary evidence if mutation involved
- Additional consumer file IDs: AK-085, WF-011, WF-033, WF-056, WF-061, WF-078
- Consumer-specific trace assertions: F01: Actual date fields keep existing serialized date/model across locale, native picker when supported.

### UI-T10-05 — Week swipe with arrow fallback
Kind: R; applicable platform profiles: WI, WA, WD, A; status: SPECIFIED_NOT_RUN.
- Preconditions: Existing week pager and selected date
- Steps: Swipe only existing week pager/header; below/at25% actual width, directional velocity799/800 with>=10 movement; RTL/cancel; verify buttons.
- Expected: One week per valid release; no global tab swipe, no date model changes, cancel no change; arrow alternative same authorized action.
- Failure: Move two weeks, allow gesture outside header, or change calendar arithmetic.
- Applicability: Only actual supported consumer and condition; use device/variant requirements in freeze catalog. W is real web, A actual Compose, I installed iPhone; no engine-as-device claim.
- Files: WF-078 `apps/web/src/features/school/timetable/Timetable.tsx` (Timetable@33; WeekRows@158); AK-080 `apps/android/app/src/main/java/de/madrasty/app/school/TimetableScreen.kt` (TimetableScreen@57; WeekRows@179)
- Test destinations: web: `qa/web/ui-native-v2-motion.spec.ts`; android: `apps/android/app/src/nativeQaAndroidTest/java/de/madrasty/app/qa/NativeV2JourneyTest.kt`
- Evidence: candidate SHA + fixture ID + actual assertion result or reviewer checklist; failure trace / screenshot when failing; rendered geometry/semantics and annotated capture for visual assertions; timestamped gesture/frame trace or motion recording where movement is asserted
- Additional consumer file IDs: AK-025, AK-035, AK-080, WF-018, WF-026, WF-034, WF-078
- Consumer-specific trace assertions: P1-25: Distance/velocity/direction thresholds; cancel no commit, no destructive action from reveal. | 4 Swipe between tabs: Only existing related pager/week swipe; unrelated global tabs do not change. | 29 Fling: Native fling or scoped velocity/settle, one action only, cancellation safe.

### UI-T10-06 — Timetable day return and lesson display
Kind: P; applicable platform profiles: WI, WA, WD, A; status: SPECIFIED_NOT_RUN.
- Preconditions: Week with lessons and empty day, long German subject; existing detail/editor path
- Steps: Select day, open existing detail and return; inspect rows and time
- Expected: Selected date/week and anchor preserved, time min76 grows as needed, names readable, empty day localized; schedule unchanged
- Failure: Reset selected day or truncate subject / change timetable data
- Applicability: Only actual supported consumer and condition; use device/variant requirements in freeze catalog. W is real web, A actual Compose, I installed iPhone; no engine-as-device claim.
- Files: WF-078 `apps/web/src/features/school/timetable/Timetable.tsx` (Timetable@33; WeekRows@158); AK-080 `apps/android/app/src/main/java/de/madrasty/app/school/TimetableScreen.kt` (TimetableScreen@57; WeekRows@179); WF-079 `apps/web/src/features/school/timetable/TimetableEditor.tsx` (TimetableEditor@32; RoomsEditor@244; RoomForm@258); AK-079 `apps/android/app/src/main/java/de/madrasty/app/school/TimetableEditor.kt` (TimetableEditor@36; RoomsEditor@264)
- Test destinations: web: `qa/web/ui-native-v2-motion.spec.ts`; android: `apps/android/app/src/nativeQaAndroidTest/java/de/madrasty/app/qa/NativeV2JourneyTest.kt`
- Evidence: candidate SHA + fixture ID + actual assertion result or reviewer checklist; failure trace / screenshot when failing; rendered geometry/semantics and annotated capture for visual assertions; timestamped gesture/frame trace or motion recording where movement is asserted; baseline result and candidate result; isolated domain boundary evidence if mutation involved
- Additional consumer file IDs: none
- Consumer-specific trace assertions: see scenario steps

### UI-T10-07 — School-year and timetable edit preservation
Kind: P; applicable platform profiles: WI, WA, WD, A; status: SPECIFIED_NOT_RUN.
- Preconditions: Existing permitted year, exception, room and timetable editor synthetic fixture
- Steps: Use existing create/edit/confirm/cancel and conflict response
- Expected: Task frame and existing actions; no change to exception/date/schedule calculation or validation
- Failure: Remove edit action or change validation to make UI simpler
- Applicability: Only actual supported consumer and condition; use device/variant requirements in freeze catalog. W is real web, A actual Compose, I installed iPhone; no engine-as-device claim.
- Files: WF-061 `apps/web/src/features/school/Calendar.tsx` (SchoolCalendar@171; Modal@149; WeekSelector@159; Notice@143); AK-071 `apps/android/app/src/main/java/de/madrasty/app/school/CalendarScreen.kt` (CalendarScreen@84; SettingsForm@144; YearForm@170; DayForm@206; Field@270; Submit@276); WF-079 `apps/web/src/features/school/timetable/TimetableEditor.tsx` (TimetableEditor@32; RoomsEditor@244; RoomForm@258); AK-079 `apps/android/app/src/main/java/de/madrasty/app/school/TimetableEditor.kt` (TimetableEditor@36; RoomsEditor@264)
- Test destinations: web: `qa/web/ui-native-v2-motion.spec.ts`; android: `apps/android/app/src/nativeQaAndroidTest/java/de/madrasty/app/qa/NativeV2JourneyTest.kt`
- Evidence: candidate SHA + fixture ID + actual assertion result or reviewer checklist; failure trace / screenshot when failing; rendered geometry/semantics and annotated capture for visual assertions; timestamped gesture/frame trace or motion recording where movement is asserted; baseline result and candidate result; isolated domain boundary evidence if mutation involved
- Additional consumer file IDs: none
- Consumer-specific trace assertions: see scenario steps


## B08 — Communication and media
Actual inbox/thread/voice/attachment behavior; privacy and keyboard.

Required consumer rechecks: UI-T04-05, UI-T07-05, UI-T07-08, UI-T08-05, UI-T08-09, UI-T08-15, UI-T08-16, UI-T09-06, UI-T09-12, UI-T03-05. Rechecks are instances, not new case IDs.

### UI-T11-01 — Inbox visual and action discovery
Kind: R; applicable platform profiles: WI, WA, WD, A; status: SPECIFIED_NOT_RUN.
- Preconditions: Unread/pinned/muted/archived records where supported, both directions
- Steps: Inspect row, timestamp, avatar, badge and open permitted action via visible control
- Expected: 76/80 min row, avatar48, preview max2, timestamp12, semantic existing statuses, action not hover-only
- Failure: Hide existing archive action on touch or invent unsupported badge
- Applicability: Only actual supported consumer and condition; use device/variant requirements in freeze catalog. W is real web, A actual Compose, I installed iPhone; no engine-as-device claim.
- Files: WF-026 `apps/web/src/features/comms/ThreadInbox.tsx` (ThreadInbox@32; ThreadRow@116; ContactProfile@141); AK-035 `apps/android/app/src/main/java/de/madrasty/app/comms/ThreadInbox.kt` (ThreadInbox@99; ThreadRows@168; ThreadBack@208; ThreadScreen@214; ContactProfileDialog@242; ThreadAvatar@284)
- Test destinations: web: `qa/web/ui-native-v2-motion.spec.ts`; android: `apps/android/app/src/nativeQaAndroidTest/java/de/madrasty/app/qa/NativeV2JourneyTest.kt`
- Evidence: candidate SHA + fixture ID + actual assertion result or reviewer checklist; failure trace / screenshot when failing; rendered geometry/semantics and annotated capture for visual assertions; timestamped gesture/frame trace or motion recording where movement is asserted
- Additional consumer file IDs: AK-035, CS-002, WF-026, WU-005
- Consumer-specific trace assertions: A06: Inbox actions reachable without hover or gesture; same permitted menu actions. | P2-06: Existing pinned/muted/archived state semantic icon/label, no invented action.

### UI-T11-02 — Swipe reveal follows finger
Kind: R; applicable platform profiles: WI, WA, WD, A; status: SPECIFIED_NOT_RUN.
- Preconditions: Two eligible inbox rows, LTR/RTL, known action width96 or localized larger
- Steps: Drag actual inbox row towards logical start (left LTR, right RTL), observe before release; half actual reveal width boundary, fling799/800 after>=10, reverse direction, cancel, open another row; use long press/visible menu.
- Expected: Continuous trailing reveal, correct logical direction, resistance .20 max24; open at half width or correct same-direction>=800 after>=10; opposite direction settles closed; one open row; all existing actions accessible via explicit tap/menu/long press, no action on release.
- Failure: Trigger a mutation on swipe, open in wrong direction, jump only on release, retain two open rows or hide existing actions.
- Applicability: Only actual supported consumer and condition; use device/variant requirements in freeze catalog. W is real web, A actual Compose, I installed iPhone; no engine-as-device claim.
- Files: WF-026 `apps/web/src/features/comms/ThreadInbox.tsx` (ThreadInbox@32; ThreadRow@116; ContactProfile@141); AK-035 `apps/android/app/src/main/java/de/madrasty/app/comms/ThreadInbox.kt` (ThreadInbox@99; ThreadRows@168; ThreadBack@208; ThreadScreen@214; ContactProfileDialog@242; ThreadAvatar@284)
- Test destinations: web: `qa/web/ui-native-v2-motion.spec.ts`; android: `apps/android/app/src/nativeQaAndroidTest/java/de/madrasty/app/qa/NativeV2JourneyTest.kt`
- Evidence: candidate SHA + fixture ID + actual assertion result or reviewer checklist; failure trace / screenshot when failing; rendered geometry/semantics and annotated capture for visual assertions; timestamped gesture/frame trace or motion recording where movement is asserted
- Additional consumer file IDs: AK-025, AK-035, AK-064, AK-080, WF-018, WF-026, WU-009
- Consumer-specific trace assertions: N15: System/text/overlay priority, axis lock, cancel no commit; visible alternatives. | P1-25: Distance/velocity/direction thresholds; cancel no commit, no destructive action from reveal. | P1-28: Open row A then B; A closes, no action executed until explicit tap. | 19 Rubber banding: Scoped resistance .5/max120 pull, .20/max24 swipe, native scroll untouched. | 29 Fling: Native fling or scoped velocity/settle, one action only, cancellation safe.

### UI-T11-03 — Long press intent and accessible alternative
Kind: R; applicable platform profiles: WI, WA, WD, A; status: SPECIFIED_NOT_RUN.
- Preconditions: Eligible message and row; pointer and keyboard/semantics path
- Steps: Hold web450ms/native timeout; repeat with >10 move, second pointer, cancel; open visible alternative
- Expected: Menu opens once on valid hold; cancel on movement/pointer interruption; same permitted actions available without gesture
- Failure: Open menu during vertical scroll or require long press only
- Applicability: Only actual supported consumer and condition; use device/variant requirements in freeze catalog. W is real web, A actual Compose, I installed iPhone; no engine-as-device claim.
- Files: WF-026 `apps/web/src/features/comms/ThreadInbox.tsx` (ThreadInbox@32; ThreadRow@116; ContactProfile@141); AK-035 `apps/android/app/src/main/java/de/madrasty/app/comms/ThreadInbox.kt` (ThreadInbox@99; ThreadRows@168; ThreadBack@208; ThreadScreen@214; ContactProfileDialog@242; ThreadAvatar@284); WF-018 `apps/web/src/features/comms/Conversation.tsx` (Conversation@44; Timeline@211); AK-025 `apps/android/app/src/main/java/de/madrasty/app/comms/Conversation.kt` (Conversation@111; ChatSendAction@300; MessageTimeline@310; ChatMessageItem@442; CommunicationBubble@518; ChatReactions@531; SharedChatMediaDialog@585)
- Test destinations: web: `qa/web/ui-native-v2-motion.spec.ts`; android: `apps/android/app/src/nativeQaAndroidTest/java/de/madrasty/app/qa/NativeV2JourneyTest.kt`
- Evidence: candidate SHA + fixture ID + actual assertion result or reviewer checklist; failure trace / screenshot when failing; rendered geometry/semantics and annotated capture for visual assertions; timestamped gesture/frame trace or motion recording where movement is asserted
- Additional consumer file IDs: AK-025, AK-035, CS-002, WF-018, WF-026
- Consumer-specific trace assertions: A06: Inbox actions reachable without hover or gesture; same permitted menu actions. | P1-24: Android system timeout, web450; motion>10 or second pointer cancels, accessible alternative. | 8 Hold for shortcuts: Existing thread/message shortcuts by valid hold and visible alternative.

### UI-T11-04 — Swipe reply affordance and quote
Kind: R; applicable platform profiles: WI, WA, WD, A; status: SPECIFIED_NOT_RUN.
- Preconditions: Eligible existing replyable message; LTR and RTL
- Steps: LTR/RTL actual replyable bubble; both horizontal directions as baseline; low-speed absolute distances63/64; at 800 px/dp/s distances31/32; at32 velocity799/800, opposing velocity sign, insufficient samples, cancellation; use visible existing reply alternative.
- Expected: Valid release in either horizontal direction at absolute displacement>=64 or>=32 with velocity magnitude>=800 and sign matching displacement (last<=80ms sample window); no send; quote 3px accent, sender + max2 preview lines, existing message identity; native system gestures not intercepted.
- Failure: Reject one of the baseline supported reply directions; reply at63 slow,31 fling,32/799, opposing velocity below distance64 or cancellation; send message or wrong record.
- Applicability: Only actual supported consumer and condition; use device/variant requirements in freeze catalog. W is real web, A actual Compose, I installed iPhone; no engine-as-device claim.
- Files: WF-018 `apps/web/src/features/comms/Conversation.tsx` (Conversation@44; Timeline@211); AK-025 `apps/android/app/src/main/java/de/madrasty/app/comms/Conversation.kt` (Conversation@111; ChatSendAction@300; MessageTimeline@310; ChatMessageItem@442; CommunicationBubble@518; ChatReactions@531; SharedChatMediaDialog@585)
- Test destinations: web: `qa/web/ui-native-v2-motion.spec.ts`; android: `apps/android/app/src/nativeQaAndroidTest/java/de/madrasty/app/qa/NativeV2JourneyTest.kt`
- Evidence: candidate SHA + fixture ID + actual assertion result or reviewer checklist; failure trace / screenshot when failing; rendered geometry/semantics and annotated capture for visual assertions; timestamped gesture/frame trace or motion recording where movement is asserted
- Additional consumer file IDs: AK-025, AK-035, AK-064, WF-018, WF-026, WU-013
- Consumer-specific trace assertions: R11: RTL push/pop/local swipe logical direction; media not mirrored. | P1-25: Distance/velocity/direction thresholds; cancel no commit, no destructive action from reveal. | P1-39: Reply quote sender+max2 lines+3 accent; existing reference path and no new fetch/send.

### UI-T11-05 — Bubble grouping and long content
Kind: R; applicable platform profiles: WI, WA, WD, A; status: SPECIFIED_NOT_RUN.
- Preconditions: Same/different sender messages, day break, long URL, 1–3 emoji and 4 emoji, media
- Steps: Inspect rendered bubble dimensions and metadata/semantics in both directions/themes
- Expected: Outer18/16 inner6, same4/different12, date24, padding12x8; text<=84%/480, media<=84%/360, no overflow; emoji<=3 only special28/34; timestamps accessible
- Failure: Clip URLs or hide per-message timestamp, make every emoji-containing message large
- Applicability: Only actual supported consumer and condition; use device/variant requirements in freeze catalog. W is real web, A actual Compose, I installed iPhone; no engine-as-device claim.
- Files: WF-018 `apps/web/src/features/comms/Conversation.tsx` (Conversation@44; Timeline@211); AK-025 `apps/android/app/src/main/java/de/madrasty/app/comms/Conversation.kt` (Conversation@111; ChatSendAction@300; MessageTimeline@310; ChatMessageItem@442; CommunicationBubble@518; ChatReactions@531; SharedChatMediaDialog@585)
- Test destinations: web: `qa/web/ui-native-v2-motion.spec.ts`; android: `apps/android/app/src/nativeQaAndroidTest/java/de/madrasty/app/qa/NativeV2JourneyTest.kt`
- Evidence: candidate SHA + fixture ID + actual assertion result or reviewer checklist; failure trace / screenshot when failing; rendered geometry/semantics and annotated capture for visual assertions; timestamped gesture/frame trace or motion recording where movement is asserted
- Additional consumer file IDs: AK-025, CS-002, WF-018, WF-024
- Consumer-specific trace assertions: P1-36: Outer18/16 inner6 consecutive sender; gap4/12 and RTL grouping. | P1-37: Text max84%/480, media84%/360, no long URL overflow, aspect and full value retained. | P1-38: <=3 standalone emoji graphemes special28/34 only; actual content unchanged.

### UI-T11-06 — Timeline follow-tail and anchor
Kind: P; applicable platform profiles: WI, WA, WD, A; status: SPECIFIED_NOT_RUN.
- Preconditions: Long actual conversation; one run at bottom and one reading older content
- Steps: Receive existing new message/reaction and resize with keyboard
- Expected: Auto-follow only existing follow-tail policy (baseline80 if confirmed); older anchor stable and existing jump-to-latest; new visible animation once
- Failure: Force scroll to bottom while reading or reanimate all messages
- Applicability: Only actual supported consumer and condition; use device/variant requirements in freeze catalog. W is real web, A actual Compose, I installed iPhone; no engine-as-device claim.
- Files: WF-018 `apps/web/src/features/comms/Conversation.tsx` (Conversation@44; Timeline@211); AK-025 `apps/android/app/src/main/java/de/madrasty/app/comms/Conversation.kt` (Conversation@111; ChatSendAction@300; MessageTimeline@310; ChatMessageItem@442; CommunicationBubble@518; ChatReactions@531; SharedChatMediaDialog@585)
- Test destinations: web: `qa/web/ui-native-v2-motion.spec.ts`; android: `apps/android/app/src/nativeQaAndroidTest/java/de/madrasty/app/qa/NativeV2JourneyTest.kt`
- Evidence: candidate SHA + fixture ID + actual assertion result or reviewer checklist; failure trace / screenshot when failing; rendered geometry/semantics and annotated capture for visual assertions; timestamped gesture/frame trace or motion recording where movement is asserted; baseline result and candidate result; isolated domain boundary evidence if mutation involved
- Additional consumer file IDs: AK-025, AK-064, AK-088, WF-013, WF-018, WF-026, WU-004, WU-013
- Consumer-specific trace assertions: L09: Chat initial timeline bubble silhouette, warm refresh preserves older anchor. | R07: One vertical owner per pane, timeline exception; no trap or header shift. | R15: Preserve scroll/focus and chat anchor on refresh/insert/return; no layout jump. | P1-41: Composer above IME, input grows to140 or available, older anchor/bottom based on follow-tail. | P1-42: New visible item moves once, no full timeline animation or forced scroll for old reader. | 26 Change blindness: Only changed visible item moves; preserve existing anchor and data on update.

### UI-T11-07 — Composer and mic/send transitions
Kind: R; applicable platform profiles: WI, WA, WD, A; status: SPECIFIED_NOT_RUN.
- Preconditions: Empty and nonempty text, narrow screen, IME, reply preview
- Steps: Type, clear, open keyboard and multiline input; tap existing send/mic
- Expected: 44/48 hit and min composer, gap8, input grows <=140 or available then scroll; mic/send180 custom crossfade; existing send behavior, visible action
- Failure: Hide mic with empty input, cover send under keyboard or change Return semantics
- Applicability: Only actual supported consumer and condition; use device/variant requirements in freeze catalog. W is real web, A actual Compose, I installed iPhone; no engine-as-device claim.
- Files: WF-018 `apps/web/src/features/comms/Conversation.tsx` (Conversation@44; Timeline@211); AK-025 `apps/android/app/src/main/java/de/madrasty/app/comms/Conversation.kt` (Conversation@111; ChatSendAction@300; MessageTimeline@310; ChatMessageItem@442; CommunicationBubble@518; ChatReactions@531; SharedChatMediaDialog@585); WF-020 `apps/web/src/features/comms/MediaComposer.tsx` (MediaComposer@54); AK-027 `apps/android/app/src/main/java/de/madrasty/app/comms/MediaComposer.kt` (MediaComposer@91; PrivateChatMedia@277; ChatMediaPreview@304; VoicePreview@327)
- Test destinations: web: `qa/web/ui-native-v2-motion.spec.ts`; android: `apps/android/app/src/nativeQaAndroidTest/java/de/madrasty/app/qa/NativeV2JourneyTest.kt`
- Evidence: candidate SHA + fixture ID + actual assertion result or reviewer checklist; failure trace / screenshot when failing; rendered geometry/semantics and annotated capture for visual assertions; timestamped gesture/frame trace or motion recording where movement is asserted
- Additional consumer file IDs: AK-025, AK-088, WF-004, WF-008, WF-014, WF-016, WF-018, WF-020, WF-026, WF-028, WF-051, WF-055, WU-013
- Consumer-specific trace assertions: F09: Multiline chat/excuse/homework/evaluation/broadcast retains newline/send behavior and content. | P1-41: Composer above IME, input grows to140 or available, older anchor/bottom based on follow-tail. | P2-04: Actual switch/icon/error/badge/search/image/disclosure/IME motion per D09, native defaults, reduced motion. | 5 Animated icons: Selection/send-mic/check/password/switch motions only existing controls; native ripple allowed. | 16 Morph: Existing search/mic/pill morph retargetable, no new feature.

### UI-T11-08 — Existing message send/retry/reaction lifecycle
Kind: P; applicable platform profiles: WI, WA, WD, A; status: SPECIFIED_NOT_RUN.
- Preconditions: Synthetic allowed thread, held send, rejected send, reaction fixture
- Steps: Send once, reject and retry using existing action, add reaction
- Expected: Existing pending/sent/failed and supported receipt states only; no invented read receipt, retain retry/draft semantics; reaction attached correct ID
- Failure: Render read check falsely, send duplicate or move wrong message
- Applicability: Only actual supported consumer and condition; use device/variant requirements in freeze catalog. W is real web, A actual Compose, I installed iPhone; no engine-as-device claim.
- Files: WF-018 `apps/web/src/features/comms/Conversation.tsx` (Conversation@44; Timeline@211); AK-025 `apps/android/app/src/main/java/de/madrasty/app/comms/Conversation.kt` (Conversation@111; ChatSendAction@300; MessageTimeline@310; ChatMessageItem@442; CommunicationBubble@518; ChatReactions@531; SharedChatMediaDialog@585)
- Test destinations: web: `qa/web/ui-native-v2-motion.spec.ts`; android: `apps/android/app/src/nativeQaAndroidTest/java/de/madrasty/app/qa/NativeV2JourneyTest.kt`
- Evidence: candidate SHA + fixture ID + actual assertion result or reviewer checklist; failure trace / screenshot when failing; rendered geometry/semantics and annotated capture for visual assertions; timestamped gesture/frame trace or motion recording where movement is asserted; baseline result and candidate result; isolated domain boundary evidence if mutation involved
- Additional consumer file IDs: AK-025, AK-027, AK-035, WF-018, WF-020, WF-026, WU-005
- Consumer-specific trace assertions: P1-43: Only existing delivery statuses, retry and draft semantics, no invented read receipt. | P2-06: Existing pinned/muted/archived state semantic icon/label, no invented action.

### UI-T11-09 — Voice record review and actual playback
Kind: P; applicable platform profiles: WI, WA, WD, A; status: SPECIFIED_NOT_RUN.
- Preconditions: Synthetic permitted recording or controlled audio fixture with known duration; permission granted/denied variant
- Steps: Start/stop, review, play/pause/seek if existing, delete or send; deny permission
- Expected: Actual recorder time/samples if exposed; playback waveform follows actual position, correct duration; permission recovery localized; pipeline unchanged
- Failure: Dummy timer/waveform, automatic send on stop or fabricated permission state
- Applicability: Only actual supported consumer and condition; use device/variant requirements in freeze catalog. W is real web, A actual Compose, I installed iPhone; no engine-as-device claim.
- Files: WF-027 `apps/web/src/features/comms/VoiceDraftPreview.tsx` (VoiceDraftPreview@7); WF-020 `apps/web/src/features/comms/MediaComposer.tsx` (MediaComposer@54); AK-027 `apps/android/app/src/main/java/de/madrasty/app/comms/MediaComposer.kt` (MediaComposer@91; PrivateChatMedia@277; ChatMediaPreview@304; VoicePreview@327); AK-036 `apps/android/app/src/main/java/de/madrasty/app/comms/VoiceWaveform.kt` (voiceWaveform@7; voiceTime@24); AK-026 `apps/android/app/src/main/java/de/madrasty/app/comms/MediaCapture.kt` (convertChatPhoto@34; captureChatVoice@98)
- Test destinations: web: `qa/web/ui-native-v2-motion.spec.ts`; android: `apps/android/app/src/nativeQaAndroidTest/java/de/madrasty/app/qa/NativeV2JourneyTest.kt`
- Evidence: candidate SHA + fixture ID + actual assertion result or reviewer checklist; failure trace / screenshot when failing; rendered geometry/semantics and annotated capture for visual assertions; timestamped gesture/frame trace or motion recording where movement is asserted; baseline result and candidate result; isolated domain boundary evidence if mutation involved
- Additional consumer file IDs: AK-021, AK-025, AK-027, AK-069, AK-081, WF-018, WF-020, WF-027, WU-004
- Consumer-specific trace assertions: P1-33: Distinct network/error-with-data/offline/conflict/forbidden/expired/media denial; safe recovery only. | P1-40: Waveform progress from actual playback position/duration; recording timer not synthetic. | P1-43: Only existing delivery statuses, retry and draft semantics, no invented read receipt.

### UI-T11-10 — Media file viewer and scope safety
Kind: P; applicable platform profiles: WI, WA, WD, A; status: SPECIFIED_NOT_RUN.
- Preconditions: Authorized and revoked media fixtures; actual image sizes/types
- Steps: Open media, close, try existing controls; revoke scope while pending
- Expected: Existing aspect ratio and restrictions, no new export/share, old media hidden on scope change, safe G2 fallback
- Failure: Display revoked media or expose new private action
- Applicability: Only actual supported consumer and condition; use device/variant requirements in freeze catalog. W is real web, A actual Compose, I installed iPhone; no engine-as-device claim.
- Files: WF-024 `apps/web/src/features/comms/SharedChatMedia.tsx` (SharedChatMedia@12); WF-020 `apps/web/src/features/comms/MediaComposer.tsx` (MediaComposer@54); AK-027 `apps/android/app/src/main/java/de/madrasty/app/comms/MediaComposer.kt` (MediaComposer@91; PrivateChatMedia@277; ChatMediaPreview@304; VoicePreview@327); AK-025 `apps/android/app/src/main/java/de/madrasty/app/comms/Conversation.kt` (Conversation@111; ChatSendAction@300; MessageTimeline@310; ChatMessageItem@442; CommunicationBubble@518; ChatReactions@531; SharedChatMediaDialog@585)
- Test destinations: web: `qa/web/ui-native-v2-motion.spec.ts`; android: `apps/android/app/src/nativeQaAndroidTest/java/de/madrasty/app/qa/NativeV2JourneyTest.kt`
- Evidence: candidate SHA + fixture ID + actual assertion result or reviewer checklist; failure trace / screenshot when failing; rendered geometry/semantics and annotated capture for visual assertions; timestamped gesture/frame trace or motion recording where movement is asserted; baseline result and candidate result; isolated domain boundary evidence if mutation involved
- Additional consumer file IDs: AK-027, AK-064, AK-076, WF-020, WF-024, WF-066, WF-068, WU-002, WU-013
- Consumer-specific trace assertions: F10: Actual import/media file picker and restrictions; no invented upload status. | P0-02: Switch account/persona/child mid-transition and old response; no old private frame, visual state or unauthorized content; G2 fallback.


## B09 — Whole-app integration
All registered reachable modes and applicable state evidence; adaptive, RTL, contrast, performance; physical evidence where available.

Required consumer rechecks: UI-T03-01, UI-T03-02, UI-T01-02, UI-T02-10, UI-T09-13, UI-T12-07, UI-T12-09. Rechecks are instances, not new case IDs.

### UI-T02-10 — Full inventory target sweep
Kind: V; applicable platform profiles: WI, WA, WD, A; status: SPECIFIED_NOT_RUN.
- Preconditions: Every reachable screen and overlay listed in placement registry; both compact layouts
- Steps: Collect effective interactive bounds and verify representative edge taps; inspect native expanded touch targets using semantics plus touch injection
- Expected: Every visible interactive control meets target except documented D12/dense exceptions, no overlapping hits, all exceptions listed with alternatives
- Failure: A small unclassified control or hidden action remains in any actual screen
- Applicability: Only actual supported consumer and condition; use device/variant requirements in freeze catalog. W is real web, A actual Compose, I installed iPhone; no engine-as-device claim.
- Files: WU-013 `apps/web/src/ui/Shell.tsx` (SchoolHeader@32; SchoolShell@55; ScopedShell@75; ScopeSheet@382); AK-088 `apps/android/app/src/main/java/de/madrasty/app/ui/SchoolShell.kt` (SchoolShell@78; SchoolIcon@172; SchoolNavigationBar@177); CS-003 `apps/web/src/app/school.css` (shared variables; .plain-button/.primary-button/.hero-action; .auth-card/.auth-form; .group-row; .school-content; .class-settings-toggle; .comms-*; .family-*)
- Test destinations: web: `qa/web/ui-native-v2-contract.spec.ts`; android: `apps/android/app/src/androidTest/java/de/madrasty/app/school/NativeV2ContractTest.kt`
- Evidence: candidate SHA + fixture ID + actual assertion result or reviewer checklist; failure trace / screenshot when failing; rendered geometry/semantics and annotated capture for visual assertions; capture inventory or measured evidence; independent acceptance result; blocked when device unavailable
- Additional consumer file IDs: AK-084, AK-088, CS-002, CS-003, CS-004, CS-005, CS-009, CS-010, WF-007, WF-013, WF-061, WF-076, WU-013
- Consumer-specific trace assertions: T05: Measure each nonoverlapping day cell; dense exception >=32 width and full-size same-date alternate; below32 agenda. | A08: iOS nav label 11/15 base, full accessible name, no clipping after scale; static fallback. | A11: Measure chat/attendance/gradebook action groups; independent12, related8, only documented dense exception. | P1-05: Related8, independent12, documented connected/dense exceptions without overlap. | P1-10: 200% text grows actual control, no fixed-height clipping or target shrink. | 24 Fitts's law: Effective nonoverlap44/48 targets; dense date exception documented with alternative.

### UI-T03-07 — Adaptive pane actual width
Kind: R; applicable platform profiles: WI, WA, WD, A; status: SPECIFIED_NOT_RUN.
- Preconditions: Viewport around 600/840/1200 with chrome and actual available width near 704
- Steps: Resize or rotate while selected record stays authorized
- Expected: Split only when existing context supports it and list>=320/detail>=360/gap24 fit; otherwise single pane, no overflow
- Failure: Force split at outer width 840 despite less than 704 inner width
- Applicability: Only actual supported consumer and condition; use device/variant requirements in freeze catalog. W is real web, A actual Compose, I installed iPhone; no engine-as-device claim.
- Files: WF-051 `apps/web/src/features/identity/ContactDirectory.tsx` (ContactDirectory@45; DirectoryCard@213); AK-056 `apps/android/app/src/main/java/de/madrasty/app/identity/DirectoryScreen.kt` (DirectoryScreen@74; DirectoryResults@111; ContactAvatar@249; DirectoryDetail@263); WF-026 `apps/web/src/features/comms/ThreadInbox.tsx` (ThreadInbox@32; ThreadRow@116; ContactProfile@141); AK-035 `apps/android/app/src/main/java/de/madrasty/app/comms/ThreadInbox.kt` (ThreadInbox@99; ThreadRows@168; ThreadBack@208; ThreadScreen@214; ContactProfileDialog@242; ThreadAvatar@284); WF-037 `apps/web/src/features/finance/InvoiceDetails.tsx` (InvoiceDetails@25; GuardianInvoiceDocument@123; InvoiceCorrection@164); AK-044 `apps/android/app/src/main/java/de/madrasty/app/finance/InvoiceDetails.kt` (InvoiceDetails@54; InvoiceList@77; InvoiceDocument@129; InvoiceSectionHeading@214; InvoiceValueRow@219; InvoiceIdentityRow@227; InvoiceCorrectionPanel@240)
- Test destinations: web: `qa/web/ui-native-v2-shell.spec.ts`; android: `apps/android/app/src/nativeQaAndroidTest/java/de/madrasty/app/qa/NativeV2JourneyTest.kt`
- Evidence: candidate SHA + fixture ID + actual assertion result or reviewer checklist; failure trace / screenshot when failing; rendered geometry/semantics and annotated capture for visual assertions
- Additional consumer file IDs: AK-088, CS-002, CS-003, CS-010, WF-017, WF-037, WF-051, WU-013
- Consumer-specific trace assertions: R09: Measured D15 breakpoints and actual pane widths; no unrelated local breakpoint conflict. | P1-44: Actual 320+360+24 after chrome, fallback single pane before overlap.

### UI-T03-08 — Physical installed window and keyboard
Kind: V; applicable platform profiles: I, AP; status: SPECIFIED_NOT_RUN.
- Preconditions: Installed iPhone PWA and real Android with synthetic session; portrait and landscape
- Steps: Open root, sheet, editor, thread; use actual system keyboard and back
- Expected: No fake system chrome; real safe areas, input and CTA visible; report device model/OS/browser; unavailable device = BLOCKED
- Failure: Accept emulated viewport screenshot as proof of installed PWA or hardware behavior
- Applicability: Physical-device acceptance only; WI/A can supply separate engine/emulator evidence but cannot satisfy physical case. Missing physical device BLOCKED_DEVICE.
- Files: WU-013 `apps/web/src/ui/Shell.tsx` (SchoolHeader@32; SchoolShell@55; ScopedShell@75; ScopeSheet@382); AK-088 `apps/android/app/src/main/java/de/madrasty/app/ui/SchoolShell.kt` (SchoolShell@78; SchoolIcon@172; SchoolNavigationBar@177); AK-001 `apps/android/app/src/main/java/de/madrasty/app/MainActivity.kt` (onCreate@37; onNewIntent@97; acceptIntent@102)
- Test destinations: android: `apps/android/app/src/nativeQaAndroidTest/java/de/madrasty/app/qa/NativeV2JourneyTest.kt`
- Evidence: candidate SHA + fixture ID + actual assertion result or reviewer checklist; failure trace / screenshot when failing; rendered geometry/semantics and annotated capture for visual assertions; capture inventory or measured evidence; independent acceptance result; blocked when device unavailable
- Additional consumer file IDs: none
- Consumer-specific trace assertions: see scenario steps

### UI-T12-01 — 320 reflow and text scaling
Kind: R; applicable platform profiles: WI, WA, WD, A; status: SPECIFIED_NOT_RUN.
- Preconditions: Web320 equivalent and 200% text; Android compact and fontScale2 where supported; Arabic/German long labels
- Steps: Open dense, identity, settings and finance screens; scroll and focus
- Expected: No page-wide horizontal scroll except documented grid region, essential values readable, actions reachable, row grows; zoom not disabled
- Failure: Fixed text height clips name or CTA, viewport prevents zoom
- Applicability: Only actual supported consumer and condition; use device/variant requirements in freeze catalog. W is real web, A actual Compose, I installed iPhone; no engine-as-device claim.
- Files: WU-013 `apps/web/src/ui/Shell.tsx` (SchoolHeader@32; SchoolShell@55; ScopedShell@75; ScopeSheet@382); AK-088 `apps/android/app/src/main/java/de/madrasty/app/ui/SchoolShell.kt` (SchoolShell@78; SchoolIcon@172; SchoolNavigationBar@177); WF-007 `apps/web/src/features/academics/Gradebook.tsx` (Gradebook@34; GradeSheet@107; IndividualGrade@198); AK-010 `apps/android/app/src/main/java/de/madrasty/app/academics/GradebookScreen.kt` (GradebookScreen@54; GradingInbox@92; GradeRoster@124; TeacherGradeIdentity@227; GradeIndividually@243; GradeHistory@296; GradedCount@334); WF-056 `apps/web/src/features/identity/ProfileEditor.tsx` (ProfileEditor@21)
- Test destinations: web: `qa/web/ui-native-v2-contract.spec.ts`; android: `apps/android/app/src/androidTest/java/de/madrasty/app/school/NativeV2ContractTest.kt`
- Evidence: candidate SHA + fixture ID + actual assertion result or reviewer checklist; failure trace / screenshot when failing; rendered geometry/semantics and annotated capture for visual assertions
- Additional consumer file IDs: AK-035, AK-049, AK-084, AK-088, CS-001, CS-002, CS-003, CS-010, WF-018, WF-026, WF-042, WF-056, WU-013
- Consumer-specific trace assertions: T13: Profile header action hit target remains44/48 at narrow/large text and accessible. | A08: iOS nav label 11/15 base, full accessible name, no clipping after scale; static fallback. | R02: Long primary name, amount, grade not clipped or inaccessible; preview-only ellipsis. | R04: Independent action group wraps/stacks, full button label and hit target at320. | R14: Max2 header actions; scope row, long labels and exact badge count no overlap. | P1-10: 200% text grows actual control, no fixed-height clipping or target shrink. | P1-11: Busy geometry unchanged at same viewport, wrap long label, accessible progress once. | P1-45: 200%/system scale, landscape/IME and German/RTL; sticky bar yields, focus/CTA accessible.

### UI-T12-02 — RTL direction and bidi isolation
Kind: R; applicable platform profiles: WI, WA, WD, A; status: SPECIFIED_NOT_RUN.
- Preconditions: Arabic and German synthetic mixed names, currency, email and IBAN
- Steps: Switch locales; navigate back, swipe eligible row, inspect numbers and media icons
- Expected: Logical start/end mirrored, actual media/logo/play unchanged, mixed IDs isolated, accessible Arabic/German names
- Failure: Mirror entire content/media or reverse IBAN digits
- Applicability: Only actual supported consumer and condition; use device/variant requirements in freeze catalog. W is real web, A actual Compose, I installed iPhone; no engine-as-device claim.
- Files: WU-008 `apps/web/src/ui/PresentationLanguage.tsx` (PresentationDocument@18; LanguageSettings@25); AK-083 `apps/android/app/src/main/java/de/madrasty/app/ui/InterfaceLanguage.kt` (InterfaceLanguageProvider@54; InterfaceSettingsAction@77; InterfaceLanguageWorkspace@116); WU-005 `apps/web/src/ui/Icon.tsx` (Icon@44); AK-088 `apps/android/app/src/main/java/de/madrasty/app/ui/SchoolShell.kt` (SchoolShell@78; SchoolIcon@172; SchoolNavigationBar@177); WU-010 `apps/web/src/ui/RecordValues.tsx` (ConfirmedAt@17; CopyValue@22); AK-086 `apps/android/app/src/main/java/de/madrasty/app/ui/RecordValues.kt` (ConfirmedAt@56; CopyValue@65)
- Test destinations: web: `qa/web/ui-native-v2-contract.spec.ts`; android: `apps/android/app/src/androidTest/java/de/madrasty/app/school/NativeV2ContractTest.kt`
- Evidence: candidate SHA + fixture ID + actual assertion result or reviewer checklist; failure trace / screenshot when failing; rendered geometry/semantics and annotated capture for visual assertions
- Additional consumer file IDs: AK-064, CS-002, CS-003, CS-009, CS-011, WF-018, WF-026, WU-013
- Consumer-specific trace assertions: R10: Logical start/end placement and Bidi isolation; directional icon only mirrored. | R11: RTL push/pop/local swipe logical direction; media not mirrored.

### UI-T12-03 — Keyboard focus and accessible alternative
Kind: R; applicable platform profiles: WI, WA, WD, A; status: SPECIFIED_NOT_RUN.
- Preconditions: Real browser keyboard and supported Android accessibility semantics, focused element near bottom
- Steps: Navigate all critical controls, open/close menu and use non-gesture action
- Expected: Visible/unobscured focus, logical order, no trap outside modal; gesture alternate reaches same allowed action
- Failure: Remove focus outline or make swipe sole access
- Applicability: Only actual supported consumer and condition; use device/variant requirements in freeze catalog. W is real web, A actual Compose, I installed iPhone; no engine-as-device claim.
- Files: WF-061 `apps/web/src/features/school/Calendar.tsx` (SchoolCalendar@171; Modal@149; WeekSelector@159; Notice@143); AK-084 `apps/android/app/src/main/java/de/madrasty/app/ui/NativePolish.kt` (PolishDetailHeader@42; PolishGroup@56; PolishEditor@68; PolishRow@75; PolishScopeSelector@99; PolishScopeSheet@110); WF-026 `apps/web/src/features/comms/ThreadInbox.tsx` (ThreadInbox@32; ThreadRow@116; ContactProfile@141); AK-035 `apps/android/app/src/main/java/de/madrasty/app/comms/ThreadInbox.kt` (ThreadInbox@99; ThreadRows@168; ThreadBack@208; ThreadScreen@214; ContactProfileDialog@242; ThreadAvatar@284); WU-013 `apps/web/src/ui/Shell.tsx` (SchoolHeader@32; SchoolShell@55; ScopedShell@75; ScopeSheet@382)
- Test destinations: web: `qa/web/ui-native-v2-contract.spec.ts`; android: `apps/android/app/src/androidTest/java/de/madrasty/app/school/NativeV2ContractTest.kt`
- Evidence: candidate SHA + fixture ID + actual assertion result or reviewer checklist; failure trace / screenshot when failing; rendered geometry/semantics and annotated capture for visual assertions
- Additional consumer file IDs: AK-049, AK-081, AK-084, AK-089, CS-003, WF-042, WF-061, WU-003, WU-004
- Consumer-specific trace assertions: P1-12: 2px visual focus target and offset where supported; keyboard focus independent of selected/error. | P1-32: Simple ~3s, actionable >=8s plus accessible extension, critical persistent and unobscured. | P1-46: Visible focus, error+focus coexist, modal restoration and logical keyboard traversal.

### UI-T12-04 — Wide and narrow dense data presentation
Kind: R; applicable platform profiles: WI, WA, WD, A; status: SPECIFIED_NOT_RUN.
- Preconditions: Long roster and data grid, compact to wide screen
- Steps: Resize, use independent horizontal table scroll if needed, edit focused row
- Expected: No global overflow, all essential values and actions available; preserve table semantics and record identity
- Failure: Convert data table into unrelated cards hiding comparison or lose focus on resize
- Applicability: Only actual supported consumer and condition; use device/variant requirements in freeze catalog. W is real web, A actual Compose, I installed iPhone; no engine-as-device claim.
- Files: WF-007 `apps/web/src/features/academics/Gradebook.tsx` (Gradebook@34; GradeSheet@107; IndividualGrade@198); AK-010 `apps/android/app/src/main/java/de/madrasty/app/academics/GradebookScreen.kt` (GradebookScreen@54; GradingInbox@92; GradeRoster@124; TeacherGradeIdentity@227; GradeIndividually@243; GradeHistory@296; GradedCount@334); WF-068 `apps/web/src/features/school/FamilyImport.tsx` (FamilyImport@79; ImportRow@277); AK-076 `apps/android/app/src/main/java/de/madrasty/app/school/ImportScreen.kt` (ImportScreen@67; RowDecision@249); WF-036 `apps/web/src/features/finance/FinanceReports.tsx` (FinanceReports@54; ReportBody@109; StatementLine@190)
- Test destinations: web: `qa/web/ui-native-v2-contract.spec.ts`; android: `apps/android/app/src/androidTest/java/de/madrasty/app/school/NativeV2ContractTest.kt`
- Evidence: candidate SHA + fixture ID + actual assertion result or reviewer checklist; failure trace / screenshot when failing; rendered geometry/semantics and annotated capture for visual assertions
- Additional consumer file IDs: none
- Consumer-specific trace assertions: see scenario steps

### UI-T12-05 — Localization copy and exceptional screens
Kind: P; applicable platform profiles: WI, WA, WD, A; status: SPECIFIED_NOT_RUN.
- Preconditions: Public login/invite/recovery, unavailable resource, permission, update and offline cases in both locales
- Steps: Open each applicable state using existing flow; inspect accessible labels
- Expected: No untranslated control, duplicate redundant headings or fake OS permission; preserve policy/actions and current communication language
- Failure: Change auth workflow or leave hardcoded English Close
- Applicability: Only actual supported consumer and condition; use device/variant requirements in freeze catalog. W is real web, A actual Compose, I installed iPhone; no engine-as-device claim.
- Files: WF-058 `apps/web/src/features/identity/SessionControls.tsx` (SignInForm@52; SessionControls@118); AK-067 `apps/android/app/src/main/java/de/madrasty/app/identity/SignInScreen.kt` (IdentityViewModel@65; IdentityScreen@350; SignInScreen@390); WF-053 `apps/web/src/features/identity/Invitations.tsx` (InvitationLanding@49; InviteWorkspace@117; InviteGuardianButton@215); AK-059 `apps/android/app/src/main/java/de/madrasty/app/identity/InvitationScreens.kt` (InvitationLanding@56; PasswordInput@101; GuardianInvitationsScreen@112; BatchInvitations@179); AK-069 `apps/android/app/src/main/java/de/madrasty/app/navigation/ReleaseVersionGate.kt` (ReleaseVersionGate@30); OF-004 `apps/web/public/offline/connection.html` (offline connection document)
- Test destinations: web: `qa/web/ui-native-v2-contract.spec.ts`; android: `apps/android/app/src/androidTest/java/de/madrasty/app/school/NativeV2ContractTest.kt`
- Evidence: candidate SHA + fixture ID + actual assertion result or reviewer checklist; failure trace / screenshot when failing; rendered geometry/semantics and annotated capture for visual assertions; baseline result and candidate result; isolated domain boundary evidence if mutation involved
- Additional consumer file IDs: AX-029, AX-030, WF-061
- Consumer-specific trace assertions: A03: Calendar Close localized in DE/AR accessible name and visible label where present.

### UI-T12-06 — Existing numeric hierarchy and data accuracy
Kind: R; applicable platform profiles: WI, WA, WD, A; status: SPECIFIED_NOT_RUN.
- Preconditions: Independent fixture with known amounts, zero, unknown, negative and existing chart series
- Steps: Open summaries and compare displayed values to hand-calculated/source fixture; inspect chart axes if present
- Expected: KPI36/44, secondary24/32, true zero distinct from unknown, currency/sign unchanged; existing chart data only, textual alternative
- Failure: Invent trend/metric, round money differently or show unknown as zero
- Applicability: Only actual supported consumer and condition; use device/variant requirements in freeze catalog. W is real web, A actual Compose, I installed iPhone; no engine-as-device claim.
- Files: WF-035 `apps/web/src/features/finance/FinanceOverview.tsx` (FinanceOverview@10); WF-036 `apps/web/src/features/finance/FinanceReports.tsx` (FinanceReports@54; ReportBody@109; StatementLine@190); AK-043 `apps/android/app/src/main/java/de/madrasty/app/finance/FinanceReports.kt` (FinanceReports@57; ReportForm@131; ReportResults@160; ReportTotals@186; ReportLine@210; ExportStatement@243); WF-001 `apps/web/src/features/academics/AcademicReport.tsx` (AcademicReport@47; GuardianYearReport@93; GuardianYearChoice@97; PupilSearch@113; ReportPanel@141; ReportBody@172; SourceRow@243); AK-012 `apps/android/app/src/main/java/de/madrasty/app/academics/ReportBody.kt` (ReportBody@48; ReportAttendance@75; SubjectSummary@84; SummaryPoints@106; ReportSourceRow@113; GuardianReportBody@142; ReportValue@187)
- Test destinations: web: `qa/web/ui-native-v2-contract.spec.ts`; android: `apps/android/app/src/androidTest/java/de/madrasty/app/school/NativeV2ContractTest.kt`
- Evidence: candidate SHA + fixture ID + actual assertion result or reviewer checklist; failure trace / screenshot when failing; rendered geometry/semantics and annotated capture for visual assertions
- Additional consumer file IDs: none
- Consumer-specific trace assertions: see scenario steps

### UI-T12-07 — Whole-app visual and state inventory
Kind: V; applicable platform profiles: WI, WA, WD, A; status: SPECIFIED_NOT_RUN.
- Preconditions: V3 scene catalog + actual reachable B00 branch/fixture ledger + owner-ratified visual targets.
- Steps: Expand freeze scene seeds by actual source predicate/route args/capability/caller/fixture before edit; enumerate ready and actual conditional states, overlays, offline; collect candidate captures and assert target/consumer cases, reconcile baseline and candidate.
- Expected: Every reachable mode and state has exact case/fixture and independent target evidence or specific justified N/A/BLOCKED; no duplicate redirect-only screens; no false 100% from file inventory.
- Failure: Omit nested editor or unavailable device and report full visual acceptance.
- Applicability: Only actual supported consumer and condition; use device/variant requirements in freeze catalog. W is real web, A actual Compose, I installed iPhone; no engine-as-device claim.
- Files: WU-013 `apps/web/src/ui/Shell.tsx` (SchoolHeader@32; SchoolShell@55; ScopedShell@75; ScopeSheet@382); AK-064 `apps/android/app/src/main/java/de/madrasty/app/identity/SchoolWorkspace.kt` (SchoolWorkspace@329; SchoolWorkspaceContent@342; SchoolTabs@589; FamilyWorkspace@675; SchoolManagement@686; SettingsGroup@730; OpenPage@755; SchoolNavigation@187; workspaceTabOwner; WorkspacePage dispatch@466–581); WU-004 `apps/web/src/ui/AsyncSurface.tsx` (AsyncSurface@20; ColdLoad@52; DelayedStatus@75; Forbidden@84; Retry@94); AK-081 `apps/android/app/src/main/java/de/madrasty/app/ui/AsyncSurface.kt` (AsyncSurface@53; ColdLoad@98; SkeletonBar@131; DelayedRefresh@137; Notice@145)
- Test destinations: web: `qa/web/ui-native-v2-contract.spec.ts`; android: `apps/android/app/src/androidTest/java/de/madrasty/app/school/NativeV2ContractTest.kt`
- Evidence: candidate SHA + fixture ID + actual assertion result or reviewer checklist; failure trace / screenshot when failing; rendered geometry/semantics and annotated capture for visual assertions; capture inventory or measured evidence; independent acceptance result; blocked when device unavailable
- Additional consumer file IDs: none
- Consumer-specific trace assertions: see scenario steps

### UI-T12-08 — Performance baseline comparison
Kind: V; applicable platform profiles: WI, WA, WD, A; status: SPECIFIED_NOT_RUN.
- Preconditions: Identical baseline/candidate device, build class, fixture, network/power settings and refresh rate; 3 warm-ups and >=20 measured per run, two paired runs.
- Steps: Freeze same build class/device/OS/browser/refresh rate/fixture/network, 3 discarded warmups +>=20 measured interactions in each baseline/candidate run, two paired runs per journey; separate cold/warm; record raw press/scroll/transition/refresh/frame/anchor data.
- Expected: Report median/p95 nearest-rank and frame/missed-frame data; press feedback p95<=100ms; no new artificial wait/duplicate request or visible stalls; block reproducible latency regression>max(10% baseline p95, one frame interval) or missed frames +>2pp in both pairs; uncertainty documented; lab not field INP; real field p75<=200ms only if available.
- Failure: Hide failed samples, use 10 repeats, count lab as field INP, allow repeatable regression or change threshold to match output.
- Applicability: Only actual supported consumer and condition; use device/variant requirements in freeze catalog. W is real web, A actual Compose, I installed iPhone; no engine-as-device claim.
- Files: WU-013 `apps/web/src/ui/Shell.tsx` (SchoolHeader@32; SchoolShell@55; ScopedShell@75; ScopeSheet@382); AK-064 `apps/android/app/src/main/java/de/madrasty/app/identity/SchoolWorkspace.kt` (SchoolWorkspace@329; SchoolWorkspaceContent@342; SchoolTabs@589; FamilyWorkspace@675; SchoolManagement@686; SettingsGroup@730; OpenPage@755; SchoolNavigation@187; workspaceTabOwner; WorkspacePage dispatch@466–581); WF-007 `apps/web/src/features/academics/Gradebook.tsx` (Gradebook@34; GradeSheet@107; IndividualGrade@198); AK-010 `apps/android/app/src/main/java/de/madrasty/app/academics/GradebookScreen.kt` (GradebookScreen@54; GradingInbox@92; GradeRoster@124; TeacherGradeIdentity@227; GradeIndividually@243; GradeHistory@296; GradedCount@334); WF-018 `apps/web/src/features/comms/Conversation.tsx` (Conversation@44; Timeline@211); AK-025 `apps/android/app/src/main/java/de/madrasty/app/comms/Conversation.kt` (Conversation@111; ChatSendAction@300; MessageTimeline@310; ChatMessageItem@442; CommunicationBubble@518; ChatReactions@531; SharedChatMediaDialog@585)
- Test destinations: web: `qa/web/ui-native-v2-contract.spec.ts`; android: `apps/android/app/src/androidTest/java/de/madrasty/app/school/NativeV2ContractTest.kt`
- Evidence: candidate SHA + fixture ID + actual assertion result or reviewer checklist; failure trace / screenshot when failing; rendered geometry/semantics and annotated capture for visual assertions; capture inventory or measured evidence; independent acceptance result; blocked when device unavailable
- Additional consumer file IDs: AK-088, WU-012, WU-013
- Consumer-specific trace assertions: P1-21: Local feedback target100, action initiated immediately regardless of motion duration; interruption not blocked. | 21 Doherty threshold: Local response target100ms measured separately from animation/network; no field INP claim from lab.

### UI-T09-13 — Every applicable asynchronous region catalog
Kind: V; applicable platform profiles: WI, WA, WD, A; status: SPECIFIED_NOT_RUN.
- Preconditions: Placement V2.1 D11.1 region list and real feature pending branches
- Steps: For each applicable actual region capture pending/ready and where supported error/empty/refresh; record source and fixture; if synchronous document reason
- Expected: Every actual async region assigned contextual skeleton/state or explicitly synchronous; no artificial requests; generic only unknown route fallback
- Failure: Leave a nested finance or academic region unclassified or introduce request solely for skeleton
- Applicability: Only actual supported consumer and condition; use device/variant requirements in freeze catalog. W is real web, A actual Compose, I installed iPhone; no engine-as-device claim.
- Files: WU-004 `apps/web/src/ui/AsyncSurface.tsx` (AsyncSurface@20; ColdLoad@52; DelayedStatus@75; Forbidden@84; Retry@94); AK-081 `apps/android/app/src/main/java/de/madrasty/app/ui/AsyncSurface.kt` (AsyncSurface@53; ColdLoad@98; SkeletonBar@131; DelayedRefresh@137; Notice@145); WF-073 `apps/web/src/features/school/SchoolHome.tsx` (SchoolHome@32; TeacherHome@49; GuardianHome@72; TodayLessons@98); AK-077 `apps/android/app/src/main/java/de/madrasty/app/school/SchoolHomeScreen.kt` (SchoolHomeScreen@91; AdminHome@136; DashboardPanel@287; DashboardValue@293; AdminTasksScreen@301; TeacherHome@339; GuardianHome@371; HomeSchedule@393; HomeLesson@430; SchoolWorkQueueScreen@446; HomeUpdates@513)
- Test destinations: web: `qa/web/ui-native-v2-states.spec.ts`; android: `apps/android/app/src/nativeQaAndroidTest/java/de/madrasty/app/qa/NativeV2JourneyTest.kt`
- Evidence: candidate SHA + fixture ID + actual assertion result or reviewer checklist; failure trace / screenshot when failing; rendered geometry/semantics and annotated capture for visual assertions; capture inventory or measured evidence; independent acceptance result; blocked when device unavailable
- Additional consumer file IDs: AK-004, AK-007, AK-009, AK-011, AK-077, AK-081, WF-004, WF-006, WF-008, WF-025, WF-028, WF-029, WF-032, WF-059, WF-060, WF-068, WF-077, WR-019, WU-004
- Consumer-specific trace assertions: L01: Held route and leaf load show one contextual placeholder; generic only when unknown; shell stable. | L03: Hold existing upcoming event/queue data; row skeleton only if pending branch exists, no new query. | L04: AdminTeachingOverview and class monitor actual list pending has class/roster skeleton. | L13: Homework/exams/evaluations existing pending groups use matched list/detail shapes. | P1-31: Every actual async branch including settings/profile registered or explicit synchronous N/A; no invented query. | 23 Skeleton screens: Contextual actual pending regions, no generic repeated or fabricated request.

### UI-T12-09 — Approved visual reference and state comparison
Kind: V; applicable platform profiles: WI, WA, WD, A; status: SPECIFIED_NOT_RUN.
- Preconditions: Owner-ratified VR01–VR16 measurable target with exact D01–D22/CR criteria; source-bound synthetic scene list, reviewer and approved tolerances; annotated target when qualitative ambiguity remains.
- Steps: Compare synthetic actual after render with owner-ratified VR01–VR16 target and relevant D01–D22 measurable criteria; capture baseline separately, record geometry/color/state annotations and independent owner/reviewer decision. Qualitative ambiguity requires approved target before edit.
- Expected: Every applicable target and consumer assertion met; no self-approved golden or candidate-as-target; missing owner/reviewer proof is VISUAL_REVIEW_PENDING; no unapproved pixel target invention.
- Failure: Auto-update golden, use before/after similarity alone or declare visual pass without reviewer.
- Applicability: Only actual supported consumer and condition; use device/variant requirements in freeze catalog. W is real web, A actual Compose, I installed iPhone; no engine-as-device claim.
- Files: AK-089 `apps/android/app/src/main/java/de/madrasty/app/ui/SchoolTheme.kt` (SchoolTheme@45; SchoolWorkspaceTheme@54); CS-002 `apps/web/src/app/native-polish.css` ([data-platform=ios/android]; [data-reference-*]; .school-nav; .comms-hub; .comms-message; .final-new-chat); AK-088 `apps/android/app/src/main/java/de/madrasty/app/ui/SchoolShell.kt` (SchoolShell@78; SchoolIcon@172; SchoolNavigationBar@177); WU-013 `apps/web/src/ui/Shell.tsx` (SchoolHeader@32; SchoolShell@55; ScopedShell@75; ScopeSheet@382)
- Test destinations: web: `qa/web/ui-native-v2-contract.spec.ts`; android: `apps/android/app/src/androidTest/java/de/madrasty/app/school/NativeV2ContractTest.kt`
- Evidence: candidate SHA + fixture ID + actual assertion result or reviewer checklist; failure trace / screenshot when failing; rendered geometry/semantics and annotated capture for visual assertions; capture inventory or measured evidence; independent acceptance result; blocked when device unavailable
- Additional consumer file IDs: CS-002, WU-013
- Consumer-specific trace assertions: N01: First paint platform style stable; feature detection independently controls capability; no avoidable flash.

### UI-T12-11 — Calendar caption and natural long-text wrapping
Kind: R; applicable platform profiles: WI, WA, WD, A; status: SPECIFIED_NOT_RUN.
- Preconditions: German compound, Arabic diacritics, unbroken ID/URL, real Calendar eyebrow/weekday and action labels; 320 width, 100/200% text.
- Steps: Inspect rendered size/line height and line breaks in Calendar, finance record and staff form; compare normal words vs unbroken ID.
- Expected: Caption >=12/16 base, weekday >=12, buttons D01 token; natural wrapping/hyphenation for ordinary words, emergency breaks for genuinely unbreakable IDs only; no clipped essential text or page overflow.
- Failure: Calendar caption remains .69rem, German words split arbitrarily when normal wrap fits, amount/Arabic glyph clipped.
- Applicability: Only actual supported consumer and condition; use device/variant requirements in freeze catalog. W is real web, A actual Compose, I installed iPhone; no engine-as-device claim.
- Files: CS-009 `apps/web/src/features/school/Calendar.module.css` (.root palette; .monthActions; .smallButton/.arrowButton; .removeButton; .iconButton; .weekSelector; .confirm; .modal); CS-003 `apps/web/src/app/school.css` (shared variables; .plain-button/.primary-button/.hero-action; .auth-card/.auth-form; .group-row; .school-content; .class-settings-toggle; .comms-*; .family-*); CS-006 `apps/web/src/features/finance/FinanceWorkspace.module.css` (.balance; .metrics; .entries; .panel; .switchRow; .feeTabs; .financeNav; [data-finance-audience=guardian]); CS-010 `apps/web/src/features/school/StaffWorkspace.module.css` (.smallButton; .primary/.secondary; .toolbar; .card; .input/.select); WF-061 `apps/web/src/features/school/Calendar.tsx` (SchoolCalendar@171; Modal@149; WeekSelector@159; Notice@143); WF-037 `apps/web/src/features/finance/InvoiceDetails.tsx` (InvoiceDetails@25; GuardianInvoiceDocument@123; InvoiceCorrection@164); WF-076 `apps/web/src/features/school/StaffWorkspace.tsx` (StaffWorkspace@40); AK-071 `apps/android/app/src/main/java/de/madrasty/app/school/CalendarScreen.kt` (CalendarScreen@84; SettingsForm@144; YearForm@170; DayForm@206; Field@270; Submit@276)
- Test destinations: web: `qa/web/ui-native-v2-contract.spec.ts`; android: `apps/android/app/src/nativeQaAndroidTest/java/de/madrasty/app/qa/NativeV2JourneyTest.kt`
- Evidence: candidate SHA + fixture ID + actual assertion result; Resolved type measurements and annotated narrow/scale screenshots.
- Additional consumer file IDs: AK-025, AK-083, AK-089, CS-002, CS-003, CS-006, CS-009, CS-010, WF-018, WF-024, WF-061, WU-008, WU-013
- Consumer-specific trace assertions: A09: Measure actual Calendar eyebrow >=12/16 or approved redundant removal; no .69rem result. | A10: Actual calendar action label uses button token and wraps; no tiny local override. | R01: Natural German/Arabic word wrap, unbreakable ID/URL only emergency break; no clipping. | R02: Long primary name, amount, grade not clipped or inaccessible; preview-only ellipsis. | P1-04: Measure size/line height/weight, Arabic >=1.5 normal/supporting and no clipping; G4 preserve font. | P1-37: Text max84%/480, media84%/360, no long URL overflow, aspect and full value retained.

### UI-T12-12 — Actual pane and content width budgets
Kind: R; applicable platform profiles: WI, WA, WD, A; status: SPECIFIED_NOT_RUN.
- Preconditions: Actual forms, reading detail, management workspace and existing list-detail; narrow/medium/expanded widths; rails/safe areas included.
- Steps: Measure usable inner content at split boundary 703/704, 640/760/1440 caps, compact/medium/expanded insets; resize while focused.
- Expected: Forms <=640, reading <=760, management <=1440; outer insets16/24/32; split only existing context when list320+gap24+detail360 fits after chrome; no loss of actions, scroll or focus.
- Failure: Window breakpoint alone creates overflowing panes; local CSS overrides max width.
- Applicability: Only actual supported consumer and condition; use device/variant requirements in freeze catalog. W is real web, A actual Compose, I installed iPhone; no engine-as-device claim.
- Files: CS-006 `apps/web/src/features/finance/FinanceWorkspace.module.css` (.balance; .metrics; .entries; .panel; .switchRow; .feeTabs; .financeNav; [data-finance-audience=guardian]); CS-010 `apps/web/src/features/school/StaffWorkspace.module.css` (.smallButton; .primary/.secondary; .toolbar; .card; .input/.select); CS-009 `apps/web/src/features/school/Calendar.module.css` (.root palette; .monthActions; .smallButton/.arrowButton; .removeButton; .iconButton; .weekSelector; .confirm; .modal); CS-011 `apps/web/src/features/school/timetable/Timetable.module.css` (.dayOption; .dayStrip; .weekControls; .lesson; .dayGroups); WU-013 `apps/web/src/ui/Shell.tsx` (SchoolHeader@32; SchoolShell@55; ScopedShell@75; ScopeSheet@382); AK-088 `apps/android/app/src/main/java/de/madrasty/app/ui/SchoolShell.kt` (SchoolShell@78; SchoolIcon@172; SchoolNavigationBar@177); WF-051 `apps/web/src/features/identity/ContactDirectory.tsx` (ContactDirectory@45; DirectoryCard@213); WF-017 `apps/web/src/features/comms/CommunicationHub.tsx` (CommunicationHub@12; CommunicationFeed@20); WF-037 `apps/web/src/features/finance/InvoiceDetails.tsx` (InvoiceDetails@25; GuardianInvoiceDocument@123; InvoiceCorrection@164)
- Test destinations: web: `qa/web/ui-native-v2-contract.spec.ts`; android: `apps/android/app/src/nativeQaAndroidTest/java/de/madrasty/app/qa/NativeV2JourneyTest.kt`
- Evidence: candidate SHA + fixture ID + actual assertion result; Rendered pane/form bounding boxes and focus/scroll evidence.
- Additional consumer file IDs: AK-064, AK-084, AK-088, CS-002, CS-003, CS-006, CS-009, CS-010, CS-011, WF-017, WF-037, WF-051, WU-013
- Consumer-specific trace assertions: R06: Form640/reading760/management1440 caps; pane split actual704 after chrome. | R09: Measured D15 breakpoints and actual pane widths; no unrelated local breakpoint conflict. | R12: Android single inset owner,16/24/32 by window; no double safe-area padding. | R13: Same screen-kind contracts across roles and actual adaptive widths. | P1-44: Actual 320+360+24 after chrome, fallback single pane before overlap. | 7 Push-over drawer: Existing adaptive side nav only, no new drawer action or route; pane widths fit.

### UI-T12-13 — Chart and numeric presentation consumer
Kind: V; applicable platform profiles: WI, WA, WD, A; status: SPECIFIED_NOT_RUN.
- Preconditions: Actual existing finance/academic/attendance metrics with independently hand-checked fixtures including zero, unknown and negative; chart only where baseline already has one.
- Steps: Compare rendered values to fixture; inspect existing plot axes, zero baseline for magnitude bar, 2 stroke for line, 12 labels, text equivalent; change period/reduced motion.
- Expected: Existing unit, sign, values and calculations unchanged; no fake chart or unknown-as-zero; chart visual contract D14 and no animation on each refresh; reduced motion immediate. No new metric or query.
- Failure: Graph fabricated from sample mock data, truncated amount, misleading baseline, tooltip-only critical value.
- Applicability: Only actual supported consumer and condition; use device/variant requirements in freeze catalog. W is real web, A actual Compose, I installed iPhone; no engine-as-device claim.
- Files: WF-035 `apps/web/src/features/finance/FinanceOverview.tsx` (FinanceOverview@10); WF-036 `apps/web/src/features/finance/FinanceReports.tsx` (FinanceReports@54; ReportBody@109; StatementLine@190); AK-043 `apps/android/app/src/main/java/de/madrasty/app/finance/FinanceReports.kt` (FinanceReports@57; ReportForm@131; ReportResults@160; ReportTotals@186; ReportLine@210; ExportStatement@243); WF-037 `apps/web/src/features/finance/InvoiceDetails.tsx` (InvoiceDetails@25; GuardianInvoiceDocument@123; InvoiceCorrection@164); WF-077 `apps/web/src/features/school/WorkQueues.tsx` (SchoolUpdates@47; AdminWork@70; WorkQueue@186); WF-001 `apps/web/src/features/academics/AcademicReport.tsx` (AcademicReport@47; GuardianYearReport@93; GuardianYearChoice@97; PupilSearch@113; ReportPanel@141; ReportBody@172; SourceRow@243)
- Test destinations: web: `qa/web/ui-native-v2-contract.spec.ts`; android: `apps/android/app/src/nativeQaAndroidTest/java/de/madrasty/app/qa/NativeV2JourneyTest.kt`
- Evidence: candidate SHA + fixture ID + actual assertion result; Annotated captures and literal expected data comparison; trace for existing chart animation.
- Additional consumer file IDs: AK-043, WF-007, WF-035, WF-036, WF-042, WF-077, WU-011
- Consumer-specific trace assertions: P1-23: Only confirmed dashboard values roll <=500; exact value immediately available, edit/unknown/unit changes direct. | 25 Von Restorff effect: One primary per action group; primary KPI prominent with actual value and unit.

### UI-T12-14 — Physical accessibility and fallback verification
Kind: V; applicable platform profiles: I, AP; status: SPECIFIED_NOT_RUN.
- Preconditions: Installed iPhone PWA and real Android if available; synthetic root, dense editor, modal and chat; VoiceOver/TalkBack, system large text, reduced motion.
- Steps: Use actual screen reader and system gesture/back, open overlay, activate gesture alternative, edit with IME; test capability fallback per G1/G6.
- Expected: Logical localized labels/roles/states, focus never trapped/covered, alternative reaches same authorized action; no fake OS UI; physical limitation recorded separately from emulator/browser pass.
- Failure: Accessible node exists in automation but actual screen reader cannot reach action or IME obscures control.
- Applicability: Physical-device acceptance only; WI/A can supply separate engine/emulator evidence but cannot satisfy physical case. Missing physical device BLOCKED_DEVICE.
- Files: WU-013 `apps/web/src/ui/Shell.tsx` (SchoolHeader@32; SchoolShell@55; ScopedShell@75; ScopeSheet@382); AK-088 `apps/android/app/src/main/java/de/madrasty/app/ui/SchoolShell.kt` (SchoolShell@78; SchoolIcon@172; SchoolNavigationBar@177); WU-003 `apps/web/src/ui/AppSettingsSheet.tsx` (AppSettingsSheet@7); AK-084 `apps/android/app/src/main/java/de/madrasty/app/ui/NativePolish.kt` (PolishDetailHeader@42; PolishGroup@56; PolishEditor@68; PolishRow@75; PolishScopeSelector@99; PolishScopeSheet@110); WF-018 `apps/web/src/features/comms/Conversation.tsx` (Conversation@44; Timeline@211); AK-025 `apps/android/app/src/main/java/de/madrasty/app/comms/Conversation.kt` (Conversation@111; ChatSendAction@300; MessageTimeline@310; ChatMessageItem@442; CommunicationBubble@518; ChatReactions@531; SharedChatMediaDialog@585)
- Test destinations: web: `qa/web/ui-native-v2-contract.spec.ts`; android: `apps/android/app/src/nativeQaAndroidTest/java/de/madrasty/app/qa/NativeV2JourneyTest.kt`
- Evidence: candidate SHA + fixture ID + actual assertion result; Device model/OS, screen reader and gesture recording; unavailable = BLOCKED not pass.
- Additional consumer file IDs: AK-064, AK-088, AK-089, WF-018, WF-042, WU-008, WU-013
- Consumer-specific trace assertions: P1-45: 200%/system scale, landscape/IME and German/RTL; sticky bar yields, focus/CTA accessible. | P1-47: G1–G6 separately verified or specified fallback; physical acceptance not inferred from WebKit/emulator.


## B10 — Final acceptance
Final one candidate SHA; all applicable 130 case instances and consumer trace assertions, required project test/build/CI, independent visual evidence, physical acceptance or explicit owner adjudication. No merge authorization here.

Required consumer rechecks: UI-T01-01, UI-T01-02, UI-T01-03, UI-T01-04, UI-T01-05, UI-T01-06, UI-T01-07, UI-T01-08, UI-T01-09, UI-T01-10, UI-T02-01, UI-T02-02, UI-T02-03, UI-T02-04, UI-T02-05, UI-T02-06, UI-T02-07, UI-T02-08, UI-T02-09, UI-T02-10, UI-T03-01, UI-T03-02, UI-T03-03, UI-T03-04, UI-T03-05, UI-T03-06, UI-T03-07, UI-T03-08, UI-T04-01, UI-T04-02, UI-T04-03, UI-T04-04, UI-T04-05, UI-T04-06, UI-T04-07, UI-T04-08, UI-T04-09, UI-T04-10, UI-T05-01, UI-T05-02, UI-T05-03, UI-T05-04, UI-T05-05, UI-T05-06, UI-T06-01, UI-T06-02, UI-T06-03, UI-T06-04, UI-T06-05, UI-T06-06, UI-T06-07, UI-T06-08, UI-T06-09, UI-T06-10, UI-T07-01, UI-T07-02, UI-T07-03, UI-T07-04, UI-T07-05, UI-T07-06, UI-T07-07, UI-T07-08, UI-T08-01, UI-T08-02, UI-T08-03, UI-T08-04, UI-T08-05, UI-T08-06, UI-T08-07, UI-T08-08, UI-T08-09, UI-T08-10, UI-T08-11, UI-T08-12, UI-T08-13, UI-T08-14, UI-T09-01, UI-T09-02, UI-T09-03, UI-T09-04, UI-T09-05, UI-T09-06, UI-T09-07, UI-T09-08, UI-T09-09, UI-T09-10, UI-T09-11, UI-T09-12, UI-T10-01, UI-T10-02, UI-T10-03, UI-T10-04, UI-T10-05, UI-T10-06, UI-T10-07, UI-T11-01, UI-T11-02, UI-T11-03, UI-T11-04, UI-T11-05, UI-T11-06, UI-T11-07, UI-T11-08, UI-T11-09, UI-T11-10, UI-T12-01, UI-T12-02, UI-T12-03, UI-T12-04, UI-T12-05, UI-T12-06, UI-T12-07, UI-T12-08, UI-T01-11, UI-T08-15, UI-T09-13, UI-T12-09, UI-T12-10, UI-T01-12, UI-T02-11, UI-T03-09, UI-T03-10, UI-T06-11, UI-T08-16, UI-T08-17, UI-T09-14, UI-T12-11, UI-T12-12, UI-T12-13, UI-T12-14. Rechecks are instances, not new case IDs.

### UI-T12-10 — Final integrated critical journeys
Kind: P; applicable platform profiles: WI, WA, WD, A; status: SPECIFIED_NOT_RUN.
- Preconditions: One frozen candidate SHA; isolated real synthetic accounts for three roles plus delegated admin
- Steps: Run authenticated login, allowed root access, attendance, grade, payment, message, role/language switch, offline and existing recovery journeys applicable to permissions
- Expected: All scoped mandatory behavior and required CI pass on same candidate; no production writes; document any pre-existing unrelated failure, no silent waiver
- Failure: Combine evidence from different SHAs or skip failing required check
- Applicability: Only actual supported consumer and condition; use device/variant requirements in freeze catalog. W is real web, A actual Compose, I installed iPhone; no engine-as-device claim.
- Files: AK-064 `apps/android/app/src/main/java/de/madrasty/app/identity/SchoolWorkspace.kt` (SchoolWorkspace@329; SchoolWorkspaceContent@342; SchoolTabs@589; FamilyWorkspace@675; SchoolManagement@686; SettingsGroup@730; OpenPage@755; SchoolNavigation@187; workspaceTabOwner; WorkspacePage dispatch@466–581); WU-013 `apps/web/src/ui/Shell.tsx` (SchoolHeader@32; SchoolShell@55; ScopedShell@75; ScopeSheet@382); WF-013 `apps/web/src/features/attendance/DailySheet.tsx` (DailyAttendance@54; Pending@134; Sheet@182); WF-007 `apps/web/src/features/academics/Gradebook.tsx` (Gradebook@34; GradeSheet@107; IndividualGrade@198); WF-042 `apps/web/src/features/finance/RecordPayment.tsx` (RecordPayment@17; SimpleInvoicePayment@31; PaymentForm@92); WF-018 `apps/web/src/features/comms/Conversation.tsx` (Conversation@44; Timeline@211)
- Test destinations: web: `qa/web/ui-native-v2-contract.spec.ts`; android: `apps/android/app/src/androidTest/java/de/madrasty/app/school/NativeV2ContractTest.kt`
- Evidence: candidate SHA + fixture ID + actual assertion result or reviewer checklist; failure trace / screenshot when failing; rendered geometry/semantics and annotated capture for visual assertions; baseline result and candidate result; isolated domain boundary evidence if mutation involved
- Additional consumer file IDs: none
- Consumer-specific trace assertions: see scenario steps

## Compatibility gates — all UNRUN

### G1
Supported Activity Compose predictive back clean detail progress/cancel/commit, dirty root and older OS
Expected: Supported clean progress/cancel/commit with no stack change before commit, exact once; unsupported normal back.
Fallback: Existing authorized BackHandler; no migration/dependency
Evidence: APK compile output, actual system gesture recording, before/after stack/route observations.

### G2
Actual safe same-scope identity/media transition, no private snapshot exposure; feature detection
Expected: Only authorized live/safe element moves; no prior identity pixels or network delay; unsupported path direct/fade.
Fallback: Direct/150ms non-snapshot fade, immediate security reset
Evidence: Capability log, captured frames with synthetic IDs, cancel and scope isolation trace.

### G3
Compile spring APIs, interruption, reduced motion, no input delay
Expected: No queued old animation or delayed input; use V2 preset or fallback; no new package.
Fallback: Shared tween/instant; native default
Evidence: Compile log, trace of current position/retarget/end state and reduced motion.

### G4
Arabic/German actual font/glyph comparison, 100/200%
Expected: Current font retained by default; alternative only explicit owner approval, no clipped diacritics.
Fallback: Keep current IBM Plex Arabic web and existing Android font fallback
Evidence: Comparison sheet with actual font family and scale; recorded owner decision for any migration.

### G5
Representative synthetic large lists; measure frame/scroll/edit/focus before change
Expected: Only optimize if justified by measured evidence and preservation; baseline scoped rendering fallback otherwise.
Fallback: Current rendering with scoped improvements; no new dependency
Evidence: Raw metrics, fixture size, anchor/edit checks, comparable before/after recording.

### G6
WebKit/Chromium and installed iPhone if available; IME, blur, pointer and scroll behavior
Expected: Enable only proven optional feature; opaque/static/accessibility alternatives function; device unavailable stays pending.
Fallback: Opaque/static bar, accessible controls, normal scrolling
Evidence: Browser feature matrix and capture; physical device metadata if available; fallback evidence separately.


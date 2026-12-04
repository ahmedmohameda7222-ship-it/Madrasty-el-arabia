# Status and checkpoint

**Status:** Design proposal for owner review, 2026-12-03. No implementation authorized by this document. Values are project recipes, not claims of Apple or Google requirements. See 18_DECISIONS.md.

Date: 2026-12-03. Status: DESIGN REVIEW ONLY.
| Milestone | State |
|---|---|
| Direction Academic Blue / balanced / expressive glass | owner provisionally selected |
| Documentation | draft, awaiting approval |
| GitHub source | main baseline b90fab0bec705b4bf25eb8e43f4f6f8eaa6de77a; tree inventory retrieved |
| Source inspected | Home, WorkQueues, Shell, role tab/capabilities, Families/NewFamily, Android Home/SchoolTheme/FamilyWizard; not exhaustive nested source audit |
| Reference review | handoff README/contract/router and selected design recipes/montage; M3E-008 individually; full per-route reference/motion review pending |
| Baseline HTML | unchanged, SHA in handoff; no new rendering this turn |
| Inherited preview | 49 base IDs, 196 scenes, 37 groups, 0 fully accepted |
| Admin accepted | 0 |
| Parent accepted | 0 |
| Teacher accepted | 0 |
| Product code/backend | no change |
| Real-device QA | UNVERIFIED |
Next: owner confirms detailed design; then Admin Home only, starting with original source/preview baseline, platform shell and dark/light tokens. Keep Add Family defect open until appropriate Admin route. Source and workflow audit all other routes open. 
Checkpoint evidence from previous handoff is historical, not rerun. No claim of CI or test passing, no PR merge or deployment.

## Documentation checkpoint — continued review
- Read all 47 production page wrappers at the pinned main SHA; route guard/redirect matrix added in 22_SOURCE_ROUTE_MATRIX.md. Nested feature checks still OPEN; not a complete source audit.
- Added exact Home action and state specification (20), Tasks/Queue specification (21), contrast calculation (23), first screen execution plan (24), and index (README).
- Reopened handoff README, continuation prompt, checkpoint, known defects, reference router, acceptance and CSV inventory. Verified baseline SHA, 49 route rows and 196 scene rows. Opened historical Home screenshot and original IOS-039, IOS-016, PRO-042 references. M3E-008 previously inspected. Full motion playback and per-route references still open.
- Proposed color pairs computed: 22/22 >=4.5:1, min 5.23; composed glass and actual contrast unverified.
- Recorded source guard mismatches (including attendance-review/teacher, oversight AND versus menu OR, guardian owned receipt) to verify rather than change backend.
- iOS install source confirms web app; Android native Compose. No claim HTML is a native app.
- Next: owner review of exact colors, hero variants, Home order and workflow presentation. No implementation authorized by direction approval alone.

## 2026-12-04 continuation
- Owner approved Notebook Hero B — Deep Blue. Decision D08 locked; Home spec and execution plan reconciled. #2355A0 applies to hero only; canvas and Academic Blue remain.
- Added A03–A06 detailed design docs 25–28, from web Families/NewFamily/FamilyGroups/FamilyPeople/FamilyImport/Enrollments/ClassTeachersPanel, GuardianInviteManager and InviteWorkspace, contracts/families, and Android FamiliesScreen, FamilyGroupScreen, ImportScreen and EnrollmentScreen action excerpts. Full Android InvitationScreens and deeper API/legacy paths still pending.
- Opened contact sheet assembled from actual IOS-013/008/034/036/028 and M3E-002/003/007 images; individual high-resolution visual and motion review still required before implementation. No new app rendering.
- Next source-specific design work: staff assignments/admin provisioning, oversight, school calendar, timetable, enrollment pauses; then all finance and communications routes and account/security. Parent and Teacher detailed specifications follow Admin. All acceptance remains OPEN. No product implementation or CI performed.

## 2026-12-04 — Staff & Oversight checkpoint
- Added 29–31: staff directory/profile, direct provisioning, native profile creation, advanced assignments/substitutes, grant editor/deactivation, class list/dashboard/student monitor, exact source actions and proposed native presentation, acceptance scenarios.
- Reviewed source: StaffWorkspace, DirectStaffForm, StaffProvisionOnly, StaffAssignments, StaffAccess, AdminClassMonitor, Android StaffAssignmentsScreen, StaffAccessScreen, SchoolWorkspace, SchoolRoutes, identity/assignment/class-monitor contracts, staffProvisioning/capabilities/class-monitor server and prior owner decisions in 2026-11-23-admin-class-oversight-design.md. Read test source; no tests executed.
- Gaps: Android direct-account provisioning and class-first monitor not found in inspected native routing; Android assignment creation differs from web. Web local staff search/counts cover loaded pages; monitor exam count label and access/oversight route guards need runtime review. Proposed UI does not widen capabilities. Individual references and motion still pending, no new captures.
- Next: School Calendar & Timetable source-specific specs, then Enrollment Stops; finance, communication, remaining account/security; then Parent and Teacher. All visual acceptance OPEN; no application or backend changes.

## Owner visual correction — 2026-12-04
- Added 32_NATIVE_VISUAL_REVIEW_GATE.md and reconciled design constitution, platform specs, QA, decisions and Staff spec. Prior generic wireframes not accepted; all earlier proposals require high-fidelity dual-platform visual review. Source documentation retained.
- Native iOS is design target; PWA architecture decision remains OPEN. All visuals remain OPEN. No product implementation. Next: Staff pair correction and review before continuing Calendar/Timetable under new gate.

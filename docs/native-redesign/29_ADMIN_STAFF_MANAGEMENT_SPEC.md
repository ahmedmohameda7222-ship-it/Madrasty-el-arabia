# A07 — Staff management, provisioning and assignments

**Status:** detailed design proposal, 2026-12-04. Pinned production source `b90fab0bec705b4bf25eb8e43f4f6f8eaa6de77a`. Design-only. No implementation authorized; all visual/runtime acceptance OPEN. Dimensions are local design recipes; native components, source actions and actual platform capability take precedence.

## Scope and evidence
Web: apps/web/src/features/school/StaffWorkspace.tsx 28–126, DirectStaffForm.tsx, StaffProvisionOnly.tsx, StaffAssignments.tsx 63–279, ClassTeachersPanel.tsx (see 28); apps/web/src/app/[locale]/school/more/assignments/page.tsx. Android: apps/android/app/src/main/java/de/madrasty/app/school/StaffAssignmentsScreen.kt 53–290 and identity/SchoolWorkspace.kt (Assignments route). Contracts packages/contracts/src/identity.ts 23–46, school/assignments.ts; server/identity/staffProvisioning.ts. Source behavior is not a claim that runtime verification passed.
## Design approach
Keep personnel directory, account provisioning and class assignments separate concepts. Reuse 25 directory patterns; iOS functional glass controls/opaque content, Android Material 3. Reject an all-in-one form with every permission and assignment visible: lengthy, difficult to review and easily confused. Reject generic duplicate class management screens. Proposed focused directory → person detail → contextual edit, and class-scoped assignment details. Shared design direction already selected; specific composition still pending owner review.
## Entry points
| Path / role | Actual behavior and guard |
|---|---|
| /{locale}/school/more/assignments | school.manage OR academics.supervise OR staff.invite; management uses StaffWorkspace |
| invite-only role | StaffProvisionOnly, teacher creation only; no directory, class selector or admin creation |
| advanced=1 & class={id}&year={id} | StaffAssignments, class context; preserve profile and assignment segments |
| class without advanced=1 | redirect to classes preserving year/class |
| class teacher panel | existing simple class assignment and advanced link, see 28 |
| Android More → StaffAssignmentsScreen | school OR academic; source profile and assignment modes; no confirmed direct provisioning route; no invite-only equivalent found in inspected SchoolWorkspace |
Do not invent direct staff provisioning for Android or grant access from appearance. Owner must decide whether to align platform functionality as a separate task.
## Staff directory
| Region | iOS | Android | Behavior |
|---|---|---|---|
| Header | large title 34/41, trailing 44 glass add / anchored menu | M3 app bar 32/40 heading, 48 create action | Lehrkräfte und Verwaltung / المدرسون والإدارة; teacher add primary; admin only canCreateAdmin; no duplicate FAB |
| Counters | text-first three values 28/34, labels 13/18 | tonal group if source data supports | web counts are loaded personnel only, not server totals; label as loaded/provisional while cursor present; do not introduce native metrics unsupported by source |
| Search | 48 pill with clear | Material field/search action | web simple local name/email filter of loaded rows; advanced and Android server search explicit; max120 per server contract. Do not promise whole-directory local search while more pages exist |
| List | avatar 40, row min60, name 17, email/role 13–15, chevron | Material ListItem 72+ | real teacher/admin role, no invented portrait; full row opens detail; no status color without text |
| More | text link | TextButton | cursor only; retain list and local filter; prevent duplicate load proposed |
| Profile | push detail, or wide two-pane | Material detail / adaptive panes | name, actual role, disabled/active source status, email/phone, employment dates; not the guardian account access editor |
| Edit | contextual Edit button, focused sheet | M3 bottom sheet/form | teacher or canCreateAdmin web; source simple name/email/phone fields, preserves role/title/dates/account/revision in request |
| Classes and assignments | single text disclosure | source route only | teacher link to /more/classes on web (not a teacher-specific deep link); no unsupported Android callback |
Source web defaults to first selected record on large workspace; on phone list-first and explicit detail selection is proposed visual navigation, not a change to data. Distinguish loading/error from true empty; current simple web starts with [] and may briefly display no results: target show loading instead, verify implementation later. Retain search, selected person, list offset on back. No editing an old record while target changes.
## Create account — web DirectStaffForm
Large sheet or full screen for keyboard and admin grant list. Title identifies teacher/admin. 16–20 inset, 24 section gaps, persistent labels, one filled 50 iOS / 48–56 M3 CTA and Cancel; if present duplicate Cancel controls become one accessible exit. Show mandatory password note: **permanent, not temporary; holder can change later**. No real credentials in fixtures, screenshots, telemetry, docs or stored drafts. Mask input, use password keyboard/autofill semantics, no password in confirmation/result. Clear sensitive data on exit/success.
| Field/action | Contract |
|---|---|
| Name | trimmed 1–200 required |
| Email | valid <=254, lowercase via contract, LTR, required |
| Password | 12–128 required; masked |
| Phone | optional <=48 |
| Correspondence language | de/ar, source default UI locale |
| School year | teacher with canAssignClasses only; active or first nonclosed default; year change clears class |
| Class | optional; disabled without year; no class is valid |
| Admin grants | only admin + canCreateAdmin; unchecked initially; actual capabilityKeys except access.manage; no role escalation preset |
| Create account | explicit submit /staff/provision; busy disabled, errors retain nonsecret context; no fake activation or automatic invitation |
| Cancel | clean exit/dirty confirmation proposed; never sends request |
Invite-only: no directory, no class picker, no admin creation; successful teacher creation shows source result and resets form. Web teacher class placement uses source server primary/support decision, not a teacher role picker. Server preflights authorization and repeats checks; identity provider and DB are separate operations, server attempts cleanup on DB failure. UI must never promise cross-system atomicity or display created account before confirmed response.
## Advanced staff profile (distinct from direct account)
Web StaffAssignments ProfileForm edits selected profile: name 200, role read-only, Arabic/German job title 120 each required, email 254 optional, phone 48 optional, account selection disabled if already linked, activeFrom required, activeUntil optional > activeFrom, revision. Existing selected account preserved. Android StaffProfileForm supports POST/PATCH profile, role choices from actual assignmentRoles, title fields, account binding if unlinked and date fields; do not mislabel profile-only creation as login account creation. Preserve native actual choices subject to server; role mutation restrictions require runtime verification. Provide source error for forbidden rather than bypassing.
## Class assignment workspace
Header class/year selector, current assignments as flat rows; name, localized role/subject where source, date range ending exclusive, revoked state, capability list, substitutes. Source simple web labels primary/support as Lehrkraft; respect one teacher type (do not invent German hierarchy). iOS contextual menu for four actions; Android M3 menu/expanded row. Min44/48 hit target. No action when revoked.
| Action | Web source | Android source |
|---|---|---|
| Select year/class | selects, clear stale rows when changing | source chips, same scope |
| New assignment | active linked teachers; dates required; automatically primary if no leader else support, no capability picker | staff selection, primary/subject, subject required when subject; explicit capabilities, from/until required; people filtered linked/not disabled in native code (role eligibility to verify) |
| Replace | select different teacher, start and end date; explicit capabilities; subject excludes attendance.mark/approve | replacement staff/start/capabilities subset from original; no end field in replacement mode; actual request shape retained |
| Change end | untilExclusive only, revision | untilExclusive only, date range validation |
| Revoke | explicit action and save sends revoke:true and revision | explicit source submit; design use destructive confirmation; no delete |
| Substitute | different teacher, start/end, capabilities restricted to original | staff/date range/capabilities subset; source doesn't visibly exclude original in form, verify server constraints |
| Close/cancel | closes operation, preserve class | same logical behavior, no pending mutation |
| History | revoked rows and substitute date ranges from source | same actual data; no unsupported edit on substitute |
Existing assignment capabilities: attendance.read, attendance.mark, attendance.approve, academics.plan, academics.log, academics.grade, academics.publish, comms.class. Nonempty unique selection, valid date range from < untilExclusive, subject consistency. Web new support omits attendance.mark/approve automatically. Never silently add capability from another assignment. Context summary shows selected person/class and exact effective dates before submit. Sensitive writes confirmed only; stale revision error prompts explicit reload/review, not auto retry of altered grant.
## States / evidence plan
S01 directory full/empty/loading/error; S02 local search partial pages, advanced explicit search/paging; S03 teacher/admin selected and role-specific edit; S04 simple profile validation/confirmed update; S05 root vs limited admin creation; S06 invite-only teacher form no class/admin; S07 permanent password masked validation and no leakage; S08 no class/selected class/nonclosed year and failure; S09 admin explicit grants without access.manage; S10 advanced profile linked/unlinked; S11 native profile-only creation vs web provisioning; S12 year/class deep link and redirect; S13 new assignment first/next leader web; S14 native primary/subject/capability selection; S15 replace/end/substitute/revoke each valid/fail/pending; S16 revoked no actions; S17 stale revision and preserve context; S18 long Arabic/German name/date, keyboard, 320/390/430 and 200% text. Actual source routes and mock-only fixtures; 8 applicable platform/locale/theme variants; full-resolution visual evidence later.
## References / gaps
Use prior inspected Contacts/profile and grouped form references (25/26), IOS-039/PRO-042 for lists and M3E-002/003/007/008 for controls. Individual matching full-res and motion review remains required; no fresh reference inspection claimed. Native direct-account parity, native role picker and assignment eligibility need owner/runtime resolution. 

## Superseding visual correction (owner, 2026-12-04)
See 32_NATIVE_VISUAL_REVIEW_GATE.md. Previous generic flat Staff mockup rejected. iOS directory uses inset rounded overview and personnel groups, continuous corners, inset separators, SF-style iconography, floating glass controls; Android uses its own rounded tonal groups/connected list, M3 top bar and full-width navigation. Do not interpret 'flat rows' as exposed ungrouped rows on canvas. Source control/gate mapping unchanged. Separate high-fidelity proposals and platform reference images required; no visual acceptance yet.

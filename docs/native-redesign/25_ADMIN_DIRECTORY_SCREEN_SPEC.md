# A03 — Students, families and person records

**Status:** detailed design proposal, 2026-12-04. Production source checkpoint `b90fab0bec705b4bf25eb8e43f4f6f8eaa6de77a`. Design-only; no route accepted, no implementation authorized. All dimensions below are project design recipes; verify actual platform components and rendering.

## Sources
Web: apps/web/src/features/school/Families.tsx (76–148 directory, 149–310 profile/relationships), FamilyGroups.tsx (24–86), FamilyPeople.tsx (9–24), NewFamily.tsx, identity/GuardianInviteManager.tsx. Android: apps/android/app/src/main/java/de/madrasty/app/school/FamiliesScreen.kt (49–308), FamilyGroupScreen.kt (21–108), FamilyWizard.kt. Contracts: packages/contracts/src/school/families.ts. Wrapper and capabilities: 22_SOURCE_ROUTE_MATRIX.md. Android currently has direct New Family button, separate import action and family/guardian tabs; web uses plus action menu. Do not copy web-only controls into Android without mapping its actual path.

## Directory anatomy
| Region | iOS | Android | Behavior |
|---|---|---|---|
| Header | large title 34/41, trailing 44 glass +, compact on scroll | 32/40 heading or M3 app bar, 48 icon action or existing filled create action | title Schüler und Familien / الطلاب والأسر; no duplicate add action |
| Overview | 2 text-first metrics in one group, value 28, label 13 | M3 tonal group with two values | Web activeStudents/families buttons switch corresponding mode; keep clickability here, unlike static Home KPIs |
| Mode | inset segmented control 40–44 high, selected pill | Material single-choice segment or source FilterChips min 48 hit | students/families; guardians-without-family is secondary route, not a third equal top-level tab |
| Search | 48 high pill, icon, clear action, persistent accessible label | M3 SearchBar / field; existing explicit search on Android | Web query 120 chars, family debounce 250ms; preserve queries and current filter on back |
| Filter | 44 icon/text, optional active count only meaningful | 48 filter action and active chips | Students only where source supports filters: state all/active/inactive, class all/none/specific; class load error retry |
| Student row | 64–76 variable; 40 avatar, 12 gap, 17 name, 13–15 number/class/status, trailing chevron | ListItem 72+ variable, 40 avatar, title/supporting text | entire row opens student profile; no extra click on avatar |
| Family row | same; family icon, name, childCount/guardianCount | Material list, tonal icon | opens group profile; no sensitive family situation shown in list |
| Ungrouped guardian | grouped row after families, optional count | ListItem | opens legacy list, not unlinked-access grant |
| Pagination | text “Weitere Ergebnisse” / نتائج إضافية | TextButton | only when cursor exists; retain prior rows and failure locally |
Use flat content with a subtle grouped surface only when helpful. No per-person card frame, chart, random avatar photo, multicolored status badges, or duplicate controls. No unsupported alphabetical index or contact-call buttons. At 320 wrap metadata instead of hiding state. Search retention must match actual source state; if Android lacks equivalent retention, explicitly mark proposed presentation improvement.

## Entry and actions
| Trigger | Source mapping | Proposed presentation |
|---|---|---|
| Header + (web) | toggles add menu | anchored glass menu with four existing actions, dismiss outside/Back |
| Neue Familie hinzufügen | students?view=guardians&add=family | large bottom-up wizard; see 26 |
| Kind zur Familie hinzufügen | students?view=guardians&familyAction=child | family selection then group Add Child sheet; no duplicate generic workflow |
| Person zur Familie hinzufügen | students?view=guardians&familyAction=guardian | family selection then group Add Guardian sheet |
| Familien importieren | students/import | full-screen guided import, see 27 |
| Android + Neue Familie | FamiliesScreen wizard flag | single prominent Material create action, open expanded modal; import remains text action if callback present |
| Select metric/segment | list("students"/"guardians") web | same directory, update selection; no fake network in prototype |
| Student | students?student={id}&view=students | push profile |
| Family | students?family={id}&view=guardians | push family detail |
| Ungrouped guardian | view=legacy | push scoped legacy directory |
| Guardian | guardian={id}&view=guardians | push profile |
| Back | source back/fromFamily/forStudent context | restore prior list/group and query; not always Home |
All under /{locale}/school. Directory requires students.manage for web Admin; no visibility expansion. Android source callbacks may differ; test role conditions at eventual native integration.

## Student / guardian profile
Profile header avatar 64–72, name 28, role and ID/class as metadata. Do not introduce phone, chat or mail shortcuts merely because a Contacts reference has them. Show read values in grouped rows with one Edit action opening sheet; preserve the existing ProfileForm fields, validation and revision (presentation change only). No duplicate editable and read-only form visible.
| Existing field/action | Control and behavior |
|---|---|
| Name | persistent labeled text, required <=200 |
| Student ID / current class | read-only bidi isolated metadata |
| Student active/inactive | single-choice row / Material radio, source values only |
| Birth date | optional native date selection, 1900-01-01 through today |
| Guardian emergency address | optional multiline max 500 |
| Guardian email | LTR email, max 254 per contract; read-only when linkedAccount; explain why |
| Phone | optional LTR tel, max 48 |
| Correspondence language | Deutsch/العربية selection, distinct from app locale |
| Save / Cancel | iOS blue capsule 50 / M3 filled 48; no final success until confirmed; cancel preserves previous record |
| Family memberships | clickable list to family group |
| Guardian relationships | name + relationship + access state, push linked profile with initialLink focus |
| Assign guardian | students?view=guardians&forStudent={id}; select person then scoped link form |
| Enroll in class | more/classes?student={id}; preserve selection |
| Payment responsibility | more/fee-settings?student={id}; financeIssue only |
| Invoices | more/invoices?student={id}; financeRead only |
| Student oversight | more/oversight?class={id}&student={id}; oversight && currentClass only |
| Enrollment pauses | more/enrollment-stops?student={id}; stops only |
Web profile actions read above; Android has payer/invoice/stops callbacks only if available, enrollment and guardian links. Map other navigation only if source supports. Group action sections: identity, family relationships, school enrollment, finance (conditional), oversight/pauses (conditional). Text/list actions rather than a grid of 6 filled buttons.

## Family profile
Header: family icon, name, counts, trailing Edit. Children group, Guardians group, Access group. Rows 60–76, group spacing 24, no nested cards. 
- Edit family: sheet name + optional situation, save/cancel. Situation options unknown/together/separated/divorced/single/other; never changes access by itself.
- Child row opens student profile; payer text action only financeIssue. Guardian row opens guardian profile, account activated/not active distinct from access.
- Add child/guardian: select existing/new (web segments, Android separate source actions), show eligible picker or new form. Existing excludes current members, does not overwrite person; attach explicitly saves membership, **not child-data access**.
- New child: name, birth, year/class, guardian access states and relationship, require at least one approved per contract; no auto-grant.
- New guardian: name, email, phone, birth, address, language; after creation no child-data access until explicit links. Show source notice.
- Access rows: child + guardian + relationship + pending/approved/revoked; push guardian record, do not make group membership a permission toggle.
- Legacy guardian without group: preserve AddFamilyChildForm path and actual fields; inspect detailed legacy contract before implementing.

## Relationship editor
Per-link states pending/approved/revoked; use plain status text + semantic icon only where meaningful. Pending exposes approve, non-revoked exposes revoke. Open scoped confirmation sheet with child identity and required reason <=400; revoke uses destructive label, not a generic delete. New link: existing student picker, optional explicit immediate approval checkbox, required reason if immediate. No auto approval, no prechecked consent. Preserve selection and reason on failure. Deep link initialLink focus. Guardian invitation manager appears only when at least one approved link, then actual account/invite state determines actions (27). No success before acknowledgement. 

## Design references
Contact sheet assembled from actual handoff IOS-013 Contacts profile (clear identity hierarchy, restrained grouped rows), IOS-028 Mail search (search prominence/context), IOS-008 Calendar form (persistent labels, grouped controls), IOS-034 Notes sheet (context remains visible), IOS-036 Photos sheet (detent and rounded surface), M3E-002/003 (button shape hierarchy), M3E-007 (short contextual menu). Observed in montage; full-size reference and motion review required per implementation task. Do not copy contacts-only call icons, photo share actions or Apple/Google colors.

## Acceptance scenes
D01 populated student list; D02 family list; D03 ungrouped; D04 search, no match, clear/restore; D05 state/class filter, none, failed class read; D06 loading/error/empty/pagination and append error; D07 add-menu four actions; D08 group list selected for add member; D09 family profile and edit; D10 attach existing exclusion and no access; D11 create child; D12 create guardian without grant; D13 student edit; D14 guardian linked email readonly; D15 pending approve/revoke reason; D16 new pending/immediate approval; D17 missing/failed permission; D18 no family legacy child; D19 actual back/preserved search; D20 long name, mixed Arabic/DE/ID and 200% text. Capture role/platform matrix and actual button paths; add scene mappings to checklist before execution. No new business features.

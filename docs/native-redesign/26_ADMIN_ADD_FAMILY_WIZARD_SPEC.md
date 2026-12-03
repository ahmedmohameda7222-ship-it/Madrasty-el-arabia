# A04 — Add Family: large native sheet with explicit access review

**Status:** detailed design proposal, 2026-12-04. Production source checkpoint `b90fab0bec705b4bf25eb8e43f4f6f8eaa6de77a`. Design-only; no route accepted, no implementation authorized. All dimensions below are project design recipes; verify actual platform components and rendering.

Owner required bottom-up large modal, not inline page. The current NewFamilyForm is 5 source steps. Keep five until explicitly approved otherwise; a visual condensation to 4 could combine name and guardians, but raises scroll/validation burden and must not remove review or any fields. This is a proposed 5-step layout, not a newly invented workflow.

## Sources
Web apps/web/src/features/school/NewFamily.tsx 90–185; FamilyPeople.tsx; Families.tsx creation routing. Android app/src/main/java/de/madrasty/app/school/FamilyWizard.kt, FamiliesScreen.kt. packages/contracts/src/school/families.ts 31–58. Inspect source-side capability and API errors again during implementation. Actual reference montage IOS-008,034,036; M3E-002/003/007.

## Presentation contract
| Property | iOS | Android |
|---|---|---|
| Entry | Home family action or directory + → New Family | Home existing family callback or Families create |
| Surface | Large bottom-up sheet, top radius 32, canvas behind visible under scrim | expanded ModalBottomSheet, top radius 28, tonal surface |
| Height | ~90–96% available, full screen only when keyboard/large text demands | expanded natural height with IME and system Back |
| Header | grabber 36x5 visual, title 22/28, Close 44 | native drag handle, titleLarge, Close 48 target |
| Progress | “Schritt 1 von 5” and slim linear track, no 5 tiny clickable numbered circles | Material linear indicator + same label |
| Body | single scroll region, 16–20 inset, 24 section gaps, grouped rows | single LazyColumn/scroll content, 16 inset, Material fields |
| Footer | pinned previous/cancel text and 50 primary capsule, above safe area/IME | pinned text/back and FilledButton min48, above IME |
| Focus | entering first meaningful control; don't open keyboard automatically on every step | same semantic intent |
| Back/close | Back prior step, Close exits; dirty cancel confirm proposed UX | system Back prior step / close confirmation; do not silently discard |
| Motion | 300–450ms interruptible spring-like, reduced motion immediate | native sheet motion, predictive Back where supported |
One modal/scrim. Existing person search uses a drill-in region within same sheet (return restores draft) rather than nested full modal. No background interaction. Actual URL/query semantics retained, including deep-link entry. Save result closes sheet to actual created family profile, only after confirmed response. Failure keeps draft and selected links.

## Step 1 — Familie / الأسرة
- Text field Familienname / اسم الأسرة required, <=200 trimmed.
- Single-select optional family situation, default unknown; options together/separated/divorced/single/other. Use labeled row + chooser (iOS), native select/menu (Android).
- Quiet privacy note: situation does not change rights, visible only to authorized student administrators.
- Cancel / Weiter. Validation inline, no auto creation. No needless title inside body repeating sheet title.

## Step 2 — Sorgeberechtigte / أولياء الأمور
One guardian group at a time with numbered heading only when several. First new draft default per source. “Vorhandene Person wählen” text/tonal action opens search region, search max120 and explicit Suchen where source; results show name and actual matching context, exclude already chosen. Selected existing record shown read-only with selected-name row and “Neue Person” reset. No overwriting existing info.
| Field | Control |
|---|---|
| Name | required <=200 |
| Email | optional (required for account), email keyboard, LTR, max254 per contract, duplicate email validation |
| Phone | optional tel <=48, LTR |
| Birth date | optional 1900-01-01 through today |
| Emergency address | optional multiline <=500 |
| Correspondence language | AR/DE, source locale default |
Add another guardian text + icon (max 8); remove individual draft only when more than one, clears associated links/payer in source. Distinguish removal of unsaved draft from revocation/deletion. Previous/Next; errors near affected person and accessible summary; don't advance invalid state.

## Step 3 — Kinder / الأطفال
Year scope picker (source years; changing year clears class selections). Each child group: existing picker or new entry, required name <=200, optional birth date, class optional, class selector disabled until year. Existing child read-only, no class or birth edits, existing selection clears draft links/payer. Add up to 25 children, remove when >1. Preserve all drafts on step back. Year/class unavailable show source error; never silently default to wrong class. No invented bulk autofill.

## Step 4 — Zuordnung / الروابط
For each child use a heading and one row per guardian, no matrix requiring horizontal scroll. Label relationship and access separately.
- Access choices none (default), pending, approved. **No automatic approval.** None hides relation. Pending/approved require relation not unspecified per source wizard validation; choices father/mother/legal/other (+ unspecified only as unselected source option).
- At least one approved guardian per child; display unmet requirement adjacent to child; do not substitute family membership.
- Payer picker only financeIssue and new child. Options approved guardians only or “Später festlegen”; no payer for existing child. Changing approval/removing guardian clears incompatible payer. Explain later changes and source school-month applicability.
- For existing records clarify no revocation of existing access here. Do not label none as revocation.
- Back/Next; validate links before review. No role toggles hidden in decorative card.

## Step 5 — Prüfen / المراجعة
Summary: family name, each child, selected/existing or class, each guardian relationship + exact link state, payer where selected. Grouped text rows, not cards inside cards; status text/icons not color alone. Source note: no invitation automatically sent. Required unchecked “Ich habe die Angaben und Berechtigungen geprüft” / راجعت البيانات والصلاحيات. Save only confirmed and not busy. One final CTA; previous step resets review confirmation. No send invites button in this wizard. Pending show same label + indicator, prevent duplicate, show failure inline, keep data. Success fixture returns created group, no actual write.

## Minimum interaction cases
W01 Home actual button opens modal; W02 directory actual + opens same modal; W03 create new one guardian/child all five stages; W04 select existing guardian/child; W05 duplicate person/email; W06 year change clears class; W07 max/min draft counts; W08 remove adult clears payer/links; W09 pending-only fails; W10 missing relationship fails; W11 permission absent hides payer; W12 payer becomes invalid on approval change; W13 review unchecked/checked/back reset; W14 busy/error and retry, no premature success; W15 successful mock and correct profile target; W16 cancel clean/dirty, Escape/Back/swipe, focus restored; W17 keyboard safe footer at 320, large text and long translated names; W18 deep link route and back. Five stages are intentionally more than 3–4 taps; measure fast existing-record selection and no avoidable extra navigation, not a 10-second promise for multi-person data entry.

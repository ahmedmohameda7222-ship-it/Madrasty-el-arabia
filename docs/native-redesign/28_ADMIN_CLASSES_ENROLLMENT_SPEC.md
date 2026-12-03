# A06 — Classes, class teacher assignment and enrollment

**Status:** detailed design proposal, 2026-12-04. Production source checkpoint `b90fab0bec705b4bf25eb8e43f4f6f8eaa6de77a`. Design-only; no route accepted, no implementation authorized. All dimensions below are project design recipes; verify actual platform components and rendering.

Web apps/web/src/features/school/Enrollments.tsx 73–360 and ClassTeachersPanel.tsx 36–118. Android school/EnrollmentScreen.kt 42–354. Wrapper school/more/classes/page.tsx, route matrix 22. Preserve actual differences: Android EnrollmentScreen uses year/class chips and existing create/roster/rollover controls; web includes ClassTeachersPanel and timetable/monitor links; do not add unverified Android destination merely for parity.

## Class workspace
One context header with selected school year and class; list of eligible classes or scoped selector, then selected class details. iOS large title 34, year pill/selection sheet and rows; Android M3 top app bar, filter chips/selection menu, ListItem and tonal grouping. No permanent empty forms dominating screen. 
| Control | Design | Source gate |
|---|---|---|
| School year | native picker, display date range | yearId; change clears class/rollover |
| Class select | searchable list only if local options can support it, otherwise picker | classId options for selected year |
| Create / Edit class | filled + or Edit row opens large/medium sheet | manageClasses && year not closed |
| Class code | LTR input, pattern A-Z0-9 then A-Z0-9_- up to24 | required, readonly when edit |
| Arabic/German name | separate labeled fields with explicit direction | both required <=120 |
| Capacity | numeric optional | 1–1000 |
| Save | fixed primary CTA + error/feedback | actual validation; preserve selected class after save |
| Class timetable | text/list disclosure | current && manageClasses; year/class + returnToClass=1 |
| Oversight | text/list disclosure | current && canMonitor; year/class |
| Class teachers | grouped list, add/advanced below | current && year && manageTeachers |
| Roster | context date, rows | current && classes && manageEnrollment |
| Rollover | distinct secondary action, full-screen workflow | manageEnrollment && year not closed; confirmation manageClasses |
No admin attendance editor exposed via this route; monitor is read view as source. Closed year read-only where source gates it. If class/year missing or API fails, show explicit context and retry instead of fabricated empty class.

## Class teachers (reviewed web)
Display visible teacher name once, source active label, no misleading duplicate subject rows. Add button only canManage, loaded, open year and assignable teacher exists. Add sheet: eligible active teacher with account, selected teacher, advanced dates optional collapsible with source defaults/bounds. Preserve actual automatic primary/support assignment and capability mapping (support omits attendance.mark/approve), **not user-editable new role controls**. Save/Cancel; confirmed result refreshes list. Advanced link /more/assignments?advanced=1&year={id}&class={id}; later staff spec must cover full permission editor. Closed year no add. No new delete/edit action on simple teacher rows.

## Roster
Context date required + Open action; show returned date and non-teaching day if applicable. Students 56–72 row name and number; existing actions History / Transfer / Withdraw accessible in short anchored menu or row details, not 3 full-width buttons per row. History is detail with effectiveFrom/until, class code, voided/reason from source. More if cursor. 
- Transfer/withdraw: selected student + current class, date required; destination class required for transfer and excludes current; reason required max400. Short sheet, clear explicit action, withdraw destructive treatment; cancel returns exact roster position. No fake immediate transfer; wait for confirmation and reload.
- Enroll: pick active students only; search and checkboxes, selection count, date required, max100, disabled if empty/busy. When coming from student profile, source preselects only active student if editable. Save then reset picks and refresh roster. No automatic date or class assignment from unsupported default.
- Android supports transfer/withdraw and selection chips; preserve actual callbacks and source history availability rather than inventing identical controls.
- No separate roster write for closed school year; do not use UI as security boundary.

## Year rollover (full-screen)
1. Select target year starting at/after source endsExclusive and not closed.
2. Map each source class to eligible target class using grouped rows.
3. Preview source changes/conflicts/noPlacement; row exception selector default/repeat/withdraw/skip/target, destination if repeat/target.
4. Confirm only manageClasses/confirmable, preview not confirmed, not dirty, zero conflicts, not busy. Any mapping/exception edit invalidates preview and requires new preview. Preserve confirmed result and revision.
Do not collapse into one-click promotion; large bulk action requires source review. No optimistic confirmation, no invented automatic mappings.

## Acceptance
C01 year unselected, chosen, changed; C02 create vs edit class, immutable code; C03 validation and failure; C04 closed year and restricted permissions; C05 class teacher empty/populated/add eligible/advanced dates; C06 source automatic primary/support and advanced link; C07 roster date/empty/non-teaching/load more; C08 history; C09 transfer required destination/date/reason; C10 withdraw confirmation; C11 active student multi-select, max100 and direct preselection; C12 successful mock refresh/error preservation; C13 rollover target options/mapping; C14 preview conflicts/dirty/exception; C15 confirm permission and result; C16 timetable/monitor return context; C17 long names, narrow screen, keyboard, all platform/locale/theme matrix. Capture real interaction path before/after; no production writes.

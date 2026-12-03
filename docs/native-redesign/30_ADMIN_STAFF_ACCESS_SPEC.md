# A08 — Staff access, grants and deactivation

**Status:** detailed design proposal, 2026-12-04. Pinned production source `b90fab0bec705b4bf25eb8e43f4f6f8eaa6de77a`. Design-only. No implementation authorized; all visual/runtime acceptance OPEN. Dimensions are local design recipes; native components, source actions and actual platform capability take precedence.

Separate high-risk workspace from ordinary staff profile edits. Web apps/web/src/features/identity/StaffAccess.tsx 100–291 and staff/access/page.tsx; Android identity/StaffAccessScreen.kt 78–248 and SchoolWorkspace.kt; server/access/capabilities.ts 1–117. Source wrapper uses mayProvisionAdmin (verified original Hauptadmin, admin AAL2); API reads require access.manage, replace also checks is_hauptadmin and rejects own account. Menu permission discrepancy recorded in 22; do not treat capability presence alone as authorization. No policy changes in this design.

## Presentation
One full-screen flow: select staff → current permissions → edit draft → explicit Save. iOS large title and grouped checklist sections, Android M3 app bar and checkbox rows. No casual instant-save switches for real rights. Identity header email/account ID isolated LTR, verified MFA status text; quiet explanatory labels; separate role, grants, inboxes, and destructive actions. Keep security affordances distinct from profile edit. Large text wraps permission labels, not clipped. Select person with 44/48 row targets and existing cursor pagination; no invented search endpoint. Keep a single selection; source clears old draft, feedback and destructive dialog on target change. Proposed dirty-change guard before abandoning unsaved edits; no silent cross-target save.
| Existing field/action | Exact source behavior / design |
|---|---|
| Target picker | /staff/access-targets; email or ID, page more; select resets previous data |
| Verified MFA | actual summary.verifiedMfa, read-only |
| Roles | admin, teacher, guardian; guardian disabled; own-account editor disabled |
| Removing admin | draft clears capabilities and inbox assignments; show explicit consequence before save; does not mutate until save |
| Admin capability checklist | access.manage, school.manage, students.manage, staff.invite, attendance.supervise, academics.supervise, comms.publish, finance.read, finance.issue, finance.post, finance.export, bank.configure |
| access.manage | cannot add when target lacks verified MFA; existing grant may be removed; no date input for this grant; preserve original server/root guard |
| Other grant dates | validFrom and optional validUntil; checked grant reveals two fields; web datetime-local converts ISO, native ISO text fields currently; use native date/time picker only if preserving timestamp/zone and optional end |
| Inboxes | student_affairs and accounts; admin persona only, separate from general capabilities; same dated grant behavior |
| Reauthentication | web link to /account/security; Android source explanatory access_reauth text; do not add unverified native route |
| Save | PATCH /staff/{target}/grants with revision, full validated draft; disabled busy/self; confirmed response updates saved summary |
| Deactivate staff | scope=staff, reason required trimmed 4–400, source explains family/guardian access distinction |
| Deactivate account | scope=account, separate action and consequences; reason 4–400 |
| Cancel | dismiss confirmation without write; no automatic commit |
Destructive actions at end, text in error color, not primary filled alongside Save. iOS destructive confirmation sheet/dialog with target identity and explicit scope; Android AlertDialog with reason field and confirm/cancel. Do not conflate disabling staff with deactivating whole account; no new reinstate action. Source staff deactivation backend lifecycle semantics to inspect before actual implementation; use exact existing copy. No password, secret or real account data in preview. Any permission change remains pending until backend confirms. Conflict/403 reauth/validation/unavailable are distinct. Do not optimistically toggle saved roles or remove target from list until confirmed. Preserve draft on failure, allow reload and compare; never automatically overwrite fresh revision.
## QA scenarios
G01 root AAL2 access; G02 nonroot access.manage menu mismatch/403; G03 AAL1 redirect; G04 targets loading/empty/paging/error; G05 target change clears state; G06 own account disabled and no destructive actions; G07 guardian role immutable; G08 admin removal clears draft grants/inboxes; G09 MFA false blocks new access.manage, existing removal available; G10 all actual grant keys and two inboxes; G11 dates optional/invalid/bidi/time zone, no access.manage dates; G12 save pending/confirmed/failure/stale revision; G13 staff deactivation vs account deactivation distinct, reason boundaries and explicit cancel; G14 no duplicate write; G15 narrow screen/keyboard/large text/reduced motion and RTL; G16 unauthorized raw request regression planned (not executed). Check all conditions on actual controls, not only external scene selector. No real security changes.

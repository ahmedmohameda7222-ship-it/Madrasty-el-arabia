# A05 — Family import, review and invitations

**Status:** detailed design proposal, 2026-12-04. Production source checkpoint `b90fab0bec705b4bf25eb8e43f4f6f8eaa6de77a`. Design-only; no route accepted, no implementation authorized. All dimensions below are project design recipes; verify actual platform components and rendering.

Sources: apps/web/src/features/school/FamilyImport.tsx (79–316), identity/Invitations.tsx 114–211, identity/GuardianInviteManager.tsx; Android school/ImportScreen.kt and identity/InvitationScreens.kt (native invitation detail to inspect fully before execution); route wrappers per 22. Existing import source is file → mapping → review/decisions → receipt. The design is a full-screen guided flow, not a sheet stack. Use neutral file/status iconography, no simulated upload progress percentage unless known.

## Import
| Stage / action | iOS | Android | Contract |
|---|---|---|---|
| Start | compact file row, native file chooser, templates/history if present | document picker and Material file row | CSV/XLSX, 2.5 MB maximum in web; selected filename before explicit upload; preserve previous import history/job |
| Resume history | grouped earlier imports and continue/receipt rows | Material list | existing job ID, resume appropriate stage |
| Upload | filled capsule | filled button | disabled until file; busy and error, no duplicate |
| Mapping | full-screen section “Zuordnung”, two aligned columns label/source column on wide screens, stacked on narrow | Material fields | worksheet/delimiter only when inspection supplies; required mapping, optional labels, actual source options; no silent inference of consent |
| Mapping action | one primary/tonal next | same | review mapping, preserve errors |
| Review | count summary by actual disposition, filter row, flat import rows, conflict reasons and column labels | tonal count group, filter, ListItems | source counts; web 40 per expansion, Android 30; no fake chart or hide conflict |
| Decision | inline drill-in or medium sheet for one row | expanded row/modal | approve, skip, restore only revoked; match guardian/student only row.display; search and explicit matched record; payer keep/yes/no only source field; save decision |
| Commit | pinned confirmation checkbox, edit columns text, filled commit | same M3 | require checked links review, no conflict/revoked remaining, new+existing>0, not pending, exact reviewed revision |
| Receipt | focal result with rows committed, links created, eligible guardians; text note | tonal result | only after confirmed/mock result; no auto invitation; if eligible show link to batch |
| New import | text secondary action | TextButton | resets flow using source semantics, existing history remains |
Mapping labels and choices must come from actual importColumns and copy in source; full mapping field enumeration in implementation task, not invented here. Long filenames wrap, horizontal table avoided on phone. Error never loses uploaded job reference. Restore selected worksheet/delimiter and row decisions on resume if source supports. Batch writes and restored links require review; no optimistic final result.

## Invitation management
Entry from individual guardian with at least one approved link, or import receipt batch / students?batchId=... / students?invite=...; staff/invitations legacy redirects into students. Source handles validity and delivery independently. Do not claim active account on delivery.
| Action/state | Proposed presentation | Source rule |
|---|---|---|
| Individual account status | quiet row in guardian detail | linked account active; otherwise latest validity pending/expired/replaced/revoked/activated or no invite |
| Send invite | filled/tonal contextual action | only no linkedAccount/no latest/not loading; actual approved-link guard; use source correspondence locale; no automatic send |
| Reissue | row action opens short sheet | pending/expired only when unlinked in manager; optional corrected email LTR, explicit confirm; source revision |
| Batch recipients | selectable rows name/email/locale, selection count, pinned send | source eligible guardians, explicit checkboxes, max100, paging 50 |
| Batch result | issued/alreadyPending counts in confirmation surface | actual response only; no invented delivered count |
| Invitation list | status filter and flat rows | validity filter pending/expired/replaced/revoked/activated; kind, validity, delivery shown separately; paging 25 |
| Reissue batch row | short edit/confirm sheet | source pending/expired; optional corrected email, close |
| Read errors | inline retry where source supports, no empty while failed | don't erase context or show no invite on failed read |
Record staff invite-only reachability mismatch from 22, no new route/capability. Actual invitation landing remains later public/auth phase. 
## Acceptance
I01 file none/invalid/selected; I02 history/resume; I03 upload pending/failure; I04 worksheet/delimiter mapping and required options; I05 populated preview and filter/empty; I06 conflict/revoked decision; I07 match search/no match/select; I08 payer option; I09 commit blocked until review and valid counts; I10 failure/stale revision preserve context; I11 receipt with/without eligible; I12 new import; V01 individual invite no account/no prior; V02 active no send; V03 pending/expired reissue; V04 revoked/replaced/activated display; V05 corrected email and failure; V06 batch select/limit/paging; V07 result counts; V08 delivery failure separate from validity; V09 deep links and restricted staff. Source-supported buttons only, no real file upload/invite in preview.

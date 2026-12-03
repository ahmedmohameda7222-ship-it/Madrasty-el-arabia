# A02 — Admin Tasks & Work Queue design contract

Status: PROPOSED. Begins only after Admin Home. Source: WorkQueues.tsx 14–29, 69–118, 172–239; SchoolHomeScreen.kt AdminTasksScreen; school/home/tasks/page.tsx and school/home/queues/[key]/page.tsx; server/school/work-queues.ts 10–42, 73–94; contracts/school/work-queues.ts. Main checkpoint b90fab0bec705b4bf25eb8e43f4f6f8eaa6de77a.

## Tasks overview
One compact screen: back/large title, date context, date picker, list of open queue categories with numeric trailing values, unavailable rows with “Nicht verfügbar”/“غير متاح”, then expandable zero-count list. No fake checkbox to mark tasks done; category opens actual records. Source returns six active queue categories, seven contract keys including legacy noncontinuation excluded from current dashboard. Preserve server priority, not arbitrary numerical sorting. Do not duplicate active rows inside “Alle Aufgaben” as the baseline override currently does. Empty is real only when no ready-positive or unavailable queues exist.

| Element | iOS | Android | Action |
|---|---|---|---|
| Back | glass 44 chevron + accessible text | app bar up | return Home preserving date/scroll |
| Date | grouped date row, native picker | Material date field/picker | select draft date; keep apply explicit where source requires |
| Apply | blue filled capsule 50h | FilledButton 48dp | source asOf filter; pending visible, existing result not silently replaced |
| Current/reset | only if source supports; native text action | source Android current button | reset selected date/draft, not remove records |
| Ready count row | flat/inset list 56+; count and chevron | ListItem 56/72 | push matching queue with asOf |
| Unavailable count | label, muted unavailable text, no chevron | nonclickable list item | never show zero or fake retry button absent from source |
| All tasks | disclosure row 44+ | expandable group | expose only zero-count rows |
| Queue item | title and supporting detail, 56+ | ListItem 72 | navigate exact target, no invented status control |
| More items | text action at list end | TextButton | only next cursor, busy prevents duplicate; failure remains recoverable |
| Retry | clear action in error state | equivalent | retry source read; forbidden no retry if access cannot resolve |

## Queue mapping (source server priority after omitted legacy key)
| Key | DE title | AR title | Eligibility source | Item target |
|---|---|---|---|---|
| unapproved_attendance | Offene Anwesenheitsfreigaben | حضور بانتظار الاعتماد | attendance.supervise | /more/attendance?class={classId}&date={date}, obey redirect |
| bounced_invites | Nicht zugestellte Einladungen | دعوات تعذّر تسليمها | students.manage OR staff.invite | /students?invite={invitationId} |
| settlement_review | Zahlungen zur Prüfung | مدفوعات للمراجعة | finance_receipt_staff() | /more/receipts?receipt={receiptId} |
| guardian_links | Familienverknüpfungen zur Prüfung | روابط الأسر للمراجعة | students.manage | /students?guardian={guardianId}&link={linkId} |
| class_assignments | Klassen mit fehlendem Einsatz | فصول ينقصها تكليف | staff_editor() | /more/assignments?year={yearId}&class={classId}; source redirects to class unless advanced=1 |
| family_imports | Offene Familienimporte | دفعات استيراد مفتوحة | students.manage | /students/import?job={jobId} |
| noncontinuation_requests | Anträge zur Abmeldung | طلبات وقف القيد | enrollment_stop_staff() | contract and target exist, excluded from current dashboard by server and frontend; preserve separate stop workspace, don't add card |

Target prefix /{locale}/school. Queue path /home/queues/{key}?asOf={source date}. Both tasks and queue require admin; API further controls individual queue eligibility. Do not show forbidden items under role-only assumption.

## States and tests
T01 active/open count categories; T02 all zero; T03 partial unavailable; T04 all unavailable; T05 date change and restore; T06 no access; T07 setupRequired; T08 loading/error; T09 long German/Arabic names and counts; Q01 list, Q02 empty at date, Q03 paginated, Q04 more busy, Q05 append failure/retry, Q06 forbidden (401/403/404), Q07 initial read error, Q08 each target mapped, Q09 return with date and scroll. 
Source detail and date must be retained. Verify queue destination when selecting actual row, not direct scene selector. Date picker should not create new dates or actions. For quick workflow measure Home → tasks → category → item (3 taps) after seeded ready data. No status mutating actions in queue list unless source; no backend.
## References
IOS-039 counts and list hierarchy; PRO-042 task group and unboxed rows; M3E-008 navigation. Before implementation open further exact reference originals and relevant motion and record observations per scene. No copied completion affordance from Things.

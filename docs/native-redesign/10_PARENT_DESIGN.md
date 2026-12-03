# Parent / Guardian experience

**Status:** Design proposal for owner review, 2026-12-03. No implementation authorized by this document. Values are project recipes, not claims of Apple or Google requirements. See 18_DECISIONS.md.

Start only after Admin signoff. Source SchoolHome.tsx GuardianHome: authorized children scope, child hero/name/class, today's lessons, weekly timetable. Do not introduce payment capability, invented academic metrics or extra dashboard cards.
| Screen/route family | Visual layout | Interaction |
|---|---|---|
| home | child picker, child profile hero, schedule agenda | scope sheet then profile/timetable push; empty if no child |
| children | child directory and profile sections | choose only authorized child; preserve selected child |
| child-attendance | dated attendance history | calendar/date filters and detail |
| excuse | scoped short form | source-required fields, submit pending/error/result |
| academics/curriculum | subject/lesson/activity hierarchy | read detail only where authorized |
| homework | due/date list | detail and source-defined read/action |
| exams/evaluations/reports | readable subject results and assessment detail | no invented average/progress trend |
| timetable | day agenda and weekly view | child scope retained |
| finance-reports | own payments/statement, amount-first | scope and period filters |
| invoices | invoice list/document | source-owned read/receipt/transfer states only; no online pay |
| enrollment-stops | request list and source-defined request state | detail/form where existing |
| messages/directory | inbox, conversation, keyboard-aware composer | authorized contacts, existing report/media/voice only |
| calendar/news/broadcasts | calendar/agenda and readable notices | read detail, no admin compose controls |
| more/notifications/profile/preferences/security | grouped native lists | preferences, child/account scope, auth where source supports |
Per-role QA: multiple/no children, unauthorized child/deep link, role switches, child with long Arabic name, no timetable, permission-sensitive finance. Actual source subroute details still pending.

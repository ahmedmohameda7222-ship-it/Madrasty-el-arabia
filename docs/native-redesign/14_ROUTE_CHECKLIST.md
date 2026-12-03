# Route inventory — inherited, not accepted

**Status:** Design proposal for owner review, 2026-12-03. No implementation authorized by this document. Values are project recipes, not claims of Apple or Google requirements. See 18_DECISIONS.md.

Transcribed from handoff 02_PROGRESS/Route_Checklist_CURRENT.csv; role codes A admin, T teacher, G guardian, public. These are preview base IDs, not necessarily one-to-one URL paths; counts are inherited, not proof of completeness. All OPEN. Per-role variants and nested query states must be reconciled with production source and full 196 scene ledger before execution. Some roles use redirects and capability checks. No feature implied merely by listed scene.
| Preview ID | Roles | Source component | Additional scenes | Scene IDs | Status |
|---|---|---|---:|---|---|
| landing | public | Landing | 0 |  | OPEN |
| sign-in | public | SignInForm | 2 | error;start | OPEN |
| install | public | Install | 0 |  | OPEN |
| invite | public | InvitationLanding | 5 | start;new;existing;expired;activated | OPEN |
| security-action | public | EmailAction | 8 | start;recover;sent;reset;reset-done;email;email-done;invalid | OPEN |
| home | ATG | SchoolHome | 0 |  | OPEN |
| students | A | Families | 3 | invitations;invite-reissue;invite-result | OPEN |
| attendance | T | DailySheet | 2 | row-detail;row-review | OPEN |
| children | G | Children | 0 |  | OPEN |
| messages | ATG | CommunicationHub | 4 | report;media;photo;voice | OPEN |
| calendar | ATG | SchoolPublishing | 9 | detail;read;new;edit;review;saved;published;withdraw;managed | OPEN |
| more | ATG | MoreGroup | 1 | sign-out | OPEN |
| tasks | A | AdminWork | 0 |  | OPEN |
| queues | A | WorkQueue | 3 | receipt_match;attendance_sheet;bounced_invite | OPEN |
| classes | A | ClassWorkspace | 0 |  | OPEN |
| assignments | A | StaffWorkspace | 8 | start;profile;profile-edit;teacher-form;admin-form;assignments;assignment-form;substitute | OPEN |
| oversight | A | AdminClassMonitor | 9 | start;class;students;attendance;exams;homework;activities;evaluations;student | OPEN |
| school-calendar | A | SchoolCalendar | 0 |  | OPEN |
| import | A | FamilyImport | 5 | mapping;review;decision;result;start | OPEN |
| enrollment-stops | AG | StopQueue | 0 |  | OPEN |
| stop-reviews | A | StopReview | 6 | start;detail;resolve;review;refund;refund-review | OPEN |
| timetable | ATG | Timetable | 9 | editor;queued;review;conflict;occurrence;occurrence-edit;occurrence-cancel;rooms;room-form | OPEN |
| academics | TG | TeachingActivity | 10 | start;teaching-detail;teaching-form;activities;activity-form;activity-roster;activity-mark;activity-history;parent;parent-detail | OPEN |
| curriculum | TG | Curriculum | 6 | start;parent;detail;read;form;review | OPEN |
| homework | TG | Homework | 5 | start;parent;detail;read;form | OPEN |
| grading | T | Gradebook | 3 | start;roster;individual | OPEN |
| exams | TG | Exams | 12 | start;parent;detail;read;form;schedule;marks;mark;correct;correct-review;publish-review;history | OPEN |
| evaluations | TG | Evaluations | 8 | start;parent;form;detail;read;review;correct;history | OPEN |
| reports | TG | AcademicReport | 3 | start;parent;detail | OPEN |
| attendance-review | T | DailyAttendance | 2 | row-detail;row-review | OPEN |
| attendance-history | AT | AttendanceHistory | 6 | start;detail;correct;cancel;review;cancel-review | OPEN |
| child-attendance | G | AttendanceHistory | 1 | start | OPEN |
| excuse | G | FamilyExcuse | 0 |  | OPEN |
| finance-reports | AG | FinanceReports | 2 | filter;statement | OPEN |
| invoices | AG | InvoiceDetails | 7 | detail;transfer;correction;start;open-list;paid-list;cancelled-list | OPEN |
| issue-invoices | A | IssueInvoices | 7 | start;monthly;class;manual;review;result;duplicates | OPEN |
| record-payment | A | RecordPayment | 5 | simple;advanced;picker;review;result | OPEN |
| receipts | A | Cashbook / Reconciliation / ReceiptDetails | 14 | detail;allocate;allocate-review;unapply;unapply-review;void;void-review;refund;refund-review;cashbook;cash-form;cash-detail;cash-correction;start | OPEN |
| fee-settings | A | FeeSettings | 0 |  | OPEN |
| bank | A | BankSettings | 4 | start;review;factor;result | OPEN |
| message-reports | A | ReportQueue | 2 | start;detail | OPEN |
| broadcasts | ATG | BroadcastHub | 6 | start;parent;compose;review;history;detail | OPEN |
| news | ATG | SchoolPublishing | 11 | detail;read;new;edit;review;saved;published;withdraw;managed;start;parent | OPEN |
| notifications | ATG | NotificationCenter | 1 | detail | OPEN |
| directory | ATG | ContactDirectory | 1 | conversation | OPEN |
| profile | ATG | ProfileEditor | 0 |  | OPEN |
| preferences | ATG | AccountPreferences | 1 | push | OPEN |
| security | ATG | AccountSecurity | 5 | start;verify;setup;verified;email-sent | OPEN |
| access | A | StaffAccess | 0 |  | OPEN |
## Inventory expansion
GitHub tree includes staff/invitations, open-notice/[id], open/[kind]/[id], public/account routes and nested query variants. Handoff route count may omit separate URLs because scenes map to base IDs. Map each source route, redirect, query parameter, nested form/action, capability and role to a base/scene; do not silently assume 49 exhaustive. Retain CSV/JSON originals in handoff. Home priority now Admin, overriding prior first-task Add Family.
## Per-route row expansion required
ID / role / actual path / source file:line / capability / entry trigger / next/back / presentation / fields / states / exact reference IDs / iOS DE light/dark, AR light/dark / Android same / evidence filenames / defects / acceptance / next work.

# Production readiness — P0 source inventory

Baseline: `36bd7ba7266796cd5ca765b22e24f76a0581ec41` (verified GitHub main ref). Complete recursive tree: 973 tracked files, GitHub tree not truncated.

This is a source manifest, not runtime acceptance. Dynamic route values, HTTP methods, role grants, actions and native destinations must be expanded against source and tested. All rows are untested by this initiative until specific runtime evidence exists.

## Next.js page files (47)

| ID | Source path | Runtime status |
|---|---|---|
| Next.js-1 | `apps/web/src/app/[locale]/account/preferences/page.tsx` | Read-only observed on 2cdebb93; action acceptance open |
| Next.js-2 | `apps/web/src/app/[locale]/account/profile/page.tsx` | Read-only observed on 2cdebb93; action acceptance open |
| Next.js-3 | `apps/web/src/app/[locale]/account/security/[action]/page.tsx` | Untested |
| Next.js-4 | `apps/web/src/app/[locale]/account/security/page.tsx` | Read-only observed on 2cdebb93; action acceptance open |
| Next.js-5 | `apps/web/src/app/[locale]/account/sign-in/page.tsx` | Untested |
| Next.js-6 | `apps/web/src/app/[locale]/directory/page.tsx` | Read-only observed on 2cdebb93; action acceptance open |
| Next.js-7 | `apps/web/src/app/[locale]/install/page.tsx` | Untested |
| Next.js-8 | `apps/web/src/app/[locale]/invite/page.tsx` | Untested |
| Next.js-9 | `apps/web/src/app/[locale]/open-notice/[id]/page.tsx` | Untested |
| Next.js-10 | `apps/web/src/app/[locale]/open/[kind]/[id]/page.tsx` | Untested |
| Next.js-11 | `apps/web/src/app/[locale]/page.tsx` | Untested |
| Next.js-12 | `apps/web/src/app/[locale]/school/[tab]/page.tsx` | Read-only observed on 2cdebb93; action acceptance open |
| Next.js-13 | `apps/web/src/app/[locale]/school/children/[childId]/attendance/page.tsx` | Read-only observed on 2cdebb93; action acceptance open |
| Next.js-14 | `apps/web/src/app/[locale]/school/children/[childId]/excuse/page.tsx` | Read-only observed on 2cdebb93; action acceptance open |
| Next.js-15 | `apps/web/src/app/[locale]/school/home/queues/[key]/page.tsx` | Read-only observed on 3b4fe0d; action acceptance open |
| Next.js-16 | `apps/web/src/app/[locale]/school/home/tasks/page.tsx` | Read-only observed on 3b4fe0d; action acceptance open |
| Next.js-17 | `apps/web/src/app/[locale]/school/more/academics/page.tsx` | Read-only observed on 2cdebb93; action acceptance open |
| Next.js-18 | `apps/web/src/app/[locale]/school/more/assignments/page.tsx` | Read-only observed on 2cdebb93; action acceptance open |
| Next.js-19 | `apps/web/src/app/[locale]/school/more/attendance/history/page.tsx` | Read-only observed on 3b4fe0d; action acceptance open |
| Next.js-20 | `apps/web/src/app/[locale]/school/more/attendance/page.tsx` | Read-only observed on 3b4fe0d; action acceptance open |
| Next.js-21 | `apps/web/src/app/[locale]/school/more/bank/page.tsx` | Read-only observed on 3b4fe0d; action acceptance open |
| Next.js-22 | `apps/web/src/app/[locale]/school/more/broadcasts/page.tsx` | Read-only observed on 3b4fe0d; action acceptance open |
| Next.js-23 | `apps/web/src/app/[locale]/school/more/calendar/page.tsx` | Read-only observed on 2cdebb93; action acceptance open |
| Next.js-24 | `apps/web/src/app/[locale]/school/more/classes/page.tsx` | Read-only observed on 2cdebb93; action acceptance open |
| Next.js-25 | `apps/web/src/app/[locale]/school/more/curriculum/page.tsx` | Read-only observed on 2cdebb93; action acceptance open |
| Next.js-26 | `apps/web/src/app/[locale]/school/more/enrollment-stops/page.tsx` | Read-only observed on 2cdebb93; action acceptance open |
| Next.js-27 | `apps/web/src/app/[locale]/school/more/evaluations/page.tsx` | Read-only observed on 2cdebb93; action acceptance open |
| Next.js-28 | `apps/web/src/app/[locale]/school/more/events/page.tsx` | Untested |
| Next.js-29 | `apps/web/src/app/[locale]/school/more/exams/page.tsx` | Read-only observed on 2cdebb93; action acceptance open |
| Next.js-30 | `apps/web/src/app/[locale]/school/more/fee-settings/page.tsx` | Read-only observed on 2cdebb93; action acceptance open |
| Next.js-31 | `apps/web/src/app/[locale]/school/more/finance-reports/page.tsx` | Read-only observed on 2cdebb93; action acceptance open |
| Next.js-32 | `apps/web/src/app/[locale]/school/more/grading/page.tsx` | Read-only observed on 2cdebb93; action acceptance open |
| Next.js-33 | `apps/web/src/app/[locale]/school/more/homework/page.tsx` | Read-only observed on 2cdebb93; action acceptance open |
| Next.js-34 | `apps/web/src/app/[locale]/school/more/invoices/page.tsx` | Read-only observed on 2cdebb93; action acceptance open |
| Next.js-35 | `apps/web/src/app/[locale]/school/more/issue-invoices/page.tsx` | Read-only observed on 3b4fe0d; action acceptance open |
| Next.js-36 | `apps/web/src/app/[locale]/school/more/message-reports/page.tsx` | Untested |
| Next.js-37 | `apps/web/src/app/[locale]/school/more/news/page.tsx` | Read-only observed on 2cdebb93; action acceptance open |
| Next.js-38 | `apps/web/src/app/[locale]/school/more/notifications/page.tsx` | Read-only observed on 2cdebb93; action acceptance open |
| Next.js-39 | `apps/web/src/app/[locale]/school/more/oversight/page.tsx` | Read-only observed on 2cdebb93; action acceptance open |
| Next.js-40 | `apps/web/src/app/[locale]/school/more/receipts/page.tsx` | Read-only observed on 2cdebb93; action acceptance open |
| Next.js-41 | `apps/web/src/app/[locale]/school/more/record-payment/page.tsx` | Untested |
| Next.js-42 | `apps/web/src/app/[locale]/school/more/reports/page.tsx` | Read-only observed on 2cdebb93; action acceptance open |
| Next.js-43 | `apps/web/src/app/[locale]/school/more/stop-reviews/page.tsx` | Untested |
| Next.js-44 | `apps/web/src/app/[locale]/school/more/timetable/page.tsx` | Read-only observed on 2cdebb93; action acceptance open |
| Next.js-45 | `apps/web/src/app/[locale]/school/students/import/page.tsx` | Read-only observed on 3b4fe0d; action acceptance open |
| Next.js-46 | `apps/web/src/app/[locale]/staff/access/page.tsx` | Read-only observed on 2cdebb93; action acceptance open |
| Next.js-47 | `apps/web/src/app/[locale]/staff/invitations/page.tsx` | Untested |

## API route handler files (216)

| ID | Source path | Runtime status |
|---|---|---|
| API-1 | `apps/web/src/app/api/v1/academics/activities/[id]/marks/[studentId]/route.ts` | Untested |
| API-2 | `apps/web/src/app/api/v1/academics/activities/[id]/marks/route.ts` | Untested |
| API-3 | `apps/web/src/app/api/v1/academics/activities/[id]/route.ts` | Untested |
| API-4 | `apps/web/src/app/api/v1/academics/activities/route.ts` | GET 200 observed on 2cdebb93; other methods and integrity open |
| API-5 | `apps/web/src/app/api/v1/academics/evaluations/[id]/correct/route.ts` | Untested |
| API-6 | `apps/web/src/app/api/v1/academics/evaluations/[id]/history/route.ts` | Untested |
| API-7 | `apps/web/src/app/api/v1/academics/evaluations/[id]/publish/route.ts` | Untested |
| API-8 | `apps/web/src/app/api/v1/academics/evaluations/[id]/route.ts` | Untested |
| API-9 | `apps/web/src/app/api/v1/academics/evaluations/roster/route.ts` | Untested |
| API-10 | `apps/web/src/app/api/v1/academics/evaluations/route.ts` | GET 200 observed on 2cdebb93; other methods and integrity open |
| API-11 | `apps/web/src/app/api/v1/academics/exams/[id]/announce/route.ts` | Untested |
| API-12 | `apps/web/src/app/api/v1/academics/exams/[id]/marks/[studentId]/route.ts` | Untested |
| API-13 | `apps/web/src/app/api/v1/academics/exams/[id]/marks/route.ts` | Untested |
| API-14 | `apps/web/src/app/api/v1/academics/exams/[id]/results/[studentId]/correct/route.ts` | Untested |
| API-15 | `apps/web/src/app/api/v1/academics/exams/[id]/results/[studentId]/history/route.ts` | Untested |
| API-16 | `apps/web/src/app/api/v1/academics/exams/[id]/results/publish/route.ts` | Untested |
| API-17 | `apps/web/src/app/api/v1/academics/exams/[id]/route.ts` | Untested |
| API-18 | `apps/web/src/app/api/v1/academics/exams/route.ts` | GET 200 observed on 2cdebb93; other methods and integrity open |
| API-19 | `apps/web/src/app/api/v1/academics/grading/route.ts` | GET 200 observed on 2cdebb93; other methods and integrity open |
| API-20 | `apps/web/src/app/api/v1/academics/homework/[id]/grades/[studentId]/route.ts` | Untested |
| API-21 | `apps/web/src/app/api/v1/academics/homework/[id]/grades/bulk/route.ts` | Untested |
| API-22 | `apps/web/src/app/api/v1/academics/homework/[id]/grades/route.ts` | Untested |
| API-23 | `apps/web/src/app/api/v1/academics/homework/[id]/route.ts` | Untested |
| API-24 | `apps/web/src/app/api/v1/academics/homework/[id]/thread-targets/route.ts` | Untested |
| API-25 | `apps/web/src/app/api/v1/academics/homework/route.ts` | GET 200 observed on 2cdebb93; other methods and integrity open |
| API-26 | `apps/web/src/app/api/v1/academics/lessons/[id]/publish/route.ts` | Untested |
| API-27 | `apps/web/src/app/api/v1/academics/lessons/[id]/route.ts` | Untested |
| API-28 | `apps/web/src/app/api/v1/academics/lessons/route.ts` | GET 200 observed on 2cdebb93; other methods and integrity open |
| API-29 | `apps/web/src/app/api/v1/academics/offerings/route.ts` | GET 200 observed on 2cdebb93; other methods and integrity open |
| API-30 | `apps/web/src/app/api/v1/academics/reports/students/[id]/route.ts` | Untested |
| API-31 | `apps/web/src/app/api/v1/academics/reports/students/route.ts` | Untested |
| API-32 | `apps/web/src/app/api/v1/academics/subjects/[id]/route.ts` | GET 200 observed on 2cdebb93; other methods and integrity open |
| API-33 | `apps/web/src/app/api/v1/academics/subjects/route.ts` | GET 200 observed on 2cdebb93; other methods and integrity open |
| API-34 | `apps/web/src/app/api/v1/academics/teaching-log/[id]/route.ts` | Untested |
| API-35 | `apps/web/src/app/api/v1/academics/teaching-log/assignments/route.ts` | Untested |
| API-36 | `apps/web/src/app/api/v1/academics/teaching-log/route.ts` | GET 200 observed on 2cdebb93; other methods and integrity open |
| API-37 | `apps/web/src/app/api/v1/account/preferences/route.ts` | GET 200 observed on 3b4fe0d; other methods and integrity open |
| API-38 | `apps/web/src/app/api/v1/account/profile/route.ts` | Untested |
| API-39 | `apps/web/src/app/api/v1/attendance/classes/[classId]/days/[date]/changes/route.ts` | Untested |
| API-40 | `apps/web/src/app/api/v1/attendance/classes/[classId]/days/[date]/open/route.ts` | Untested |
| API-41 | `apps/web/src/app/api/v1/attendance/classes/[classId]/days/[date]/route.ts` | Untested |
| API-42 | `apps/web/src/app/api/v1/attendance/classes/route.ts` | GET 200 observed on 2cdebb93; other methods and integrity open |
| API-43 | `apps/web/src/app/api/v1/attendance/history/route.ts` | GET 200 observed on 3b4fe0d; other methods and integrity open |
| API-44 | `apps/web/src/app/api/v1/attendance/rows/[id]/confirm-arrival/route.ts` | Untested |
| API-45 | `apps/web/src/app/api/v1/attendance/rows/[id]/corrections/route.ts` | Untested |
| API-46 | `apps/web/src/app/api/v1/attendance/rows/[id]/history/route.ts` | Untested |
| API-47 | `apps/web/src/app/api/v1/attendance/rows/[id]/route.ts` | Untested |
| API-48 | `apps/web/src/app/api/v1/attendance/sheets/[id]/approve/route.ts` | Untested |
| API-49 | `apps/web/src/app/api/v1/attendance/sheets/[id]/cancel-for-calendar/route.ts` | Untested |
| API-50 | `apps/web/src/app/api/v1/attendance/sheets/[id]/mark-present/route.ts` | Untested |
| API-51 | `apps/web/src/app/api/v1/attendance/sheets/[id]/rows/route.ts` | Untested |
| API-52 | `apps/web/src/app/api/v1/attendance/sheets/route.ts` | Untested |
| API-53 | `apps/web/src/app/api/v1/auth/bootstrap/complete/route.ts` | Untested |
| API-54 | `apps/web/src/app/api/v1/auth/capabilities/route.ts` | Untested |
| API-55 | `apps/web/src/app/api/v1/auth/config/route.ts` | Untested |
| API-56 | `apps/web/src/app/api/v1/auth/email-change/confirm/route.ts` | Untested |
| API-57 | `apps/web/src/app/api/v1/auth/email-change/route.ts` | Untested |
| API-58 | `apps/web/src/app/api/v1/auth/mfa/challenge/route.ts` | Untested |
| API-59 | `apps/web/src/app/api/v1/auth/mfa/enroll/route.ts` | Untested |
| API-60 | `apps/web/src/app/api/v1/auth/mfa/factors/route.ts` | GET 200 observed on 2cdebb93; other methods and integrity open |
| API-61 | `apps/web/src/app/api/v1/auth/mfa/verify/route.ts` | Untested |
| API-62 | `apps/web/src/app/api/v1/auth/persona/route.ts` | Untested |
| API-63 | `apps/web/src/app/api/v1/auth/recovery/complete/route.ts` | Untested |
| API-64 | `apps/web/src/app/api/v1/auth/recovery/request/route.ts` | Untested |
| API-65 | `apps/web/src/app/api/v1/auth/revocation-ticket/route.ts` | Untested |
| API-66 | `apps/web/src/app/api/v1/auth/revoke/route.ts` | Untested |
| API-67 | `apps/web/src/app/api/v1/auth/session/route.ts` | Untested |
| API-68 | `apps/web/src/app/api/v1/auth/sign-in/route.ts` | Untested |
| API-69 | `apps/web/src/app/api/v1/auth/sign-out/route.ts` | Untested |
| API-70 | `apps/web/src/app/api/v1/broadcasts/inbox/[id]/route.ts` | Untested |
| API-71 | `apps/web/src/app/api/v1/broadcasts/inbox/route.ts` | Untested |
| API-72 | `apps/web/src/app/api/v1/broadcasts/options/route.ts` | GET 200 observed on 3b4fe0d; other methods and integrity open |
| API-73 | `apps/web/src/app/api/v1/broadcasts/preview/route.ts` | Untested |
| API-74 | `apps/web/src/app/api/v1/broadcasts/route.ts` | Untested |
| API-75 | `apps/web/src/app/api/v1/children/[childId]/attendance/excuses/[id]/withdraw/route.ts` | Untested |
| API-76 | `apps/web/src/app/api/v1/children/[childId]/attendance/excuses/route.ts` | GET 200 observed on 2cdebb93; other methods and integrity open |
| API-77 | `apps/web/src/app/api/v1/children/[childId]/attendance/route.ts` | GET 200 observed on 2cdebb93; other methods and integrity open |
| API-78 | `apps/web/src/app/api/v1/client-versions/route.ts` | Untested |
| API-79 | `apps/web/src/app/api/v1/comms/calendar/route.ts` | GET 200 observed on 2cdebb93; other methods and integrity open |
| API-80 | `apps/web/src/app/api/v1/comms/feed/route.ts` | Untested |
| API-81 | `apps/web/src/app/api/v1/directory/[id]/route.ts` | Untested |
| API-82 | `apps/web/src/app/api/v1/directory/route.ts` | GET 200 observed on 2cdebb93; other methods and integrity open |
| API-83 | `apps/web/src/app/api/v1/enrollment-stops/[id]/decision/route.ts` | Untested |
| API-84 | `apps/web/src/app/api/v1/enrollment-stops/[id]/route.ts` | Untested |
| API-85 | `apps/web/src/app/api/v1/enrollment-stops/options/route.ts` | GET 200 observed on 2cdebb93; other methods and integrity open |
| API-86 | `apps/web/src/app/api/v1/enrollment-stops/route.ts` | GET 200 observed on 2cdebb93; other methods and integrity open |
| API-87 | `apps/web/src/app/api/v1/events/[id]/route.ts` | Untested |
| API-88 | `apps/web/src/app/api/v1/events/route.ts` | GET 200 observed on 2cdebb93; other methods and integrity open |
| API-89 | `apps/web/src/app/api/v1/finance/automatic-billing/route.ts` | GET 200 observed on 2cdebb93; other methods and integrity open |
| API-90 | `apps/web/src/app/api/v1/finance/bank/preview/route.ts` | Untested |
| API-91 | `apps/web/src/app/api/v1/finance/bank/route.ts` | GET 200 observed on 3b4fe0d; other methods and integrity open |
| API-92 | `apps/web/src/app/api/v1/finance/bank/step-up/route.ts` | Untested |
| API-93 | `apps/web/src/app/api/v1/finance/billing-options/route.ts` | GET 200 observed on 2cdebb93; other methods and integrity open |
| API-94 | `apps/web/src/app/api/v1/finance/cashbook/export/route.ts` | Untested |
| API-95 | `apps/web/src/app/api/v1/finance/cashbook/pdf/route.ts` | Untested |
| API-96 | `apps/web/src/app/api/v1/finance/cashbook/reversals/route.ts` | Untested |
| API-97 | `apps/web/src/app/api/v1/finance/cashbook/route.ts` | GET 200 observed on 2cdebb93; other methods and integrity open |
| API-98 | `apps/web/src/app/api/v1/finance/children/[id]/payer/route.ts` | Untested |
| API-99 | `apps/web/src/app/api/v1/finance/invoice-batches/route.ts` | Untested |
| API-100 | `apps/web/src/app/api/v1/finance/invoice-previews/route.ts` | Untested |
| API-101 | `apps/web/src/app/api/v1/finance/invoices/[id]/corrections/route.ts` | Untested |
| API-102 | `apps/web/src/app/api/v1/finance/invoices/[id]/pdf/route.ts` | Untested |
| API-103 | `apps/web/src/app/api/v1/finance/invoices/[id]/route.ts` | Untested |
| API-104 | `apps/web/src/app/api/v1/finance/invoices/route.ts` | GET 200 observed on 2cdebb93; other methods and integrity open |
| API-105 | `apps/web/src/app/api/v1/finance/ledger/route.ts` | GET 200 observed on 2cdebb93; other methods and integrity open |
| API-106 | `apps/web/src/app/api/v1/finance/overview/route.ts` | GET 200 observed on 2cdebb93; other methods and integrity open |
| API-107 | `apps/web/src/app/api/v1/finance/pupils/route.ts` | GET 200 observed on 3b4fe0d; other methods and integrity open |
| API-108 | `apps/web/src/app/api/v1/finance/receipt-options/route.ts` | Untested |
| API-109 | `apps/web/src/app/api/v1/finance/receipts/[id]/allocations/route.ts` | Untested |
| API-110 | `apps/web/src/app/api/v1/finance/receipts/[id]/pdf/route.ts` | Untested |
| API-111 | `apps/web/src/app/api/v1/finance/receipts/[id]/refunds/route.ts` | Untested |
| API-112 | `apps/web/src/app/api/v1/finance/receipts/[id]/reversals/route.ts` | Untested |
| API-113 | `apps/web/src/app/api/v1/finance/receipts/[id]/route.ts` | Untested |
| API-114 | `apps/web/src/app/api/v1/finance/receipts/route.ts` | Untested |
| API-115 | `apps/web/src/app/api/v1/finance/reports/export/route.ts` | Untested |
| API-116 | `apps/web/src/app/api/v1/finance/reports/statement/route.ts` | GET 200 observed on 2cdebb93; other methods and integrity open |
| API-117 | `apps/web/src/app/api/v1/finance/reports/summary/route.ts` | GET 200 observed on 2cdebb93; other methods and integrity open |
| API-118 | `apps/web/src/app/api/v1/finance/stop-reviews/[id]/refunds/route.ts` | Untested |
| API-119 | `apps/web/src/app/api/v1/finance/stop-reviews/[id]/route.ts` | Untested |
| API-120 | `apps/web/src/app/api/v1/finance/stop-reviews/route.ts` | Untested |
| API-121 | `apps/web/src/app/api/v1/finance/tariffs/route.ts` | GET 200 observed on 2cdebb93; other methods and integrity open |
| API-122 | `apps/web/src/app/api/v1/health/route.ts` | Untested |
| API-123 | `apps/web/src/app/api/v1/internal/chat-media/cleanup/route.ts` | Untested |
| API-124 | `apps/web/src/app/api/v1/internal/dispatch/route.ts` | Untested |
| API-125 | `apps/web/src/app/api/v1/internal/email-events/route.ts` | Untested |
| API-126 | `apps/web/src/app/api/v1/invitations/[id]/reissue/route.ts` | Untested |
| API-127 | `apps/web/src/app/api/v1/invitations/activate/route.ts` | Untested |
| API-128 | `apps/web/src/app/api/v1/invitations/batches/[id]/route.ts` | Untested |
| API-129 | `apps/web/src/app/api/v1/invitations/batches/route.ts` | Untested |
| API-130 | `apps/web/src/app/api/v1/invitations/existing/route.ts` | Untested |
| API-131 | `apps/web/src/app/api/v1/invitations/redeem/route.ts` | Untested |
| API-132 | `apps/web/src/app/api/v1/invitations/route.ts` | Untested |
| API-133 | `apps/web/src/app/api/v1/me/children/[id]/route.ts` | GET 200 observed on 2cdebb93; other methods and integrity open |
| API-134 | `apps/web/src/app/api/v1/me/children/route.ts` | GET 200 observed on 2cdebb93; other methods and integrity open |
| API-135 | `apps/web/src/app/api/v1/me/push-subscriptions/route.ts` | GET 200 observed on 3b4fe0d; other methods and integrity open |
| API-136 | `apps/web/src/app/api/v1/me/teaching/route.ts` | GET 200 observed on 2cdebb93; other methods and integrity open |
| API-137 | `apps/web/src/app/api/v1/message-reports/[id]/media/[mediaId]/route.ts` | Untested |
| API-138 | `apps/web/src/app/api/v1/message-reports/[id]/route.ts` | Untested |
| API-139 | `apps/web/src/app/api/v1/message-reports/access/route.ts` | Untested |
| API-140 | `apps/web/src/app/api/v1/message-reports/route.ts` | Untested |
| API-141 | `apps/web/src/app/api/v1/news/[id]/route.ts` | Untested |
| API-142 | `apps/web/src/app/api/v1/news/route.ts` | GET 200 observed on 2cdebb93; other methods and integrity open |
| API-143 | `apps/web/src/app/api/v1/notifications/[id]/route.ts` | Untested |
| API-144 | `apps/web/src/app/api/v1/notifications/count/route.ts` | GET 200 observed on 2cdebb93; other methods and integrity open |
| API-145 | `apps/web/src/app/api/v1/notifications/read-all/route.ts` | Untested |
| API-146 | `apps/web/src/app/api/v1/notifications/route.ts` | GET 200 observed on 2cdebb93; other methods and integrity open |
| API-147 | `apps/web/src/app/api/v1/office-cases/[id]/route.ts` | Untested |
| API-148 | `apps/web/src/app/api/v1/resource-links/[kind]/[id]/route.ts` | Untested |
| API-149 | `apps/web/src/app/api/v1/school/assignments/[id]/route.ts` | Untested |
| API-150 | `apps/web/src/app/api/v1/school/assignments/[id]/substitutes/route.ts` | Untested |
| API-151 | `apps/web/src/app/api/v1/school/classes/[id]/assignments/route.ts` | Untested |
| API-152 | `apps/web/src/app/api/v1/school/classes/[id]/enrollments/route.ts` | Untested |
| API-153 | `apps/web/src/app/api/v1/school/classes/[id]/roster/route.ts` | Untested |
| API-154 | `apps/web/src/app/api/v1/school/classes/[id]/route.ts` | Untested |
| API-155 | `apps/web/src/app/api/v1/school/classes/route.ts` | GET 200 observed on 2cdebb93; other methods and integrity open |
| API-156 | `apps/web/src/app/api/v1/school/enrollments/[id]/[action]/route.ts` | Untested |
| API-157 | `apps/web/src/app/api/v1/school/families/[id]/children/route.ts` | Untested |
| API-158 | `apps/web/src/app/api/v1/school/families/[id]/members/route.ts` | Untested |
| API-159 | `apps/web/src/app/api/v1/school/families/[id]/new-child/route.ts` | Untested |
| API-160 | `apps/web/src/app/api/v1/school/families/[id]/new-guardian/route.ts` | Untested |
| API-161 | `apps/web/src/app/api/v1/school/families/[id]/route.ts` | Untested |
| API-162 | `apps/web/src/app/api/v1/school/families/route.ts` | Untested |
| API-163 | `apps/web/src/app/api/v1/school/families/summary/route.ts` | GET 200 observed on 2cdebb93; other methods and integrity open |
| API-164 | `apps/web/src/app/api/v1/school/family-imports/[id]/commit/route.ts` | Untested |
| API-165 | `apps/web/src/app/api/v1/school/family-imports/[id]/decisions/route.ts` | Untested |
| API-166 | `apps/web/src/app/api/v1/school/family-imports/[id]/mapping/route.ts` | Untested |
| API-167 | `apps/web/src/app/api/v1/school/family-imports/[id]/preview/route.ts` | Untested |
| API-168 | `apps/web/src/app/api/v1/school/family-imports/[id]/receipt/route.ts` | Untested |
| API-169 | `apps/web/src/app/api/v1/school/family-imports/[id]/route.ts` | Untested |
| API-170 | `apps/web/src/app/api/v1/school/family-imports/[id]/status/route.ts` | Untested |
| API-171 | `apps/web/src/app/api/v1/school/family-imports/route.ts` | Untested |
| API-172 | `apps/web/src/app/api/v1/school/guardian-links/[id]/[action]/route.ts` | Untested |
| API-173 | `apps/web/src/app/api/v1/school/guardian-links/route.ts` | Untested |
| API-174 | `apps/web/src/app/api/v1/school/guardians/[id]/invitations/route.ts` | Untested |
| API-175 | `apps/web/src/app/api/v1/school/guardians/[id]/route.ts` | Untested |
| API-176 | `apps/web/src/app/api/v1/school/guardians/route.ts` | Untested |
| API-177 | `apps/web/src/app/api/v1/school/monitor/classes/[classId]/route.ts` | Untested |
| API-178 | `apps/web/src/app/api/v1/school/monitor/classes/[classId]/students/[studentId]/route.ts` | Untested |
| API-179 | `apps/web/src/app/api/v1/school/monitor/classes/route.ts` | GET 200 observed on 2cdebb93; other methods and integrity open |
| API-180 | `apps/web/src/app/api/v1/school/oversight/route.ts` | Untested |
| API-181 | `apps/web/src/app/api/v1/school/publishing-options/route.ts` | GET 200 observed on 2cdebb93; other methods and integrity open |
| API-182 | `apps/web/src/app/api/v1/school/rollovers/[id]/confirm/route.ts` | Untested |
| API-183 | `apps/web/src/app/api/v1/school/rollovers/[id]/route.ts` | Untested |
| API-184 | `apps/web/src/app/api/v1/school/rooms/[id]/route.ts` | Untested |
| API-185 | `apps/web/src/app/api/v1/school/rooms/route.ts` | Untested |
| API-186 | `apps/web/src/app/api/v1/school/settings/route.ts` | GET 200 observed on 2cdebb93; other methods and integrity open |
| API-187 | `apps/web/src/app/api/v1/school/staff/[id]/route.ts` | Untested |
| API-188 | `apps/web/src/app/api/v1/school/staff/accounts/route.ts` | Untested |
| API-189 | `apps/web/src/app/api/v1/school/staff/route.ts` | GET 200 observed on 2cdebb93; other methods and integrity open |
| API-190 | `apps/web/src/app/api/v1/school/students/[id]/enrollments/route.ts` | Untested |
| API-191 | `apps/web/src/app/api/v1/school/students/[id]/route.ts` | Untested |
| API-192 | `apps/web/src/app/api/v1/school/students/route.ts` | GET 200 observed on 2cdebb93; other methods and integrity open |
| API-193 | `apps/web/src/app/api/v1/school/subjects/route.ts` | Untested |
| API-194 | `apps/web/src/app/api/v1/school/timetable/[id]/route.ts` | Untested |
| API-195 | `apps/web/src/app/api/v1/school/timetable/preview/route.ts` | Untested |
| API-196 | `apps/web/src/app/api/v1/school/timetable/route.ts` | GET 200 observed on 2cdebb93; other methods and integrity open |
| API-197 | `apps/web/src/app/api/v1/school/work-queues/[key]/route.ts` | GET 200 observed on 3b4fe0d; other methods and integrity open |
| API-198 | `apps/web/src/app/api/v1/school/work-queues/route.ts` | GET 200 observed on 2cdebb93; other methods and integrity open |
| API-199 | `apps/web/src/app/api/v1/school/years/[id]/days/[date]/route.ts` | Untested |
| API-200 | `apps/web/src/app/api/v1/school/years/[id]/days/route.ts` | GET 200 observed on 2cdebb93; other methods and integrity open |
| API-201 | `apps/web/src/app/api/v1/school/years/[id]/rollovers/preview/route.ts` | Untested |
| API-202 | `apps/web/src/app/api/v1/school/years/[id]/route.ts` | Untested |
| API-203 | `apps/web/src/app/api/v1/school/years/route.ts` | GET 200 observed on 2cdebb93; other methods and integrity open |
| API-204 | `apps/web/src/app/api/v1/staff/[id]/deactivate/route.ts` | Untested |
| API-205 | `apps/web/src/app/api/v1/staff/[id]/grants/route.ts` | Untested |
| API-206 | `apps/web/src/app/api/v1/staff/access-targets/route.ts` | GET 200 observed on 2cdebb93; other methods and integrity open |
| API-207 | `apps/web/src/app/api/v1/staff/provision/route.ts` | Untested |
| API-208 | `apps/web/src/app/api/v1/threads/[id]/media/[mediaId]/route.ts` | Untested |
| API-209 | `apps/web/src/app/api/v1/threads/[id]/messages/[messageId]/reaction/route.ts` | Untested |
| API-210 | `apps/web/src/app/api/v1/threads/[id]/messages/route.ts` | Untested |
| API-211 | `apps/web/src/app/api/v1/threads/[id]/route.ts` | Untested |
| API-212 | `apps/web/src/app/api/v1/threads/[id]/state/route.ts` | Untested |
| API-213 | `apps/web/src/app/api/v1/threads/[id]/uploads/[uploadId]/route.ts` | Untested |
| API-214 | `apps/web/src/app/api/v1/threads/[id]/uploads/route.ts` | Untested |
| API-215 | `apps/web/src/app/api/v1/threads/count/route.ts` | GET 200 observed on 2cdebb93; other methods and integrity open |
| API-216 | `apps/web/src/app/api/v1/threads/route.ts` | GET 200 observed on 2cdebb93; other methods and integrity open |

## Android Kotlin production files (80)

| ID | Source path | Runtime status |
|---|---|---|
| Android-1 | `apps/android/app/src/main/java/de/madrasty/app/MainActivity.kt` | Untested |
| Android-2 | `apps/android/app/src/main/java/de/madrasty/app/academics/AcademicReportScreen.kt` | Untested |
| Android-3 | `apps/android/app/src/main/java/de/madrasty/app/academics/ActivityWork.kt` | Untested |
| Android-4 | `apps/android/app/src/main/java/de/madrasty/app/academics/AssessmentScope.kt` | Untested |
| Android-5 | `apps/android/app/src/main/java/de/madrasty/app/academics/CurriculumScreen.kt` | Untested |
| Android-6 | `apps/android/app/src/main/java/de/madrasty/app/academics/EvaluationScreen.kt` | Untested |
| Android-7 | `apps/android/app/src/main/java/de/madrasty/app/academics/ExamMarksScreen.kt` | Untested |
| Android-8 | `apps/android/app/src/main/java/de/madrasty/app/academics/ExamScreen.kt` | Untested |
| Android-9 | `apps/android/app/src/main/java/de/madrasty/app/academics/GradebookScreen.kt` | Untested |
| Android-10 | `apps/android/app/src/main/java/de/madrasty/app/academics/HomeworkScreen.kt` | Untested |
| Android-11 | `apps/android/app/src/main/java/de/madrasty/app/academics/ReportBody.kt` | Untested |
| Android-12 | `apps/android/app/src/main/java/de/madrasty/app/academics/TeachingActivityScreen.kt` | Untested |
| Android-13 | `apps/android/app/src/main/java/de/madrasty/app/api/Wire.kt` | Untested |
| Android-14 | `apps/android/app/src/main/java/de/madrasty/app/attendance/AttendanceDraftController.kt` | Untested |
| Android-15 | `apps/android/app/src/main/java/de/madrasty/app/attendance/AttendanceDraftStore.kt` | Untested |
| Android-16 | `apps/android/app/src/main/java/de/madrasty/app/attendance/AttendanceHistoryScreen.kt` | Untested |
| Android-17 | `apps/android/app/src/main/java/de/madrasty/app/attendance/AttendanceRowDetails.kt` | Untested |
| Android-18 | `apps/android/app/src/main/java/de/madrasty/app/attendance/DailySheetScreen.kt` | Untested |
| Android-19 | `apps/android/app/src/main/java/de/madrasty/app/attendance/FamilyExcuseScreen.kt` | Untested |
| Android-20 | `apps/android/app/src/main/java/de/madrasty/app/attendance/OfflineAttendanceScreen.kt` | Untested |
| Android-21 | `apps/android/app/src/main/java/de/madrasty/app/comms/AndroidPushBinding.kt` | Untested |
| Android-22 | `apps/android/app/src/main/java/de/madrasty/app/comms/BroadcastComposer.kt` | Untested |
| Android-23 | `apps/android/app/src/main/java/de/madrasty/app/comms/CommunicationFeed.kt` | Untested |
| Android-24 | `apps/android/app/src/main/java/de/madrasty/app/comms/Conversation.kt` | Untested |
| Android-25 | `apps/android/app/src/main/java/de/madrasty/app/comms/MediaCapture.kt` | Untested |
| Android-26 | `apps/android/app/src/main/java/de/madrasty/app/comms/MediaComposer.kt` | Untested |
| Android-27 | `apps/android/app/src/main/java/de/madrasty/app/comms/MediaTransfer.kt` | Untested |
| Android-28 | `apps/android/app/src/main/java/de/madrasty/app/comms/NotificationCenter.kt` | Untested |
| Android-29 | `apps/android/app/src/main/java/de/madrasty/app/comms/ReportQueue.kt` | Untested |
| Android-30 | `apps/android/app/src/main/java/de/madrasty/app/comms/SchoolMessagingService.kt` | Untested |
| Android-31 | `apps/android/app/src/main/java/de/madrasty/app/comms/SchoolPublishing.kt` | Untested |
| Android-32 | `apps/android/app/src/main/java/de/madrasty/app/comms/StartConversation.kt` | Untested |
| Android-33 | `apps/android/app/src/main/java/de/madrasty/app/comms/ThreadInbox.kt` | Untested |
| Android-34 | `apps/android/app/src/main/java/de/madrasty/app/comms/VoiceWaveform.kt` | Untested |
| Android-35 | `apps/android/app/src/main/java/de/madrasty/app/finance/BankSettings.kt` | Untested |
| Android-36 | `apps/android/app/src/main/java/de/madrasty/app/finance/FeeSettings.kt` | Untested |
| Android-37 | `apps/android/app/src/main/java/de/madrasty/app/finance/FinanceExtras.kt` | Untested |
| Android-38 | `apps/android/app/src/main/java/de/madrasty/app/finance/FinancePresentation.kt` | Untested |
| Android-39 | `apps/android/app/src/main/java/de/madrasty/app/finance/FinanceReports.kt` | Untested |
| Android-40 | `apps/android/app/src/main/java/de/madrasty/app/finance/InvoiceDetails.kt` | Untested |
| Android-41 | `apps/android/app/src/main/java/de/madrasty/app/finance/InvoiceUi.kt` | Untested |
| Android-42 | `apps/android/app/src/main/java/de/madrasty/app/finance/IssueInvoices.kt` | Untested |
| Android-43 | `apps/android/app/src/main/java/de/madrasty/app/finance/ReceiptDetails.kt` | Untested |
| Android-44 | `apps/android/app/src/main/java/de/madrasty/app/finance/Reconciliation.kt` | Untested |
| Android-45 | `apps/android/app/src/main/java/de/madrasty/app/finance/RecordPayment.kt` | Untested |
| Android-46 | `apps/android/app/src/main/java/de/madrasty/app/finance/StopQueue.kt` | Untested |
| Android-47 | `apps/android/app/src/main/java/de/madrasty/app/finance/StopRequest.kt` | Untested |
| Android-48 | `apps/android/app/src/main/java/de/madrasty/app/finance/StopReview.kt` | Untested |
| Android-49 | `apps/android/app/src/main/java/de/madrasty/app/finance/TransferDetails.kt` | Untested |
| Android-50 | `apps/android/app/src/main/java/de/madrasty/app/identity/AccountScreen.kt` | Untested |
| Android-51 | `apps/android/app/src/main/java/de/madrasty/app/identity/AuthRepository.kt` | Untested |
| Android-52 | `apps/android/app/src/main/java/de/madrasty/app/identity/DirectoryScreen.kt` | Untested |
| Android-53 | `apps/android/app/src/main/java/de/madrasty/app/identity/InvitationScreens.kt` | Untested |
| Android-54 | `apps/android/app/src/main/java/de/madrasty/app/identity/ProfileScreen.kt` | Untested |
| Android-55 | `apps/android/app/src/main/java/de/madrasty/app/identity/SchoolWorkspace.kt` | Untested |
| Android-56 | `apps/android/app/src/main/java/de/madrasty/app/identity/SecurityScreen.kt` | Untested |
| Android-57 | `apps/android/app/src/main/java/de/madrasty/app/identity/SessionStore.kt` | Untested |
| Android-58 | `apps/android/app/src/main/java/de/madrasty/app/identity/SignInScreen.kt` | Untested |
| Android-59 | `apps/android/app/src/main/java/de/madrasty/app/identity/StaffAccessScreen.kt` | Untested |
| Android-60 | `apps/android/app/src/main/java/de/madrasty/app/navigation/GeneratedSchoolContract.kt` | Untested |
| Android-61 | `apps/android/app/src/main/java/de/madrasty/app/navigation/ReleaseVersionGate.kt` | Untested |
| Android-62 | `apps/android/app/src/main/java/de/madrasty/app/navigation/SchoolRoutes.kt` | Untested |
| Android-63 | `apps/android/app/src/main/java/de/madrasty/app/school/CalendarScreen.kt` | Untested |
| Android-64 | `apps/android/app/src/main/java/de/madrasty/app/school/EnrollmentScreen.kt` | Untested |
| Android-65 | `apps/android/app/src/main/java/de/madrasty/app/school/FamiliesScreen.kt` | Untested |
| Android-66 | `apps/android/app/src/main/java/de/madrasty/app/school/FamilyGroupScreen.kt` | Untested |
| Android-67 | `apps/android/app/src/main/java/de/madrasty/app/school/FamilyWizard.kt` | Untested |
| Android-68 | `apps/android/app/src/main/java/de/madrasty/app/school/ImportScreen.kt` | Untested |
| Android-69 | `apps/android/app/src/main/java/de/madrasty/app/school/SchoolHomeScreen.kt` | Untested |
| Android-70 | `apps/android/app/src/main/java/de/madrasty/app/school/StaffAssignmentsScreen.kt` | Untested |
| Android-71 | `apps/android/app/src/main/java/de/madrasty/app/school/TimetableEditor.kt` | Untested |
| Android-72 | `apps/android/app/src/main/java/de/madrasty/app/school/TimetableScreen.kt` | Untested |
| Android-73 | `apps/android/app/src/main/java/de/madrasty/app/ui/AsyncSurface.kt` | Untested |
| Android-74 | `apps/android/app/src/main/java/de/madrasty/app/ui/InterfaceLanguage.kt` | Untested |
| Android-75 | `apps/android/app/src/main/java/de/madrasty/app/ui/NativePolish.kt` | Untested |
| Android-76 | `apps/android/app/src/main/java/de/madrasty/app/ui/PolishDateField.kt` | Untested |
| Android-77 | `apps/android/app/src/main/java/de/madrasty/app/ui/RecordValues.kt` | Untested |
| Android-78 | `apps/android/app/src/main/java/de/madrasty/app/ui/RoleHero.kt` | Untested |
| Android-79 | `apps/android/app/src/main/java/de/madrasty/app/ui/SchoolShell.kt` | Untested |
| Android-80 | `apps/android/app/src/main/java/de/madrasty/app/ui/SchoolTheme.kt` | Untested |

## Existing test files (91)

| ID | Source path | Runtime status |
|---|---|---|
| Existing-1 | `qa/academics/admin-class-monitoring.test.ts` | Untested |
| Existing-2 | `qa/academics/admin-supervision.test.ts` | Untested |
| Existing-3 | `qa/academics/attendance.test.ts` | Untested |
| Existing-4 | `qa/academics/curriculum.test.ts` | Untested |
| Existing-5 | `qa/academics/results.test.ts` | Untested |
| Existing-6 | `qa/admin-start/overview.test.ts` | Untested |
| Existing-7 | `qa/android/release.test.ts` | Untested |
| Existing-8 | `qa/communication/atomic-compose.test.ts` | Untested |
| Existing-9 | `qa/communication/broadcast.test.ts` | Untested |
| Existing-10 | `qa/communication/calendar.test.ts` | Untested |
| Existing-11 | `qa/communication/chat.test.ts` | Untested |
| Existing-12 | `qa/communication/open-directory.test.ts` | Untested |
| Existing-13 | `qa/communication/unread-count.test.ts` | Untested |
| Existing-14 | `qa/contracts/api.test.ts` | Untested |
| Existing-15 | `qa/contracts/attendance-history-context.test.ts` | Untested |
| Existing-16 | `qa/contracts/attendance-selection-context.test.ts` | Untested |
| Existing-17 | `qa/contracts/calendar-ux.test.ts` | Untested |
| Existing-18 | `qa/contracts/chat-drafts.test.ts` | Untested |
| Existing-19 | `qa/contracts/chat-state.test.ts` | Untested |
| Existing-20 | `qa/contracts/directory-filter-context.test.ts` | Untested |
| Existing-21 | `qa/contracts/family-first.test.ts` | Untested |
| Existing-22 | `qa/contracts/finance-report-context.test.ts` | Untested |
| Existing-23 | `qa/contracts/fixtures.test.ts` | Untested |
| Existing-24 | `qa/contracts/gradebook-context.test.ts` | Untested |
| Existing-25 | `qa/contracts/inbox-context.test.ts` | Untested |
| Existing-26 | `qa/contracts/retired-admin-features.test.ts` | Untested |
| Existing-27 | `qa/contracts/school-clock.test.ts` | Untested |
| Existing-28 | `qa/contracts/staff-class-onboarding.test.ts` | Untested |
| Existing-29 | `qa/contracts/staff-onboarding-boundary.test.ts` | Untested |
| Existing-30 | `qa/contracts/timetable-workflow.test.ts` | Untested |
| Existing-31 | `qa/contracts/voice-waveform.test.ts` | Untested |
| Existing-32 | `qa/finance-mobile-ux.test.mjs` | Untested |
| Existing-33 | `qa/finance/ledger.test.ts` | Untested |
| Existing-34 | `qa/ops/dispatch.test.ts` | Untested |
| Existing-35 | `qa/ops/media-restore.test.ts` | Untested |
| Existing-36 | `qa/ops/recovery-email.test.ts` | Untested |
| Existing-37 | `qa/ops/rollback.test.ts` | Untested |
| Existing-38 | `qa/performance/api-baseline.test.ts` | Untested |
| Existing-39 | `qa/performance/dashboard-reads.test.mjs` | Untested |
| Existing-40 | `qa/performance/shared-paths.test.mjs` | Untested |
| Existing-41 | `qa/policy/privacy.test.ts` | Untested |
| Existing-42 | `qa/policy/profile.test.ts` | Untested |
| Existing-43 | `qa/qa-overlay-policy.test.mjs` | Untested |
| Existing-44 | `qa/school/direct-staff.test.ts` | Untested |
| Existing-45 | `qa/school/family-first.test.ts` | Untested |
| Existing-46 | `qa/school/family-management.test.ts` | Untested |
| Existing-47 | `qa/school/imports.test.ts` | Untested |
| Existing-48 | `qa/school/onboarding.test.ts` | Untested |
| Existing-49 | `qa/school/transfer.test.ts` | Untested |
| Existing-50 | `qa/screenshot-audit-policy.test.mjs` | Untested |
| Existing-51 | `qa/web/admin-mfa.spec.ts` | Untested |
| Existing-52 | `qa/web/attendance-offline.spec.ts` | Untested |
| Existing-53 | `qa/web/role-pages.spec.ts` | Untested |
| Existing-54 | `qa/web/ui-academic-empty.spec.ts` | Untested |
| Existing-55 | `qa/web/ui-acceptance-matrix.spec.ts` | Untested |
| Existing-56 | `qa/web/ui-admin-oversight.spec.ts` | Untested |
| Existing-57 | `qa/web/ui-admin-start-redesign.spec.ts` | Untested |
| Existing-58 | `qa/web/ui-attendance-ready.spec.ts` | Untested |
| Existing-59 | `qa/web/ui-bottom-nav.spec.ts` | Untested |
| Existing-60 | `qa/web/ui-calendar-preview.spec.ts` | Untested |
| Existing-61 | `qa/web/ui-communication-chat.spec.ts` | Untested |
| Existing-62 | `qa/web/ui-communication-visual-audit.spec.ts` | Untested |
| Existing-63 | `qa/web/ui-date-locale.spec.ts` | Untested |
| Existing-64 | `qa/web/ui-desktop-layout.spec.ts` | Untested |
| Existing-65 | `qa/web/ui-empty-states.spec.ts` | Untested |
| Existing-66 | `qa/web/ui-family-management.spec.ts` | Untested |
| Existing-67 | `qa/web/ui-finance-mobile-ux.spec.ts` | Untested |
| Existing-68 | `qa/web/ui-finance-populated.spec.ts` | Untested |
| Existing-69 | `qa/web/ui-fixture-names.spec.ts` | Untested |
| Existing-70 | `qa/web/ui-guardian-children.spec.ts` | Untested |
| Existing-71 | `qa/web/ui-guardian-learning-polish.spec.ts` | Untested |
| Existing-72 | `qa/web/ui-guardian-native-home.spec.ts` | Untested |
| Existing-73 | `qa/web/ui-guided-workflows.spec.ts` | Untested |
| Existing-74 | `qa/web/ui-header.spec.ts` | Untested |
| Existing-75 | `qa/web/ui-language-state.spec.ts` | Untested |
| Existing-76 | `qa/web/ui-long-names.spec.ts` | Untested |
| Existing-77 | `qa/web/ui-more-back.spec.ts` | Untested |
| Existing-78 | `qa/web/ui-more-disclosure.spec.ts` | Untested |
| Existing-79 | `qa/web/ui-motion-contract.spec.ts` | Untested |
| Existing-80 | `qa/web/ui-native-controls.spec.ts` | Untested |
| Existing-81 | `qa/web/ui-native-foundation.spec.ts` | Untested |
| Existing-82 | `qa/web/ui-navigation-pending.spec.ts` | Untested |
| Existing-83 | `qa/web/ui-parent-teacher-polish.spec.ts` | Untested |
| Existing-84 | `qa/web/ui-performance.spec.ts` | Untested |
| Existing-85 | `qa/web/ui-scope-sheet.spec.ts` | Untested |
| Existing-86 | `qa/web/ui-sign-in-errors.spec.ts` | Untested |
| Existing-87 | `qa/web/ui-teacher-academic-polish.spec.ts` | Untested |
| Existing-88 | `qa/web/ui-teacher-attendance-polish.spec.ts` | Untested |
| Existing-89 | `qa/web/ui-terminal-state.spec.ts` | Untested |
| Existing-90 | `qa/web/ui-thread-inbox.spec.ts` | Untested |
| Existing-91 | `qa/web/ui-work-queues-ready.spec.ts` | Untested |

## CI workflows (4)

| ID | Source path | Runtime status |
|---|---|---|
| CI-1 | `.github/workflows/communication-playwright-audit.yml` | Untested |
| CI-2 | `.github/workflows/performance-regression.yml` | Untested |
| CI-3 | `.github/workflows/prelaunch-checks.yml` | Untested |
| CI-4 | `.github/workflows/ui-remediation-checks.yml` | Untested |

## Runtime source reconciliation — 2cdebb93

Artifact [15964955023](https://github.com/ahmedmohameda7222-ship-it/Madrasty-el-arabia/actions/runs/47594412139/artifacts/15964955023), exact checkout in all three JSON files. 81 route observations (admin Arabic 21, teacher German 18, guardian German 42); 678 visible control sightings and 290 API response sightings, all GET 200. Normalized against the source manifest: 27 of 47 page-file patterns and 48 of 281 path/method operations have read-only observations from this specific artifact; remaining 20 page patterns and 233 operations are not evidenced by this artifact (other suites may cover a subset). Dynamic tab routes collapse to one page file, two children are separate scope observations, duplicate controls/requests are not unique coverage. No row implies a successful mutation. The observer visits direct documents, not every transition or state, and excludes native Android, additional personas and locale permutations. See functional-evidence for coverage limits.


### Expanded nested route observation — 3b4fe0d

Artifact 15966597729: 83 completed observations (29 admin, 19 teacher, 35 guardian), one guardian route interrupted by the 300s aggregate test deadline. 696 control sightings and 284 GET 200 response sightings. 35/47 normalized page-file patterns and 54/281 API path/method patterns observed in this artifact. Seven newly observed GET operations include account preferences, attendance history, broadcast options, bank, finance pupils, push subscriptions and the dynamic work-queue detail. Historical rows retain their earlier observation provenance; counts for an individual artifact are not a cumulative coverage claim. No mutation acceptance, no claim of completion for interrupted guardian routes. Eight new page patterns reconciled above; explicit pending-target manifest and per-route timing added to the next observer.


### Exact e6bf6a9 observation refresh

Run 47682599370, role job 146186860745, downloaded artifact 16002500341: 90 observed routes, zero failed/pending, 747 visible control sightings and 337 API response sightings across admin Arabic, guardian German and teacher German. The summary explicitly disclaims action/mutation acceptance. Keep the durable observed-actions.tsv as runtime observation evidence, not an exhaustive acceptance matrix. Actual new native six-journey acceptance and family browser results are recorded separately in functional-evidence; no unsupported blanket conversion of source rows to accepted.

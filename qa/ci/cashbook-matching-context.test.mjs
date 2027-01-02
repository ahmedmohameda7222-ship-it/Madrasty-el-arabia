import {readFileSync as read} from 'node:fs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
test('W29 no duplicate payment matching route; declared bank statements remain separate from recorded movements',()=>{
 const web=read('apps/web/src/features/finance/Cashbook.tsx','utf8');
 const native=read('apps/android/app/src/main/java/de/madrasty/app/finance/FinanceExtras.kt','utf8');
 const root=read('apps/android/app/src/main/java/de/madrasty/app/finance/Reconciliation.kt','utf8');
 assert.doesNotMatch(web,/receipts\?state=needs_matching/);
 assert.match(web,/Erfasste Monatswerte; kein Bankkontostand und kein Bankauszug\./);
 assert.match(web,/Erklärter Anfangsbestand/);
 assert.match(web,/Frühere Erklärung; nicht mit aktuellem Stand abgestimmt/);
 assert.match(native,/R.string.bank_statement_opening.*R.string.bank_statement_closing/);
 assert.match(native,/R.string.cashbook_recorded_bank_hint/);
 assert.doesNotMatch(native,/onOpenMatching/);
 assert.doesNotMatch(root,/onOpenMatching|R.string.finance_payment_history/);
});

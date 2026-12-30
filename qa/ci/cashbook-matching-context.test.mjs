import {readFileSync as read} from 'node:fs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
test('W29 direct pending reconciliation preserves current month and never claims bank balance',()=>{
 const web=read('apps/web/src/features/finance/Cashbook.tsx','utf8');
 const native=read('apps/android/app/src/main/java/de/madrasty/app/finance/FinanceExtras.kt','utf8');
 const root=read('apps/android/app/src/main/java/de/madrasty/app/finance/Reconciliation.kt','utf8');
 assert.match(web,/receipts\?state=needs_matching&month="\+data.month/);
 assert.match(web,/channel==="bank"&&<p[^>]*>\{ar\?[^:]+:"Der Bankkontostand wird hier nicht geführt\./);
 assert.match(native,/channel=="bank"\)Text\(stringResource\(R.string.cashbook_bank_balance_unavailable\)/);
 assert.match(native,/onOpenMatching:\(\)->Unit/);
 assert.match(root,/onOpenMatching=\{state="needs_matching";cashbook=false\}/);
});

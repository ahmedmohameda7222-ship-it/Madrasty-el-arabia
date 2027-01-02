import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import test from 'node:test';
const read=p=>readFileSync(new URL('../../'+p,import.meta.url),'utf8');
test('Selected period cash and bank are independent tabs with transferred movements and exact receipt return',()=>{
 const web=read('apps/web/src/features/finance/Cashbook.tsx');
 const native=read('apps/android/app/src/main/java/de/madrasty/app/finance/FinanceExtras.kt');
 const query=read('apps/web/src/server/finance/cashbook.ts');
 assert.match(web,/role="tablist"/);assert.match(web,/role="tab"/);assert.match(web,/data\.closingMinor/);assert.match(web,/account==="bank"&&data\.bankReconciliation/);
 assert.match(web,/returnCashbook=1&month="\+data\.month\+"&account="\+account/);assert.doesNotMatch(web,/state=needs_matching/);
 assert.match(native,/TabRow\(selectedTabIndex=if\(account=="cash"\)/);assert.match(native,/getLong\("closingMinor"\)/);assert.match(native,/openReceipt\(receiptId,shownMonth,account\)/);
 assert.doesNotMatch(native,/onOpenMatching/);
 assert.match(query,/\["cash","transfer"\]/);assert.match(query,/\["bank","transfer"\]/);assert.match(query,/cross join lateral app\.finance_ledger_page/);assert.match(query,/order by movement_date desc,recorded_at desc,id desc limit/);
});

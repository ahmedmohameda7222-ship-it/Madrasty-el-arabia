import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL('../../'+p,import.meta.url),'utf8');
test('W29 selected cashbook period survives tabs and receipt return via typed internal context',()=>{
 const links=read('apps/web/src/features/finance/FinanceNavigation.tsx');
 const book=read('apps/web/src/features/finance/Cashbook.tsx');
 const route=read('apps/web/src/app/[locale]/school/more/receipts/page.tsx');
 assert.match(links,/billingMonth\.safeParse\(params\.get\("month"\)\)/);
 assert.match(links,/\?view=cashbook"\+cashMonthSuffix/);
 assert.match(book,/returnCashbook=1&month="\+data\.month/);
 assert.match(route,/query\.returnCashbook==="1"&&cashbookReturnMonth/);
 assert.match(route,/returnHref=\{returnHref\?\?cashbookReturn\?\?receiptBrowseReturn\}/);
});
test('W29 Native cashbook month is owned by current actor-scoped parent tab',()=>{
 const tab=read('apps/android/app/src/main/java/de/madrasty/app/finance/Reconciliation.kt');
 const book=read('apps/android/app/src/main/java/de/madrasty/app/finance/FinanceExtras.kt');
 assert.match(tab,/var cashbookMonth by remember\(route\)/);
 assert.match(tab,/month=cashbookMonth,onMonthChange=\{cashbookMonth=it\}/);
 assert.match(book,/month:String,onMonthChange:\(String\)->Unit/);
 assert.match(book,/onMonthChange\(it\);confirmed=null/);
 assert.doesNotMatch(book,/var month by remember\(actor\)/);
});
test('W29 Native cashbook receipt owns exact confirmed month across a detail return',()=>{
 const tab=read('apps/android/app/src/main/java/de/madrasty/app/finance/Reconciliation.kt');
 const book=read('apps/android/app/src/main/java/de/madrasty/app/finance/FinanceExtras.kt');
 assert.match(tab,/CashbookReturnMemory\.load\(route\)/);
 assert.match(tab,/cashbookReturn\?\.month\.orEmpty\(\)/);
 assert.match(tab,/CashbookReturnMemory\.remember\(route,receiptId,shownMonth\)/);
 assert.match(tab,/actor==model.session\?\.actor/);
 assert.match(tab,/CashbookReturnMemory\.consume\(route,cashbookReturn\)/);
 assert.match(book,/openReceipt\(receiptId,shownMonth\)/);
});

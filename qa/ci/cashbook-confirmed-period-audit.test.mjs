import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=path=>readFileSync(new URL("../../"+path,import.meta.url),"utf8");
const web="apps/web/src/features/finance/Cashbook.tsx";
const native="apps/android/app/src/main/java/de/madrasty/app/finance/FinanceExtras.kt";
const reconcile="apps/android/app/src/main/java/de/madrasty/app/finance/Reconciliation.kt";
test("W29 cash totals identify period and cash scope separately from ledger accounts",()=>{
  assert.match(read(web),/value=\{month\|\|data.month\}/);
  assert.match(read(web),/data\.closingMinor/);
  assert.match(read(web),/account==="bank"&&data\.bankReconciliation/);
  assert.match(read(native),/R\.string\.cashbook_opening_period/);
  assert.match(read(native),/R\.string\.cashbook_period_balance/);
  assert.match(read(native),/getLong\("closingMinor"\)/);
  assert.match(read(native),/account=="cash"\)"cash_account" else "bank_account"/);
});
test("W29 native ledger identifies and opens existing receipt without inventing a source",()=>{
  assert.match(read(native),/entry\.string\("receiptId"\)\?\.let\{receiptId->/);
  assert.match(read(native),/openReceipt\(receiptId,shownMonth,account\)/);
  assert.match(read(reconcile),/CashbookPanel\(model,openReceipt=\{receiptId,shownMonth,shownAccount->/);
  assert.match(read(reconcile),/if\(actor==model.session\?\.actor\)\{CashbookReturnMemory.remember\(actor,receiptId,shownMonth,shownAccount\);open\(receiptId\)\}/);
});
test("U21 confirmed successful movement summarizes actual verified entry only",()=>{
  assert.match(read(web),/close\(actual\)/);
  assert.match(read(web),/confirmed\.description/);
  assert.match(read(native),/closed\(NativeCashConfirmation\(match\.getString\("description"\)/);
  assert.match(read(native),/confirmed\?\.let\{entry->/);
  assert.match(read(native),/onMonthChange\(it\);confirmed=null/);
});

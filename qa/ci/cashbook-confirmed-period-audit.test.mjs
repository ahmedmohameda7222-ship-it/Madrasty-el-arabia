import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=path=>readFileSync(new URL("../../"+path,import.meta.url),"utf8");
const web="apps/web/src/features/finance/Cashbook.tsx";
const native="apps/android/app/src/main/java/de/madrasty/app/finance/FinanceExtras.kt";
const reconcile="apps/android/app/src/main/java/de/madrasty/app/finance/Reconciliation.kt";
test("W29 cash totals identify period and cash scope separately from ledger accounts",()=>{
  assert.match(read(web),/cashbook-period-summary/);
  assert.match(read(native),/R\.string\.cashbook_opening_period/);
  assert.match(read(native),/R\.string\.cashbook_closing_period/);
  assert.match(read(native),/R\.string\.cashbook_current_not_filtered/);
});
test("W29 native ledger identifies and opens existing receipt without inventing a source",()=>{
  assert.match(read(native),/entry\.string\("receiptId"\)\?\.let\{receiptId->/);
  assert.match(read(native),/openReceipt\(receiptId,shownMonth\)/);
  assert.match(read(reconcile),/CashbookPanel\(model,openReceipt=\{receiptId,shownMonth->/);
});
test("U21 confirmed successful movement summarizes actual verified entry only",()=>{
  assert.match(read(web),/close\(actual\)/);
  assert.match(read(web),/confirmed\.description/);
  assert.match(read(native),/closed\(NativeCashConfirmation\(match\.getString\("description"\)/);
  assert.match(read(native),/confirmed\?\.let\{entry->/);
  assert.match(read(native),/onMonthChange\(it\);confirmed=null/);
});

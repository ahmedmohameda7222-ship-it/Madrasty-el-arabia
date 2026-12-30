import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {test} from 'node:test';
const base='apps/android/app/src/main/java/de/madrasty/app/finance/';
const form=readFileSync(base+'RecordPayment.kt','utf8');
test('Native receipt posting no longer uses volatile generic command IDs',()=>{
  assert.doesNotMatch(form,/schoolCommand\(attempts,"\/finance\/receipts"/);
  assert.equal((form.match(/postRecoverableReceipt\(/g)||[]).length,2);
});
test('Native entry gates both payment forms on durable recovery before rendering',()=>{
  assert.match(form,/ReceiptRecoveryPanel\(/);
  assert.ok(form.indexOf('ReceiptRecoveryPanel(')<form.indexOf('PaymentForm(model'));
  assert.match(form,/recoveryLookup\.isFailure/);
});
test('Native recovery authority makes GET-only signed original receipt and current detail checks',()=>{
  const recovery=readFileSync(base+'ReceiptRecovery.kt','utf8');
  assert.match(recovery,/schoolRequest\("\/finance\/receipts\/recovery",null,"GET",ticket\.key\)/);
  assert.match(recovery,/financeObject\("\/finance\/receipts\/\$\{Uri\.encode\(original\.id\)\}"\)/);
  assert.match(recovery,/verifiedRecoveryReceipt\(/);
});

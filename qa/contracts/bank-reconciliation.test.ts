import assert from "node:assert/strict";
import {test} from "node:test";
import {bankReconciliationInput,bankReconciliationStatus} from "../../packages/contracts/src/finance/cashbook";
const bankVersionId="11111111-1111-4111-8111-111111111111",id="22222222-2222-4222-8222-222222222222",actorId="33333333-3333-4333-8333-333333333333";
const exact={month:"2026-12",bankVersionId,expectedRevision:0,ledgerFingerprint:"a".repeat(64),periodEnd:"2026-12-31",openingMinor:0,closingMinor:-300,statementReference:"Synthetic statement",attested:true};
test("bank attestation accepts explicit zero and signed balances, never inferred or unauthorized inputs",()=>{
  assert.deepEqual(bankReconciliationInput.parse(exact),exact);
  for(const changes of [{attested:false},{openingMinor:null},{closingMinor:10.1},{closingMinor:100000000000001},{ledgerFingerprint:"unknown"},{statementReference:"  "},{expectedRevision:-1},{actorId}])assert.equal(bankReconciliationInput.safeParse({...exact,...changes}).success,false);
});
test("bank reconciliation displays unavailable scope honestly and enforces arithmetic",()=>{
  assert.deepEqual(bankReconciliationStatus.parse({current:null,latest:null}),{current:null,latest:null});
  const base={bankVersionId,maskedIban:"DE •••• 3000",currency:"EUR",periodEnd:exact.periodEnd,recordedNetMinor:-350,ledgerFingerprint:exact.ledgerFingerprint,revision:1};
  const current={...base,canDeclare:true},latest={...base,id,openingMinor:0,closingMinor:-300,varianceMinor:50,statementReference:exact.statementReference,actorId,recordedAt:"2026-12-31T12:00:00Z"};
  assert.equal(bankReconciliationStatus.safeParse({current,latest}).success,true);
  assert.equal(bankReconciliationStatus.safeParse({current,latest:{...latest,varianceMinor:0}}).success,false);
  assert.equal(bankReconciliationStatus.safeParse({current:null,latest}).success,true,"historical statement retained when no current account can be attributed");
});

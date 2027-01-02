import assert from "node:assert/strict";
import test from "node:test";
import {createFinanceSummaryRecoveryGate} from "./finance-summary-recovery-gate.mjs";

const call={method:"GET",url:"/api/v1/finance/reports/summary?period=2027-01"};
for(const mode of ["cold","stale"]){
  test(mode+" rejects only the selected real summary fetch and accepts one retry",async()=>{
    let armed=false,holds=0;
    const gate=createFinanceSummaryRecoveryGate({mode,isArmed:async()=>armed,hold:async()=>{holds++;}});
    await gate.beforeForward(call);
    gate.observeStatus({...call,status:200});
    armed=true;
    await gate.beforeForward({...call,url:call.url+"&studentId=other"});
    await gate.beforeForward({...call,url:"/api/v1/auth/session",method:"POST"});
    if(mode==="stale"){
      await gate.beforeForward(call);
      gate.observeStatus({...call,status:200});
    }
    await assert.rejects(gate.beforeForward(call),/rejected before forwarding/);
    await gate.beforeForward(call);
    gate.observeStatus({...call,status:200});
    assert.equal(holds,1);
    gate.verifyCompleted();
    await assert.rejects(gate.beforeForward(call),/repeated/);
    assert.throws(()=>gate.verifyCompleted(),/repeated/);
  });
}


test("Finance Summary write attempted after arming cannot qualify the read-only journey",async()=>{
  let armed=false;
  const gate=createFinanceSummaryRecoveryGate({mode:"cold",isArmed:async()=>armed,hold:async()=>{}});
  const write={method:"PATCH",url:"/api/v1/finance/invoices/disposable"};
  await gate.beforeForward(write);
  armed=true;
  await assert.rejects(gate.beforeForward(write),/dispatched a write/);
  assert.throws(()=>gate.verifyCompleted(),/must not dispatch Finance writes/);
});

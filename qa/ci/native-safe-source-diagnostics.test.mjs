import {readFileSync} from "node:fs";
import assert from "node:assert/strict";
import {test} from "node:test";

const runner=readFileSync(new URL("../native/run-authenticated.mjs",import.meta.url),"utf8");
const root="../../apps/android/app/src/nativeQaAndroidTest/java/de/madrasty/app/qa/";
const pause=readFileSync(new URL(root+"NativeGuardianPauseTest.kt",import.meta.url),"utf8");
const payer=readFileSync(new URL(root+"NativePayerScopeClipboardTest.kt",import.meta.url),"utf8");

test("new native failure witnesses expose only bounded allowlisted source locations",()=>{
  const line=runner.split("\n").find(value=>value.includes("raw.matchAll(")&&value.includes("NativeStaffFieldPurposeTest"));
  assert.ok(line);
  for(const name of ["NativeGuardianPauseTest","NativePayerScopeClipboardTest","NativeScheduleReportOwnerTest","NativeMonthlyBatchOwnerTest"])assert.ok(line.includes("|"+name));
  assert.ok(line.includes(")\\.kt:\\d+/g"));
  assert.match(line,/\.slice\(0,12\)/);
  assert.ok(runner.includes('console.error("Native assertion source locations: "+sites.join(", "))'));
});
test("new pause and payer diagnostics contain only constant stage, source line and exception class",()=>{
  for(const [code,id] of [[pause,"W28"],[payer,"W07"]]){
    const log=code.split("\n").find(line=>line.includes('android.util.Log.e("MadrastyNativeQA","Native '+id+' stage='));
    assert.equal(log?.trim(),'android.util.Log.e("MadrastyNativeQA","Native '+id+' stage="+stage+" sourceLine="+line+" type="+failure.javaClass.simpleName)');
    assert.match(code,/catch\(failure:Throwable\)/);
    assert.match(code,/throw failure\s*\}finally/);
    const assignments=[...code.matchAll(/^\s*(?:var )?stage\s*=\s*"([^"]+)"/gm)].map(match=>match[1]);
    assert.ok(assignments.length>=7&&assignments.every(value=>new RegExp("^"+id.toLowerCase()+"-[a-z-]+$").test(value)));
  }
});

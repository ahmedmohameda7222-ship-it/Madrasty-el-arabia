import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const base=new URL("../../apps/android/app/src/nativeQaAndroidTest/java/de/madrasty/app/qa/",import.meta.url);
const read=name=>readFileSync(new URL(name,base),"utf8");
const owners=["NativeGuardianPauseTest.kt","NativePayerScopeClipboardTest.kt","NativeScheduleReportOwnerTest.kt","NativeMonthlyBatchOwnerTest.kt"];
test("isolated native raster waits for stable app ownership and verifies both sides of one capture",()=>{
  const helper=read("NativeOwnedRaster.kt");
  assert.match(helper,/expectedPackage=="de\.madrasty\.app\.nativeqa"/);
  assert.match(helper,/focused&&owner==expectedPackage/);
  assert.match(helper,/deadline=SystemClock\.elapsedRealtime\(\)\+8_000/);
  assert.match(helper,/now-continuousSince>=450/);
  assert.match(helper,/assertTrue\("Actual app must stably own the raster",stable\)/);
  assert.match(helper,/assertTrue\("Actual app must own the immediate pre-capture window",windowOwner\(\)\.first\)/);
  assert.equal((helper.match(/takeScreenshot\(\)/g)??[]).length,1);
  assert.match(helper,/takeScreenshot\(\)[\s\S]*?assertTrue\("No external window may obscure the actual app raster",owned\)/);
  for(const name of owners){
    const source=read(name);
    assert.match(source,/captureStableAppOwnedRaster\(instrumentation,context\.packageName,stage\)/,name);
    assert.doesNotMatch(source,/takeScreenshot\(\)/,name);
    assert.match(source,/Bitmap\.CompressFormat\.PNG/,name);
  }
});

import {readFileSync as read} from "node:fs";
import assert from "node:assert/strict";
import {test} from "node:test";
const root="apps/android/app/src/nativeQaAndroidTest/java/de/madrasty/app/qa/";
test("held homework validates actual disabled labeled editable-text values and disabled date controls, not SetText action",()=>{
 const s=read(root+"NativeHomeworkCreateRetryTest.kt","utf8");
 assert.match(s,/fun pendingField\(text:String\)=named\(text\) and SemanticsMatcher\.keyIsDefined\(SemanticsProperties\.EditableText\) and isNotEnabled\(\)/);
 assert.match(s,/unique\(pendingField\("Titel der Hausaufgabe"\)\)\.config\[SemanticsProperties\.EditableText\]/);
 assert.match(s,/unique\(pendingField\("Aufgabenstellung"\)\)/);
 assert.match(s,/unique\(pendingDate\("Aufgegeben am"\)\)/);assert.match(s,/unique\(pendingDate\("Fällig am"\)\)/);
 assert.match(s,/disabled\.performTouchInput\{click\(\)\}/);assert.match(s,/assertTrue\("Actual homework save action must be disabled",isNotEnabled\(\)\.matches\(saveNode\)\)/);
});
test("held bulk score uses disabled exact student semantics and stable real focused inset witness even for multiple owned roots",()=>{
 const s=read(root+"NativeGradeBulkSaveRetryTest.kt","utf8");
 assert.match(s,/if\(owners\.isEmpty\(\)\)null else owners\.any\{it\.isVisible\(WindowInsets\.Type\.ime\(\)\)\}/);
 assert.match(s,/appOwnsActiveWindow\(\)/);assert.match(s,/grade-bulk-ime stage=/);
 assert.match(s,/unique\(pendingEdit\)\.config\[SemanticsProperties\.EditableText\]/);assert.match(s,/unique\(pendingUntouched\)/);
 assert.match(s,/assertTrue\("Actual bulk action must be disabled",isNotEnabled\(\)\.matches\(saveNode\)\)/);
});
test("native retry pre-arm cancels asynchronous IME show, waits for stable owned zero-inset geometry, and keeps held raster ownership strict",()=>{
 for(const name of ["NativeGradeBulkSaveRetryTest.kt","NativeHomeworkCreateRetryTest.kt"]){
  const s=read(root+name,"utf8");
  assert.match(s,/fun hideOwnedIme\(\)[\s\S]*?windowInsetsController\?\.hide\(WindowInsets\.Type\.ime\(\)\)/);
  assert.match(s,/hideOwnedIme\(\)[\s\S]*?compose\.waitUntil\(10_000\)\{[\s\S]*?if\(witness\.visible==true\|\|witness\.bottomPx>0\)hideOwnedIme\(\)/);
  assert.match(s,/witness\.visible==false&&witness\.bottomPx==0&&appOwnsActiveWindow\(\)/);
  assert.match(s,/SystemClock\.elapsedRealtime\(\)-since>=450/);
  assert.match(s,/fun captureHeld[\s\S]*?assertTrue\("Actual app must own the held-window raster",appOwnsActiveWindow\(\)\)[\s\S]*?takeScreenshot\(\)[\s\S]*?assertTrue\("No external window may obscure the held raster",appOwnsActiveWindow\(\)\)[\s\S]*?checkPending\(\)/);
  assert.match(s,/stage=\$stage[\s\S]*?active=\$\{activeWindowKind\(\)\}/);
  assert.doesNotMatch(s,/sendKeyDownUpSync\(KeyEvent\.KEYCODE_BACK\)/);
 }
});

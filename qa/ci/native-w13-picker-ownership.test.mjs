import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source=readFileSync(new URL("../../apps/android/app/src/nativeQaAndroidTest/java/de/madrasty/app/qa/NativeSavedImportResumeTest.kt",import.meta.url),"utf8");
test("W13 actual SAF destination is an owned path or an actionable drawer root",()=>{
  assert.match(source,/fun clickableAncestor\([\s\S]*?action\.isVisibleToUser&&action\.isEnabled&&action\.isClickable/);
  assert.match(source,/fun currentDownloads\([\s\S]*?resource\.contains\("breadcrumb"\)[\s\S]*?resource=="toolbar"/);
  assert.match(source,/if\(systemNodes\(\)\.none\(::currentDownloads\)\)\{/);
  assert.match(source,/systemFind\("actionable Downloads root"\)\{node->[\s\S]*?downloads\(node\)&&!currentDownloads\(node\)&&clickableAncestor\(node\)!=null/);
  assert.doesNotMatch(source,/systemFind\("Downloads root",::downloads\)/);
  assert.match(source,/root\.packageName\.toString\(\)\.endsWith\("documentsui"\)/);
  assert.match(source,/systemClick\(save\)[\s\S]*?assertArrayEquals\(expectedBytes,bytes\)/);
  assert.match(source,/assertEquals\(before\.toString\(\),authority\("\$job\/status"\)\.getJSONObject\("data"\)\.toString\(\)\)/);
  assert.match(source,/noReceipt\(\)/);
  assert.match(source,/systemFind\("exact renamed document filename"\)\{node->fileNameEditor\(node\)&&node\.text\?\.toString\(\)==outputName\}/);
  assert.match(source,/val deadline=android\.os\.SystemClock\.elapsedRealtime\(\)\+5_000[\s\S]*?exactFile\(outputPath,true\)/);
  assert.match(source,/assertTrue\("Actual SAF save must materialize the exact chosen Downloads file",present\)[\s\S]*?val bytes=shellBytes\("cat/);
  assert.match(source,/val expectedBytes=expected\.toByteArray\(Charsets\.UTF_8\)[\s\S]*?assertArrayEquals\(expectedBytes,bytes\)/);
  assert.doesNotMatch(source,/bufferedReader\(Charsets\.UTF_8\)\.use\{it\.readText\(\)\}/);
  assert.match(source,/captureStableAppOwnedRaster\(instrumentation,context\.packageName,"w13-\$stage"\)/);
  assert.match(source,/result\.get\(6,java\.util\.concurrent\.TimeUnit\.SECONDS\)/);
  assert.match(source,/shellBytes\("stat -c %s "\+safeFile\(path\)\)/);
  assert.match(source,/shellBytes\("cat "\+safeFile\(outputPath\)\)/);
  assert.match(source,/shellBytes\("rm -f "\+safeFile\(outputPath\)\)/);
});

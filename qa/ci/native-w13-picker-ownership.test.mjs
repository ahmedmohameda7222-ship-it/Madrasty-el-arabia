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
  assert.match(source,/systemClick\(save\)[\s\S]*?assertEquals\(expected,text\)/);
  assert.match(source,/assertEquals\(before\.toString\(\),authority\("\$job\/status"\)\.getJSONObject\("data"\)\.toString\(\)\)/);
  assert.match(source,/noReceipt\(\)/);
});

import assert from "node:assert/strict";
import {test} from "node:test";
import {authorizedChild,guardianSelectionLocation} from "../../apps/web/src/features/school/guardian-selection.ts";
const children=[{id:"a"},{id:"b"}];
test("explicit authorized route wins; otherwise keep only an authorized remembered child",()=>{
 assert.equal(authorizedChild(children,"b","a")?.id,"b");
 assert.equal(authorizedChild(children,"revoked","b")?.id,"b");
 assert.equal(authorizedChild(children,undefined,"revoked")?.id,"a");
 assert.equal(authorizedChild([], "revoked","revoked"),undefined);
 assert.equal(authorizedChild(undefined,"a","b"),undefined);
});

test("switching a scoped child preserves date/filter context but discards the previous child's detail",()=>{
 assert.equal(guardianSelectionLocation("/ar/school/more/homework?returnChild=a&child=a&work=old","b"),"/ar/school/more/homework?returnChild=b&child=b");
 assert.equal(guardianSelectionLocation("/de/school/children/a/attendance?period=month&from=2026-12-01&row=old","b"),"/de/school/children/b/attendance?period=month&from=2026-12-01");
 assert.equal(guardianSelectionLocation("/de/school/more/exams?exam=old","b"),"/de/school/more/exams?child=b");
 assert.equal(guardianSelectionLocation("/de/school/more/invoices?child=a","b"),undefined);
 assert.equal(guardianSelectionLocation("https://outside.invalid/de/school/more/homework","b"),undefined);
});

test("children root writes the chosen child through the common location mapper", () => {
  assert.equal(guardianSelectionLocation("/de/school/children?child=a#summary", "b"), "/de/school/children?child=b#summary");
});

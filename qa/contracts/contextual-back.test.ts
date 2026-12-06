import assert from "node:assert/strict";
import {test} from "node:test";
import {contextualBack} from "../../apps/web/src/ui/contextual-back";

test("explicit child profile context takes precedence over communication destination",()=>{
  assert.deepEqual(contextualBack({locale:"de",child:"child-one",communication:"feed"},new URLSearchParams()),{
    kind:"child",href:"/de/school/children?child=child-one",
  });
});
test("communication deep links without child context still return to their own destination",()=>{
  assert.deepEqual(contextualBack({locale:"ar",communication:"feed"},new URLSearchParams("returnChild=untrusted")),{
    kind:"communication",href:"/ar/school/messages?section=feed",
  });
  assert.deepEqual(contextualBack({locale:"de",communication:"calendar"},new URLSearchParams("month=2026-12&day=2026-12-05&classId=class-one&view=class&item=discard")),{
    kind:"calendar",href:"/de/school/calendar?month=2026-12&day=2026-12-05&classId=class-one&view=class",
  });
});
test("class and ordinary More destinations remain contextual",()=>{
  assert.deepEqual(contextualBack({locale:"ar",schoolClass:{year:"year-one",id:"class-one"}},new URLSearchParams()),{
    kind:"class",href:"/ar/school/more/classes?year=year-one&class=class-one",
  });
  assert.deepEqual(contextualBack({locale:"de"},new URLSearchParams()),{kind:"more",href:"/de/school/more"});
});

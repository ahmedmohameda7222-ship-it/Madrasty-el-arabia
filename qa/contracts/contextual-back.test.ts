import assert from "node:assert/strict";
import {test} from "node:test";
import {contextualBack,profileReturn} from "../../apps/web/src/ui/contextual-back";

test("explicit child profile context takes precedence over communication destination",()=>{
  assert.deepEqual(contextualBack({locale:"de",child:"child-one",communication:"feed"},new URLSearchParams()),{
    kind:"child",href:"/de/school/children?child=child-one",
  });
});
test("communication deep links without child context still return to their own destination",()=>{
  assert.deepEqual(contextualBack({locale:"ar",communication:"feed"},new URLSearchParams("returnChild=untrusted")),{
    kind:"updates",href:"/ar/school/more/updates",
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

test("family finance returns to unfiltered children and profile returns are restricted",()=>{
 assert.deepEqual(contextualBack({locale:"de"},new URLSearchParams("returnFamily=1")),{kind:"family",href:"/de/school/children"});
 assert.equal(profileReturn("de","/ar/school/more/invoices?student=child&returnChild=child&token=secret"),"/de/school/more/invoices?student=child&returnChild=child");
 for(const bad of ["https://evil.invalid","//evil.invalid","/de/account/sign-in","/de/school/../account/sign-in","/de/school/home#token"])assert.equal(profileReturn("de",bad),"/de/school/home");
});

test("profile back preserves family selection without accepting credential queries",()=>{
 assert.equal(profileReturn("de","/ar/school/more/families?family=f&studentQuery=Ali&token=secret"),"/de/school/more/families?family=f&studentQuery=Ali");
});

test("updates return to Start without losing child precedence",()=>{
  assert.deepEqual(contextualBack({locale:"de",communication:"home"},new URLSearchParams()),{kind:"home",href:"/de/school/home"});
  assert.deepEqual(contextualBack({locale:"de",communication:"home",child:"child-one"},new URLSearchParams()),{kind:"child",href:"/de/school/children?child=child-one"});
});

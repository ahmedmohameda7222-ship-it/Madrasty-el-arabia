import assert from "node:assert/strict";
import {test} from "node:test";
import {contextualBack,profileReturn,invoiceListReturn} from "../../apps/web/src/ui/contextual-back";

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

test("account overlay preserves invoice identity and source overview context",()=>{
 const route="/ar/school/more/invoices?invoice=invoice-one&student=child-two&period=2026-12&returnChild=child-one&returnFinanceOverview=1";
 const result=profileReturn("de",route+"&token=secret&returnTo=https%3A%2F%2Fevil.invalid");
 assert.equal(result,route.replace("/ar/","/de/"));
 assert.equal(invoiceListReturn("de",new URL(result,"https://school.invalid").searchParams),"/de/school/more/finance-reports?student=child-two&period=2026-12&returnChild=child-one");
});
test("account overlay preserves invoice status only on the invoice route",()=>{
 assert.equal(profileReturn("ar","/de/school/more/invoices?state=partial&student=child-one&code=secret"),"/ar/school/more/invoices?state=partial&student=child-one");
 assert.equal(profileReturn("ar","/de/school/home?state=secret&invoice=unrelated&returnFinanceOverview=1"),"/ar/school/home");
});

const overlayChild='c0723170-c32e-4e31-af97-01ee0f438116';
test('attendance and report restore both date bounds in the same child context',()=>{
 for(const path of [`children/${overlayChild}/attendance`,'more/attendance','more/reports']){
  const caller=`/de/school/${path}?child=${overlayChild}&from=2026-12-01&to=2026-12-08&returnChild=${overlayChild}&period=custom&status=late`;
  assert.equal(profileReturn('ar',caller+'&token=secret'),caller.replace('/de/','/ar/'));
 }
});
test('archive/search filter restored with the selected authorized chat',()=>{
 const caller=`/de/school/messages?archived=1&filter=unread&q=QA&thread=${overlayChild}`;
 assert.equal(profileReturn('de',caller+'&token=secret'),caller);
});
test('route-specific parameters cannot propagate from unrelated routes',()=>{
 assert.equal(profileReturn('de','/de/school/home?to=secret&archived=1&filter=unread&token=secret'),'/de/school/home');
});

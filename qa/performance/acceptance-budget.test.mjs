import test from "node:test";
import assert from "node:assert/strict";
import {runInNewContext} from "node:vm";
import { assessLatency } from "./acceptance-budget.mjs";

test("nearest-rank P95 requires 20 independent observations",()=>{
  assert.equal(assessLatency(Array(19).fill(10),100).pass,false);
  const values=[...Array(18).fill(10),99,900];
  const result=assessLatency(values,100);
  assert.equal(result.p95,99);
  assert.equal(result.pass,true);
  assert.equal(assessLatency([...Array(18).fill(10),101,900],100).pass,false);
});

test("missing, invalid or failed samples cannot become passing metrics",()=>{
  for(const value of [null,undefined,NaN,Infinity,-1]){
    assert.equal(assessLatency([...Array(19).fill(10),value],100).pass,false);
  }
  assert.equal(assessLatency(Array(20).fill(10),100,1).pass,false);
  assert.throws(()=>assessLatency(Array(20).fill(10),0));
});

test("Guardian More readiness measures the real embedded preferences, not another persona menu",async()=>{
  const {primarySelector}=await import("./navigation-probe.mjs");
  assert.equal(primarySelector("guardian","more"),'.reference-preferences .reference-preference-form select[name="theme"]');
  assert.equal(primarySelector("admin","more"),".more-row");
  assert.equal(primarySelector("teacher","more"),".more-row");
  assert.equal(primarySelector("admin","home"),"[data-admin-home] a[data-admin-home-card]");
  assert.equal(primarySelector("admin","home",true),".admin-start-hero");
});

test("navigation readiness recognizes only the committed implicit child canonicalization",async()=>{
  const {installNavigationProbe}=await import("./navigation-probe.mjs");
  const origin="https://qa.example",children="/ar/school/children";
  const child="1d5cdab3-8825-4db4-b78a-c2a3dfe2a9fa",other="2d5cdab3-8825-4db4-b78a-c2a3dfe2a9fa";
  function fixture({target,current,anchor=current,isActive=true,blocked=false}){
    let frame,start,href=target,tick=0;
    const visible={getClientRects:()=>[1]};
    const main={...visible,querySelectorAll:()=>[visible],querySelector:()=>blocked?{}:null};
    const link={
      getAttribute:name=>name==="href"?href:isActive?"page":null,
      querySelector:()=>null,addEventListener:(_name,fn)=>{start=fn;},removeEventListener:()=>{},
    };
    const root={querySelectorAll:()=>[link],querySelector:()=>main};
    const window={},context={
      window,URL,location:new URL(origin+"/ar/school/home"),
      document:{querySelector:()=>root},performance:{now:()=>++tick},getComputedStyle:()=>({visibility:"visible"}),
      requestAnimationFrame:fn=>{frame=fn;return tick;},cancelAnimationFrame:()=>{},
      MutationObserver:class {observe(){} disconnect(){}},
    };
    runInNewContext(`(${installNavigationProbe.toString()})(target,options)`,{
      ...context,target:link,options:{primarySelector:".guardian-child-panel a"},
    });
    start();
    function destination(path,linkPath=path){
      context.location.href=new URL(path,origin).href;href=linkPath;
      frame();frame();
    }
    destination(current,anchor);
    return {probe:window.qaNavProbe,destination};
  }
  const exact=fixture({target:children,current:children+"?child="+child});
  assert.equal(exact.probe.readyFrames,2);
  assert.notEqual(exact.probe.routeCommit,null);
  assert.equal(exact.probe.rollbacks,0);
  exact.destination("/ar/school/home");
  assert.equal(exact.probe.readyFrames,0);
  assert.ok(exact.probe.rollbacks>0);
  for(const sample of [
    {target:children+"?child="+other,current:children+"?child="+child},
    {target:children+"?scope=one",current:children+"?scope=two&child="+child},
    {target:children,current:children+"?child="+child+"&child="+other},
    {target:children,current:children+"?child="+child,anchor:children+"?child="+other},
    {target:children,current:children+"?child="+child,isActive:false},
    {target:children,current:children+"?child="+child,blocked:true},
  ])assert.equal(fixture(sample).probe.readyFrames,0,JSON.stringify(sample));
});

test("critical production journeys require twenty independent passes and no retry credit",async()=>{
  const { assessJourneyReport }=await import("./acceptance-budget.mjs");
  const passed={expectedStatus:"passed",status:"expected",results:[{status:"passed",retry:0}]};
  const report={stats:{expected:20,unexpected:0,flaky:0,skipped:0},suites:[{specs:[{tests:Array.from({length:20},()=>structuredClone(passed))}]}]};
  assert.equal(assessJourneyReport(report).pass,true);
  for(const stats of [
    {...report.stats,expected:19},
    {...report.stats,expected:21},
    {...report.stats,unexpected:1},
    {...report.stats,flaky:1},
    {...report.stats,skipped:1},
    {expected:20},
    null,
  ])assert.equal(assessJourneyReport({...report,stats}).pass,false);
  assert.equal(assessJourneyReport(null).pass,false);
  assert.equal(assessJourneyReport({...report,suites:[]}).pass,false);
  for(const result of [
    {...passed,expectedStatus:"failed",results:[{status:"failed",retry:0}]},
    {...passed,results:[{status:"failed",retry:0},{status:"passed",retry:1}]},
    {...passed,results:[{status:"passed",retry:1}]},
    {...passed,results:[{status:"skipped",retry:0}]},
  ]){
    const altered=structuredClone(report);
    altered.suites[0].specs[0].tests[0]=result;
    assert.equal(assessJourneyReport(altered).pass,false);
  }
});

test("critical journey diagnostics retain correlated navigation events without query parameters",async()=>{
  const {EventEmitter}=await import("node:events");
  const {installCriticalJourneyDiagnostics}=await import("./navigation-probe.mjs");
  const page=new EventEmitter();
  page.mainFrame=()=>frame;
  const frame={url:()=>"https://qa.example/de/school/children?child=private"};
  const context=new EventEmitter();
  context.pages=()=>[page];
  context.addInitScript=async script=>assert.equal(typeof script,"function");
  const report=await installCriticalJourneyDiagnostics(context,"https://qa.example");
  const request={url:frame.url,resourceType:()=>"fetch",headers:()=>({rsc:"1"})};
  context.emit("request",request);
  context.emit("response",{request:()=>request,status:()=>200});
  context.emit("requestfinished",request);
  page.emit("framenavigated",frame);
  page.emit("console",{text:()=>'QA_CRITICAL_NAV '+JSON.stringify({event:"click",path:"/de/school/children",browserMs:12})});
  context.emit("request",{url:()=>"https://unrelated.example/private?token=secret"});
  const data=report();
  assert.equal(data.events.length,5);
  assert.deepEqual(data.events.slice(0,3).map(e=>[e.event,e.requestId,e.rsc]),[["request",1,true],["response",1,undefined],["finished",1,undefined]]);
  assert.ok(data.events.some(e=>e.event==="frame"));
  assert.ok(data.events.some(e=>e.event==="click"&&e.browserMs===12));
  assert.doesNotMatch(JSON.stringify(data),/private|secret|unrelated/);
});

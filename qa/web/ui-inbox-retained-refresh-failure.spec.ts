import {createHash,randomUUID} from "node:crypto";
import {mkdir,writeFile} from "node:fs/promises";
import {expect,test} from "@playwright/test";
import {directoryEntrySchema} from "../../packages/contracts/src/account";
import {threadDetail,threadReceipt} from "../../packages/contracts/src/comms/threads";
import {schoolFixtures} from "../fixtures/school";
import {setUpCalendar} from "../fixtures/calendar";
import {fixtureApi} from "../support/api";
import {browserOptionsFor} from "../support/editor-platform";
import {localOrigin,performanceProduction} from "../support/target";

const active=process.env.QA_V3_INBOX_REFRESH_FAILURE_ACTIVE==="1";
const profile=process.env.QA_V3_INBOX_REFRESH_FAILURE_ADAPTER??"web";
if(!["ios","android","web"].includes(profile))throw Error("Expected established Inbox adapter");

if(active)test("UI-T09-07 signed populated Inbox retains its anchor on refresh failure and recovery",async({browser,browserName})=>{
 test.setTimeout(240_000);
 expect(browserName).toBe(profile==="ios"?"webkit":"chromium");
 const school=schoolFixtures(),observations:Record<string,unknown>[]=[],shots:{path:string;sha256:string}[]=[];
 const dir="qa-artifacts/ui-after",manifests="qa-artifacts/ui-manifests";
 await mkdir(dir,{recursive:true});await mkdir(manifests,{recursive:true});
 try{
  await school.seed();await setUpCalendar(school,await school.bearer("admin","admin"));
  for(const locale of ["de","ar"] as const){
   const auth={token:await school.bearer(locale==="de"?"guardian-de":"guardian-ar","guardian"),persona:"guardian" as const};
   const contacts=directoryEntrySchema.array().parse((await fixtureApi(school,"/directory?limit=100",auth)).payload.data);
   const office=contacts.find(row=>row.target.kind==="office"),teacher=contacts.find(row=>row.target.kind==="person"&&row.displayName==="يوسف عبد الرحمن محمود");
   expect(office&&teacher).toBeTruthy();
   const fixtures=[];
   for(const [index,contact] of [office!,teacher!].entries()){
    const {threadId}=threadReceipt.parse((await fixtureApi(school,"/threads",{...auth,method:"POST",key:randomUUID(),
      body:{target:contact.target},status:[200,201]})).payload.data);
    const key=randomUUID(),body="QA retained inbox "+locale+" "+index;
    await fixtureApi(school,"/threads/"+threadId+"/messages",{...auth,method:"POST",key,status:201,body:{clientMessageId:key,body}});
    const read=async()=>threadDetail.parse((await fixtureApi(school,"/threads/"+threadId,auth)).payload.data);
    const before=await read();
    if(before.readThroughSeq!==before.lastSequence)await fixtureApi(school,"/threads/"+threadId+"/state",{...auth,method:"PATCH",body:{readThroughSeq:before.lastSequence}});
    const ready=await read();
    expect(ready.readThroughSeq).toBe(ready.lastSequence);
    fixtures.push({threadId,body,read,ready});
   }
   expect(new Set(fixtures.map(x=>x.threadId)).size).toBe(2);
   const ctx=await browser.newContext({...browserOptionsFor(profile),baseURL:localOrigin,ignoreHTTPSErrors:performanceProduction,
     serviceWorkers:"block",viewport:profile==="web"?{width:1280,height:300}:{width:390,height:420},locale:locale==="de"?"de-DE":"ar-EG"});
   let writes=0,reads=0,phase:"idle"|"fail"|"recover"="idle",release=()=>{};
   let gate=Promise.resolve();
   try{
    await ctx.addCookies([{name:performanceProduction?"__Host-madrasty-session":"madrasty-session",value:auth.token,url:localOrigin,httpOnly:true,secure:performanceProduction,sameSite:"Lax"},
      {name:"madrasty-ui-locale",value:locale,url:localOrigin}]);
    await ctx.route(u=>u.origin===localOrigin&&u.pathname.startsWith("/api/v1/"),async route=>{
     const req=route.request(),path=new URL(req.url()).pathname;
     if(!["GET","HEAD","OPTIONS"].includes(req.method())){writes++;await route.abort();return;}
     if(path!=="/api/v1/threads"||req.method()!=="GET"||phase==="idle")return route.continue();
     const current=phase;reads++;await gate;
     if(current==="fail")return route.abort("failed");
     return route.continue();
    });
    const page=await ctx.newPage();
    await page.goto("/"+locale+"/school/messages");
    await expect(page.locator(".school-shell")).toHaveAttribute("data-platform",profile);
    const main=page.locator("#school-content"),inbox=page.locator(".inbox-panel"),rows=inbox.locator(".comms-thread-row");
    await expect(rows).toHaveCount(2);
    for(const f of fixtures)await expect(rows.filter({hasText:f.body})).toHaveCount(1);
    let anchor=rows.filter({hasText:fixtures[1].body});
    await expect(anchor).toBeVisible();
    const header=page.locator(".school-shell > .school-header");
    const trigger=page.getByLabel(locale==="de"?"Unterhaltungen filtern":"تصفية المحادثات",{exact:true});
    const refresh=page.getByRole("button",{name:locale==="de"?"Aktualisieren":"تحديث",exact:true});
    const notice=inbox.getByRole("alert");
    const sample=async()=>({top:await main.evaluate(el=>el.scrollTop),anchor:(await anchor.boundingBox())!.y,header:(await header.boundingBox())!.y,
      rows:await rows.evaluateAll(items=>items.map(el=>new URL((el as HTMLAnchorElement).href).searchParams.get("thread")))});
    const same=async(base:Awaited<ReturnType<typeof sample>>)=>{
     await expect(rows).toHaveCount(2);await expect(anchor).toBeVisible();
     const current=await sample();
     expect(current.rows).toEqual(base.rows);
     expect(Math.abs(current.top-base.top)).toBeLessThanOrEqual(2);
     expect(Math.abs(current.anchor-base.anchor)).toBeLessThanOrEqual(2);
     expect(Math.abs(current.header-base.header)).toBeLessThanOrEqual(1);
     await expect(inbox.locator('[data-async-state="initialLoading"],.async-skeleton')).toHaveCount(0);
     return current;
    };
    const prepare=async()=>{
     await trigger.click();await expect(refresh).toBeVisible();
     // Let the actual existing menu action finish any required scroll into view
     // before sampling the reading anchor. Never change scroll during the hold.
     await refresh.scrollIntoViewIfNeeded();
     return sample();
    };
    const capture=async(stage:string)=>{
     const path=dir+"/inbox-retained-refresh-"+profile+"-"+locale+"-"+stage+".png";
     const png=await page.screenshot({animations:"disabled"});await writeFile(path,png);
     shots.push({path,sha256:createHash("sha256").update(png).digest("hex")});
    };
    await expect.poll(()=>main.evaluate(el=>el.scrollHeight-el.clientHeight)).toBeGreaterThan(20);
    const base=await prepare();
    phase="fail";gate=new Promise<void>(resolve=>{release=resolve;});
    const failed=page.waitForEvent("requestfailed",{predicate:r=>r.method()==="GET"&&new URL(r.url()).pathname==="/api/v1/threads"});
    await refresh.click();
    await expect.poll(()=>reads).toBe(1);
    await same(base);await capture("held-failure");
    release();await failed;
    await expect(notice).toHaveCount(1);
    const afterFailure=await same(base);
    expect(reads).toBe(1);
    await capture("failed-retained");
    phase="idle";
    const recoveryBase=await prepare();
    phase="recover";gate=new Promise<void>(resolve=>{release=resolve;});
    const response=page.waitForResponse(r=>r.request().method()==="GET"&&new URL(r.url()).pathname==="/api/v1/threads"&&r.ok());
    await refresh.click();await expect.poll(()=>reads).toBe(2);
    await same(recoveryBase);
    release();await (await response).finished();
    await expect(notice).toHaveCount(0);
    const recovered=await same(recoveryBase);
    expect(reads).toBe(2);expect(writes).toBe(0);
    for(const f of fixtures)expect(await f.read()).toEqual(f.ready);
    await capture("recovered");
    const topAnchor={base,afterFailure,recoveryBase,recovered,reads,writes};
    // The existing owner also refreshes on its actual 15-second interval.
    // Unlike opening the top menu, that read can occur at a nonzero scroll
    // position. Observe the real interval; do not dispatch a fake wake event.
    phase="idle";
    anchor=rows.filter({hasText:fixtures[0].body});
    await anchor.scrollIntoViewIfNeeded();
    await main.evaluate(el=>{el.scrollTop=Math.min(el.scrollHeight-el.clientHeight,Math.max(24,el.scrollTop));});
    await expect.poll(()=>main.evaluate(el=>el.scrollTop)).toBeGreaterThan(0);
    const scrolledBase=await sample();
    const inMain=async(locator:typeof anchor)=>{
     const [a,b]=await Promise.all([locator.boundingBox(),main.boundingBox()]);
     return !!(a&&b&&a.y+a.height>b.y&&a.y<b.y+b.height);
    };
    expect(await inMain(anchor),"actual retained row must intersect the viewport at nonzero scroll").toBe(true);
    phase="fail";gate=new Promise<void>(resolve=>{release=resolve;});
    const intervalFailure=page.waitForEvent("requestfailed",{predicate:r=>r.method()==="GET"&&new URL(r.url()).pathname==="/api/v1/threads"});
    await expect.poll(()=>reads,{timeout:22_000}).toBe(3);
    const scrolledHeld=await same(scrolledBase);
    expect(await inMain(anchor)).toBe(true);
    await capture("scrolled-held");
    release();await intervalFailure;
    await expect(notice).toBeVisible();
    const scrolledFailed=await same(scrolledBase);
    expect(await inMain(anchor)).toBe(true);
    const warningInViewport=await inMain(notice);
    await capture("scrolled-failed");
    phase="recover";gate=new Promise<void>(resolve=>{release=resolve;});
    const intervalRecovery=page.waitForResponse(r=>r.request().method()==="GET"&&new URL(r.url()).pathname==="/api/v1/threads"&&r.ok(),{timeout:30_000});
    await expect.poll(()=>reads,{timeout:22_000}).toBe(4);
    await same(scrolledBase);
    release();await (await intervalRecovery).finished();
    await expect(notice).toHaveCount(0);
    const scrolledRecovered=await same(scrolledBase);
    expect(await inMain(anchor)).toBe(true);
    expect(reads).toBe(4);expect(writes).toBe(0);
    for(const f of fixtures)expect(await f.read()).toEqual(f.ready);
    await capture("scrolled-recovered");
    phase="idle";
    observations.push({locale,...topAnchor,authorityUnchanged:true,nonzero:{trigger:"existing-15000ms-inbox-interval",anchorThread:fixtures[0].threadId,base:scrolledBase,held:scrolledHeld,failed:scrolledFailed,recovered:scrolledRecovered,warningInViewport,reads:2,writes:0,authorityUnchanged:true}});
   }finally{release();await ctx.close();}
  }
  await writeFile(manifests+"/inbox-retained-refresh-"+profile+".json",JSON.stringify({
    caseId:"UI-T09-07",candidate:process.env.GITHUB_SHA??null,profile,owner:"WF-026",observations,shots
  }));
 }finally{await school.close();}
});

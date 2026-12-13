import {createHash,randomUUID} from "node:crypto";
import {mkdir,writeFile} from "node:fs/promises";
import {expect,test} from "@playwright/test";
import {threadReceipt,threadDetail} from "../../packages/contracts/src/comms/threads";
import {schoolFixtures} from "../fixtures/school";
import {fixtureApi} from "../support/api";
import {browserOptionsFor} from "../support/editor-platform";
import {localOrigin,performanceProduction} from "../support/target";

const active=process.env.QA_V3_ADAPTIVE_PANE_ACTIVE==="1";
const profile=process.env.QA_V3_ADAPTIVE_PANE_ADAPTER??"web";
if(!["ios","android","web"].includes(profile))throw Error("Expected established adaptive pane profile");
test.use({...browserOptionsFor(profile),viewport:{width:600,height:844},serviceWorkers:"block"});

if(active)test("UI-T03-07 signed Conversation measures adaptive panes against actual inner width",async({page,context,browserName})=>{
 test.setTimeout(150_000);
 expect(browserName).toBe(profile==="ios"?"webkit":"chromium");
 const school=schoolFixtures(),observations=[],screenshots:{path:string;sha256:string}[]=[];
 const dir="qa-artifacts/ui-after",manifests="qa-artifacts/ui-manifests";
 await mkdir(dir,{recursive:true});await mkdir(manifests,{recursive:true});
 try{
  await school.seed();
  for(const locale of ["de","ar"] as const){
   const token=await school.bearer(locale==="de"?"guardian-de":"guardian-ar","guardian"),auth={token,persona:"guardian" as const};
   const contacts=(await fixtureApi(school,"/directory?limit=100",auth)).payload.data;
   const office=contacts.find((entry:{target?:{kind:string}})=>entry.target?.kind==="office")?.target;
   expect(office).toBeTruthy();
   const {threadId}=threadReceipt.parse((await fixtureApi(school,"/threads",{...auth,method:"POST",key:randomUUID(),
    body:{target:office},status:[200,201]})).payload.data);
   const id=randomUUID(),preview="QA Adaptive "+id.slice(0,8),draft="QA Draft "+id.slice(0,8);
   await fixtureApi(school,"/threads/"+threadId+"/messages",{...auth,method:"POST",key:id,
    body:{clientMessageId:id,body:preview},status:201});
   const read=async()=>threadDetail.parse((await fixtureApi(school,"/threads/"+threadId,auth)).payload.data);
   const baseline=await read();
   const state=(d:typeof baseline)=>({pinned:d.pinned,muted:d.muted,archived:d.archived,lastSequence:d.lastSequence});
   const prefix=performanceProduction?"__Host-":"",cookie={url:localOrigin,secure:performanceProduction,sameSite:"Lax" as const};
   await context.addCookies([
    {...cookie,name:prefix+"madrasty-session",value:token,httpOnly:true},
    {...cookie,name:prefix+"madrasty-csrf",value:randomUUID().replaceAll("-","")+randomUUID().replaceAll("-","")},
    {...cookie,name:"madrasty-ui-locale",value:locale},
   ]);
   await page.setViewportSize({width:600,height:844});
   await page.goto("/"+locale+"/school/messages?thread="+threadId);
   await expect(page.locator(".school-shell")).toHaveAttribute("data-platform",profile);
   await expect(page.locator("html")).toHaveAttribute("dir",locale==="ar"?"rtl":"ltr");
   const split=page.locator(".comms-split"),screen=split.locator(".comms-thread-screen"),composer=screen.locator(".comms-composer textarea");
   await expect(screen.getByText(preview,{exact:true})).toBeVisible();
   await expect(composer).toBeEditable();
   await composer.fill(draft);
   const writes:string[]=[];
   const observe=(req:import("@playwright/test").Request)=>{
    const p=new URL(req.url()).pathname;
    if(p.startsWith("/api/v1/threads")&&!["GET","HEAD","OPTIONS"].includes(req.method()))writes.push(req.method()+" "+p);
   };
   page.on("request",observe);
   try{
    const geometry=()=>split.evaluate(el=>{
     const root=el.getBoundingClientRect(),detail=el.querySelector(".comms-split-thread")!.getBoundingClientRect();
     const sidebar=el.querySelector(".comms-split-sidebar")?.getBoundingClientRect();
     return {available:root.width,wide:el.getAttribute("data-wide")==="true",list:sidebar?.width??null,
      detail:detail.width,gap:sidebar?Math.max(detail.left-sidebar.right,sidebar.left-detail.right):null,
      documentOverflow:document.documentElement.scrollWidth-document.documentElement.clientWidth,
      paneOverflow:el.scrollWidth-el.clientWidth};
    });
    const samples=[];
    const measure=async(width:number,stage?:string)=>{
     await page.setViewportSize({width,height:844});
     await expect.poll(async()=>{const g=await geometry();return g.wide===(g.available>=704);}).toBe(true);
     const g=await geometry();
     expect(g.documentOverflow).toBeLessThanOrEqual(1);
     expect(g.paneOverflow).toBeLessThanOrEqual(1);
     if(g.wide){
      expect(g.list).toBeGreaterThanOrEqual(320);
      expect(g.detail).toBeGreaterThanOrEqual(360);
      expect(g.gap).toBeGreaterThanOrEqual(24);
      const selected=split.locator(".comms-split-sidebar .comms-thread-row[aria-current=page]");
      await expect(selected).toHaveCount(1);
      expect(new URL((await selected.getAttribute("href"))!,localOrigin).searchParams.get("thread")).toBe(threadId);
     }else{
      expect(g.list).toBeNull();
      expect(Math.abs(g.detail-g.available)).toBeLessThanOrEqual(1);
     }
     expect(new URL(page.url()).searchParams.get("thread")).toBe(threadId);
     await expect(screen.getByText(preview,{exact:true})).toBeVisible();
     await expect(composer).toHaveValue(draft);
     // A short wrapped draft must be fully visible, not merely retained in
     // textarea.value. Only longer content at the 140px cap may scroll.
     const fieldGeometry=()=>composer.evaluate(el=>{
      const field=el as HTMLTextAreaElement;
      return {clientHeight:field.clientHeight,scrollHeight:field.scrollHeight,boxHeight:field.getBoundingClientRect().height};
     });
     await expect.poll(async()=>{const f=await fieldGeometry();return f.scrollHeight-f.clientHeight;}).toBeLessThanOrEqual(1);
     const field=await fieldGeometry();
     expect(field.boxHeight).toBeGreaterThanOrEqual(44);
     expect(field.boxHeight).toBeLessThanOrEqual(140);
     samples.push({outer:width,...g,composer:field});
     if(stage){
      const path=dir+"/adaptive-thread-pane-"+profile+"-"+locale+"-"+stage+".png";
      const bytes=await page.screenshot({animations:"disabled"});
      await writeFile(path,bytes);screenshots.push({path,sha256:createHash("sha256").update(bytes).digest("hex")});
     }
     return g;
    };
    expect((await measure(600)).wide).toBe(false);
    await measure(840);
    expect((await measure(1200,"wide")).wide).toBe(true);
    // Find the two adjacent outer widths straddling the measured inner boundary.
    let lo=600,hi=1200;
    while(hi-lo>1){const mid=Math.floor((lo+hi)/2);if((await measure(mid)).wide)hi=mid;else lo=mid;}
    const below=await measure(lo,"below"),above=await measure(hi,"above");
    expect(below.available).toBeGreaterThanOrEqual(702);
    expect(below.available).toBeLessThan(704);
    expect(above.available).toBeGreaterThanOrEqual(704);
    expect(above.available).toBeLessThanOrEqual(706);
    expect(writes).toEqual([]);
    expect(state(await read())).toEqual(state(baseline));
    observations.push({locale,samples,boundary:{below,above},selectedRecordRetained:true,draftRetained:true,mutations:0});
   }finally{page.off("request",observe);}
  }
  await writeFile(manifests+"/adaptive-thread-pane-"+profile+".json",JSON.stringify({
   candidate:process.env.GITHUB_SHA??null,caseId:"UI-T03-07",owner:"WF-026",profile,fixture:"signed-isolated-thread-adaptive",observations,screenshots
  }));
 }finally{await school.close();}
});

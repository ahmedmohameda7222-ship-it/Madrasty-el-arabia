import {createHash,randomUUID} from "node:crypto";
import {mkdir,writeFile} from "node:fs/promises";
import {expect,test,type Locator,type Page} from "@playwright/test";
import {threadReceipt,threadDetail} from "../../packages/contracts/src/comms/threads";
import {familyGroupDetail} from "../../packages/contracts/src/school/families";
import {schoolFixtures} from "../fixtures/school";
import {setUpCalendar} from "../fixtures/calendar";
import {fixtureApi} from "../support/api";
import {browserOptionsFor} from "../support/editor-platform";
import {localOrigin,performanceProduction} from "../support/target";

const active=process.env.QA_V3_SIBLING_ACTION_ACTIVE==="1";
const profile=process.env.QA_V3_SIBLING_ACTION_ADAPTER??"android";
if(!["ios","android","web"].includes(profile))throw Error("Expected established sibling-action profile");
test.use({...browserOptionsFor(profile),viewport:{width:profile==="web"?1280:320,height:844},serviceWorkers:"block"});
const minimum=profile==="android"?48:44;
const words={
 de:{menu:"Chat-Aktionen",back:"Zurück zu den Chats",children:"Kinder",payer:"Zahlungsverantwortung"},
 ar:{menu:"خيارات المحادثة",back:"العودة إلى المحادثات",children:"الأطفال",payer:"مسؤول السداد"},
} as const;

async function boundary(primary:Locator,action:Locator){
 await primary.scrollIntoViewIfNeeded();
 await action.scrollIntoViewIfNeeded();
 const a=await primary.boundingBox(),b=await action.boundingBox();
 if(!a||!b)throw Error("Both existing independent targets must be mounted");
 const horizontal=Math.max(a.x-b.x-b.width,b.x-a.x-a.width);
 const vertical=Math.max(a.y-b.y-b.height,b.y-a.y-a.height);
 const direction=horizontal>=vertical?(b.x>=a.x+a.width?"right":"left"):(b.y>=a.y+a.height?"bottom":"top");
 const point=(r:typeof a,d:string)=>d==="right"?[r.x+r.width-2,r.y+r.height/2]:
  d==="left"?[r.x+2,r.y+r.height/2]:d==="bottom"?[r.x+r.width/2,r.y+r.height-2]:[r.x+r.width/2,r.y+2];
 const opposite=direction==="right"?"left":direction==="left"?"right":direction==="bottom"?"top":"bottom";
 const first=point(a,direction),second=point(b,opposite);
 const own=(control:Locator,xy:number[])=>control.evaluate((el,p)=>el.contains(document.elementFromPoint(p[0],p[1])),xy);
 const semantics=async(control:Locator,neighbor:number[])=>control.evaluate((el,p)=>({
  nested:el.querySelectorAll("a[href],button,input,select,textarea,[role=button],[role=link]").length,
  coversNeighbor:el.contains(document.elementFromPoint(p[0],p[1])),
 }),neighbor);
 const sample={primary:a,action:b,separation:Math.max(horizontal,vertical),direction,first,second,
  firstOwn:await own(primary,first),secondOwn:await own(action,second),
  primarySemantics:await semantics(primary,second),actionSemantics:await semantics(action,first)};
 expect(sample.separation,JSON.stringify(sample)).toBeGreaterThanOrEqual(0);
 for(const box of [a,b]){
  expect(box.width,JSON.stringify(sample)).toBeGreaterThanOrEqual(minimum);
  expect(box.height,JSON.stringify(sample)).toBeGreaterThanOrEqual(minimum);
 }
 expect([sample.firstOwn,sample.secondOwn],JSON.stringify(sample)).toEqual([true,true]);
 expect([sample.primarySemantics,sample.actionSemantics],JSON.stringify(sample)).toEqual([
  {nested:0,coversNeighbor:false},{nested:0,coversNeighbor:false}]);
 return sample;
}
const tap=(page:Page,xy:number[])=>profile==="web"?page.mouse.click(xy[0],xy[1]):page.touchscreen.tap(xy[0],xy[1]);
async function images(owner:string){
 const dir="qa-artifacts/ui-after",manifests="qa-artifacts/ui-manifests";
 await mkdir(dir,{recursive:true});await mkdir(manifests,{recursive:true});
 const screenshots:{path:string;sha256:string}[]=[];
 return {
  capture:async(control:Locator,locale:string,stage:string)=>{
   const bytes=await control.screenshot({animations:"disabled"});
   const path=dir+"/sibling-action-"+owner+"-"+profile+"-"+locale+"-"+stage+".png";
   await writeFile(path,bytes);screenshots.push({path,sha256:createHash("sha256").update(bytes).digest("hex")});
  },
  finish:async(observations:unknown[])=>writeFile(manifests+"/sibling-action-"+owner+"-"+profile+".json",JSON.stringify({
   candidate:process.env.GITHUB_SHA??null,caseId:"UI-T02-09",owner:owner==="inbox"?"WF-026":"WF-066/FamilyGroups",
   profile,fixture:"signed-isolated-"+owner+"-boundary",observations,screenshots,
  })),
 };
}

if(active)test("UI-T02-09 signed Inbox row and menu edges invoke distinct actions",async({page,context,browserName})=>{
 test.setTimeout(150_000);
 expect(browserName).toBe(profile==="ios"?"webkit":"chromium");
 const school=schoolFixtures();
 try{
  await school.seed();
  const evidence=await images("inbox"),observations=[];
  for(const locale of ["de","ar"] as const){
   const t=words[locale],token=await school.bearer(locale==="de"?"guardian-de":"guardian-ar","guardian"),auth={token,persona:"guardian" as const};
   const contacts=(await fixtureApi(school,"/directory?limit=100",auth)).payload.data;
   const office=contacts.find((entry:{target?:{kind:string}})=>entry.target?.kind==="office")?.target;
   expect(office).toBeTruthy();
   const {threadId}=threadReceipt.parse((await fixtureApi(school,"/threads",{...auth,method:"POST",key:randomUUID(),
    body:{target:office},status:[200,201]})).payload.data);
   const clientMessageId=randomUUID(),preview="QA Boundary "+clientMessageId.slice(0,8);
   await fixtureApi(school,"/threads/"+threadId+"/messages",{...auth,method:"POST",key:clientMessageId,
    body:{clientMessageId,body:preview},status:201});
   const read=async()=>threadDetail.parse((await fixtureApi(school,"/threads/"+threadId,auth)).payload.data);
   const before=await read();
   const state=(d:typeof before)=>({pinned:d.pinned,muted:d.muted,archived:d.archived,lastSequence:d.lastSequence});
   const prefix=performanceProduction?"__Host-":"",cookie={url:localOrigin,secure:performanceProduction,sameSite:"Lax" as const};
   await context.addCookies([
    {...cookie,name:prefix+"madrasty-session",value:token,httpOnly:true},
    {...cookie,name:prefix+"madrasty-csrf",value:randomUUID().replaceAll("-","")+randomUUID().replaceAll("-","")},
    {...cookie,name:"madrasty-ui-locale",value:locale},
   ]);
   const caller="/"+locale+"/school/messages";
   await page.goto(caller);
   await expect(page.locator(".school-shell")).toHaveAttribute("data-platform",profile);
   await expect(page.locator("html")).toHaveAttribute("dir",locale==="ar"?"rtl":"ltr");
   const row=page.locator(".inbox-panel .comms-swipe-row").filter({hasText:preview});
   const primary=row.locator(".comms-thread-row"),action=row.getByRole("button",{name:t.menu,exact:true});
   const menu=row.getByRole("group",{name:t.menu,exact:true});
   await expect(primary).toBeVisible();
   if(profile==="web")await action.focus();
   await expect(action).toHaveCSS("opacity","1");
   const writes:{method:string;path:string;body:unknown}[]=[];
   const observe=(req:import("@playwright/test").Request)=>{
    const path=new URL(req.url()).pathname;
    if(path.startsWith("/api/v1/threads")&&!["GET","HEAD","OPTIONS"].includes(req.method()))
     writes.push({method:req.method(),path,body:req.postDataJSON()});
   };
   page.on("request",observe);
   try{
    const first=await boundary(primary,action);
    await evidence.capture(row.locator(".comms-row-main"),locale,"targets");
    const actionEdge=await boundary(primary,action);
    await tap(page,actionEdge.second);
    await expect(menu).toBeVisible();
    await expect(action).toHaveAttribute("aria-expanded","true");
    await expect(page).toHaveURL(new URL(caller,localOrigin).href);
    await expect(page.locator(".comms-thread-screen")).toHaveCount(0);
    expect(writes).toEqual([]);
    await evidence.capture(menu,locale,"menu");
    await page.keyboard.press("Escape");
    await expect(menu).toHaveCount(0);
    await expect(action).toBeFocused();
    const rowEdge=await boundary(primary,action);
    await tap(page,rowEdge.first);
    await expect.poll(()=>new URL(page.url()).searchParams.get("thread")).toBe(threadId);
    const opened=page.locator(".comms-thread-screen");
    await expect(opened).toBeVisible();
    await expect(opened.getByText(preview,{exact:true})).toBeVisible();
    await expect(opened.getByRole("link",{name:t.back,exact:true})).toBeVisible();
    await evidence.capture(opened,locale,"opened");
    // A genuine read acknowledgement is permitted only for this exact thread.
    // No menu command or additional message is permitted by a boundary tap.
    expect(writes.length).toBeLessThanOrEqual(1);
    for(const write of writes){
     expect(write.method).toBe("PATCH");
     expect(write.path).toBe("/api/v1/threads/"+threadId+"/state");
     expect(write.body).toEqual({readThroughSeq:before.lastSequence});
    }
    expect(state(await read())).toEqual(state(before));
    observations.push({locale,width:profile==="web"?1280:320,first,actionEdge,rowEdge,
     menuStayedInCaller:true,exactThreadOpened:true,readerStateUnchanged:true,readAcknowledgements:writes.length});
   }finally{page.off("request",observe);}
  }
  await evidence.finish(observations);
 }finally{await school.close();}
});

if(active)test("UI-T02-09 signed Family child row and payer edges invoke distinct destinations",async({page,context,browserName})=>{
 test.setTimeout(150_000);
 expect(browserName).toBe(profile==="ios"?"webkit":"chromium");
 const school=schoolFixtures();
 try{
  await school.seed();
  const token=await school.bearer("admin","admin"),auth={token,persona:"admin" as const};
  await setUpCalendar(school,token);
  const familyName="QA Family Boundary "+randomUUID().slice(0,8);
  const names=["QA Child Alpha "+randomUUID().slice(0,8),"QA Child Beta "+randomUUID().slice(0,8)];
  const {payload}=await fixtureApi(school,"/school/families",{...auth,method:"POST",status:201,key:randomUUID(),body:{
   displayName:familyName,situation:"separated",guardians:[{displayName:"QA Parent",contactEmail:null,contactPhone:null,correspondenceLocale:"de"}],
   children:names.map(displayName=>({displayName,guardianLinks:[{guardianIndex:0,relationship:"mother",approved:true}]})),
  }});
  const family=payload.data.familyId,path="/school/families/"+family;
  const read=async()=>familyGroupDetail.parse((await fixtureApi(school,path,auth)).payload.data);
  const baseline=await read(),child=baseline.children.find(c=>c.displayName===names[0]);
  if(!child)throw Error("The exact authorized synthetic child was not created");
  expect(baseline.children).toHaveLength(2);
  const payerPath="/finance/children/"+child.id+"/payer";
  const readPayer=async()=> (await fixtureApi(school,payerPath,auth)).payload.data;
  const initialPayer=await readPayer();
  const prefix=performanceProduction?"__Host-":"",cookie={url:localOrigin,secure:performanceProduction,sameSite:"Lax" as const};
  await context.addCookies([{...cookie,name:prefix+"madrasty-session",value:token,httpOnly:true}]);
  let mutations=0;
  await context.route(url=>url.origin===localOrigin&&(url.pathname.startsWith("/api/v1/school/")||url.pathname.startsWith("/api/v1/finance/")),async route=>{
   if(["GET","HEAD","OPTIONS"].includes(route.request().method()))return route.continue();
   mutations++;await route.abort("failed");
  });
  const evidence=await images("family"),observations=[];
  for(const locale of ["de","ar"] as const){
   const t=words[locale],caller="/"+locale+"/school/students?view=guardians&family="+family;
   await context.addCookies([{...cookie,name:"madrasty-ui-locale",value:locale}]);
   const open=async()=>{
    await page.goto(caller);
    await expect(page.locator(".school-shell")).toHaveAttribute("data-platform",profile);
    await expect(page.locator("html")).toHaveAttribute("dir",locale==="ar"?"rtl":"ltr");
    await expect(page.locator(".family-profile-header h1")).toHaveText(familyName);
   };
   await open();
   const children=page.locator(".family-profile section.family-detail-card").filter({has:page.getByRole("heading",{name:t.children,exact:true})});
   const row=children.locator("li").filter({hasText:names[0]!});
   const primary=row.getByRole("button").filter({hasText:names[0]!});
   const action=row.getByRole("link",{name:t.payer,exact:true});
   await expect(row).toHaveCount(1);
   await expect(children.locator("li").filter({hasText:names[1]!})).toHaveCount(1);
   await expect(action).toHaveAttribute("href",new RegExp("student="+child.id+"$"));
   const first=await boundary(primary,action);
   await evidence.capture(row,locale,"targets");
   const payerEdge=await boundary(primary,action);
   const delivered=page.waitForResponse(r=>new URL(r.url()).pathname==="/api/v1"+payerPath&&r.request().method()==="GET");
   await tap(page,payerEdge.second);
   const response=await delivered;
   expect(response.status()).toBe(200);
   expect((await response.json()).data.studentId).toBe(child.id);
   await expect.poll(()=>new URL(page.url()).pathname).toBe("/"+locale+"/school/more/fee-settings");
   expect(new URL(page.url()).searchParams.get("student")).toBe(child.id);
   const payerHeading=page.getByRole("heading",{level:2}).filter({hasText:names[0]!});
   await expect(payerHeading).toBeVisible();
   await expect(page.locator(".family-person-profile")).toHaveCount(0);
   await evidence.capture(payerHeading.locator(".."),locale,"payer");
   // Re-enter the actual same authorized family independently for the other edge.
   await open();
   const rowEdge=await boundary(primary,action);
   await tap(page,rowEdge.first);
   await expect.poll(()=>new URL(page.url()).searchParams.get("student")).toBe(child.id);
   expect(new URL(page.url()).pathname).toBe("/"+locale+"/school/students");
   const detail=page.locator(".family-person-profile");
   await expect(detail.locator("h1")).toHaveText(names[0]!);
   await expect(detail.locator("h1")).not.toHaveText(names[1]!);
   await evidence.capture(detail.locator(".family-profile-header"),locale,"child");
   expect(mutations).toBe(0);
   expect(await read()).toEqual(baseline);
   expect(await readPayer()).toEqual(initialPayer);
   observations.push({locale,width:profile==="web"?1280:320,first,payerEdge,rowEdge,exactChildOpened:true,
    exactPayerScope:true,authorityUnchanged:true,mutations:0});
  }
  await evidence.finish(observations);
 }finally{await school.close();}
});

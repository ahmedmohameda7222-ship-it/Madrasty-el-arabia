import {createHash,randomUUID} from "node:crypto";
import {mkdir,writeFile} from "node:fs/promises";
import {expect,test} from "@playwright/test";
import {threadReceipt,threadDetail} from "../../packages/contracts/src/comms/threads";
import {directoryEntrySchema} from "../../packages/contracts/src/account";
import {schoolFixtures} from "../fixtures/school";
import {setUpCalendar} from "../fixtures/calendar";
import {fixtureApi} from "../support/api";
import {browserOptionsFor} from "../support/editor-platform";
import {localOrigin,performanceProduction} from "../support/target";

const active=process.env.QA_V3_COMPOSER_CAP_ACTIVE==="1";
const profile=process.env.QA_V3_COMPOSER_CAP_ADAPTER??"web";
if(!["ios","android","web"].includes(profile))throw Error("Expected established composer profile");

if(active)test("UI-T11-07 signed existing and first-contact composers preserve multiline drafts and accessible action geometry",async({browser,browserName})=>{
 test.setTimeout(180_000);
 expect(browserName).toBe(profile==="ios"?"webkit":"chromium");
 const school=schoolFixtures(),observations:Record<string,unknown>[]=[],screenshots:{path:string;sha256:string}[]=[];
 const dir="qa-artifacts/ui-after",manifests="qa-artifacts/ui-manifests";
 await mkdir(dir,{recursive:true});await mkdir(manifests,{recursive:true});
 try{
  await school.seed();
  await setUpCalendar(school,await school.bearer("admin","admin"));
  for(const locale of ["de","ar"] as const){
   const auth={token:await school.bearer(locale==="de"?"guardian-de":"guardian-ar","guardian"),persona:"guardian" as const};
   const contacts=directoryEntrySchema.array().parse((await fixtureApi(school,"/directory?limit=100",auth)).payload.data);
   const office=contacts.find(row=>row.target.kind==="office"),teacher=contacts.find(row=>row.target.kind==="person"&&row.displayName==="يوسف عبد الرحمن محمود");
   expect(office).toBeTruthy();expect(teacher).toBeTruthy();
   const teacherPath="/directory/"+teacher!.id,readTeacher=async()=>directoryEntrySchema.parse((await fixtureApi(school,teacherPath,auth)).payload.data);
   const teacherBefore=await readTeacher();expect(teacherBefore.directThreadId??null).toBeNull();
   const {threadId}=threadReceipt.parse((await fixtureApi(school,"/threads",{...auth,method:"POST",key:randomUUID(),
     body:{target:office!.target},status:[200,201]})).payload.data);
   const key=randomUUID(),message="QA Composer "+key.slice(0,8),threadPath="/threads/"+threadId;
   await fixtureApi(school,threadPath+"/messages",{...auth,method:"POST",key,body:{clientMessageId:key,body:message},status:201});
   const read=async()=>threadDetail.parse((await fixtureApi(school,threadPath,auth)).payload.data);
   const baseline=await read();
   if(baseline.readThroughSeq!==baseline.lastSequence)await fixtureApi(school,threadPath+"/state",{
    ...auth,method:"PATCH",body:{readThroughSeq:String(baseline.lastSequence)}});
   const ready=await read();
   expect(ready.readThroughSeq).toBe(ready.lastSequence);
   const state=(d:typeof ready)=>({lastSequence:d.lastSequence,readThroughSeq:d.readThroughSeq,pinned:d.pinned,muted:d.muted,archived:d.archived});
   const short=locale==="de"?"Nachricht für morgen bitte mitbringen":"يرجى إحضار الدفتر للمدرسة غدا";
   const long=Array.from({length:14},(_,i)=>(locale==="de"?"Zeile ":"سطر ")+(i+1)+" "+short).join("\n");
   for(const owner of ["thread","first-contact"] as const){
    const ctx=await browser.newContext({...browserOptionsFor(profile),baseURL:localOrigin,ignoreHTTPSErrors:performanceProduction,
      serviceWorkers:"block",viewport:{width:600,height:844},locale:locale==="de"?"de-DE":"ar-EG"});
    let writes=0;
    try{
     await ctx.addCookies([{name:performanceProduction?"__Host-madrasty-session":"madrasty-session",value:auth.token,
       url:localOrigin,httpOnly:true,secure:performanceProduction,sameSite:"Lax"},{name:"madrasty-ui-locale",value:locale,url:localOrigin}]);
     await ctx.route(u=>u.origin===localOrigin&&u.pathname.startsWith("/api/v1/"),async route=>{
      if(["GET","HEAD","OPTIONS"].includes(route.request().method()))return route.continue();
      writes++;await route.abort();
     });
     const page=await ctx.newPage();
     if(owner==="thread"){
      await page.goto("/"+locale+"/school/messages?thread="+threadId);
      await expect(page.locator(".comms-thread-screen").getByText(message,{exact:true})).toBeVisible();
     }else{
      await page.goto("/"+locale+"/directory");
      const directory=page.locator(".comms-directory");
      await expect(directory.getByRole("button",{name:locale==="de"?"Alle Personen":"كل الأشخاص",exact:true})).toHaveCount(0);
      const row=directory.locator(".comms-person-row").filter({hasText:teacherBefore.displayName!});
      await expect(row).toHaveCount(1);await row.click();
      await expect(page.locator('.comms-directory[data-compose="true"]')).toBeVisible();
      await expect(page.locator(".comms-first-contact").getByRole("heading",{name:teacherBefore.displayName!,exact:true})).toBeVisible();
     }
     await expect(page.locator(".school-shell")).toHaveAttribute("data-platform",profile);
     const composer=page.locator(".comms-composer"),input=composer.locator("textarea"),button=composer.locator(".comms-input-bar > .comms-send-button");
     await expect(input).toBeEditable();
     const mic=locale==="de"?"Sprachnachricht aufnehmen":"تسجيل رسالة صوتية",send=locale==="de"?"Senden":"إرسال";
     const samples:Record<string,unknown>[]=[];
     const geometry=()=>composer.evaluate(el=>{
      const field=el.querySelector("textarea")!,bar=el.querySelector(".comms-input-bar")!;
      const primary=bar.querySelector(".comms-send-button")!,attach=bar.querySelector(".comms-attach-button")!;
      const camera=bar.querySelector(".comms-camera-shortcut");
      const rect=(node:Element)=>{const r=node.getBoundingClientRect();return [r.left,r.top,r.right,r.bottom];};
      const items=[attach,field,...(camera?[camera]:[]),primary].map(rect).sort((a,b)=>a[0]-b[0]);
      const gaps=items.slice(1).map((r,i)=>r[0]-items[i][2]);
      return {field:rect(field),primary:rect(primary),attach:rect(attach),camera:camera?rect(camera):null,
       items,gaps,clientHeight:field.clientHeight,scrollHeight:field.scrollHeight,scrollTop:field.scrollTop,
       bar:rect(bar),composer:rect(el),viewport:[innerWidth,innerHeight],globalOverflow:document.documentElement.scrollWidth-document.documentElement.clientWidth};
     });
     const measure=async(stage:string,mode:"short"|"long"|"empty",shot=true)=>{
      await expect(button).toHaveCount(1);await expect(button).toBeEnabled();
      await expect(button).toHaveAccessibleName(mode==="empty"?mic:send);
      if(mode==="short"||mode==="empty"){
       await expect.poll(async()=>{const g=await geometry();return g.scrollHeight-g.clientHeight;},{message:owner+" "+locale+" "+stage+" short draft visibility"}).toBeLessThanOrEqual(1);
      }
      const g=await geometry(),min=profile==="android"?48:44,span=(r:number[])=>r[2]-r[0],height=(r:number[])=>r[3]-r[1];
      const detail=JSON.stringify({owner,locale,stage,...g});
      for(const control of [g.attach,g.primary,...(g.camera?[g.camera]:[])]){
       expect.soft(span(control),detail).toBeGreaterThanOrEqual(min-0.1);
       expect.soft(height(control),detail).toBeGreaterThanOrEqual(min-0.1);
      }
      expect.soft(height(g.field),detail).toBeGreaterThanOrEqual(44);
      expect.soft(height(g.field),detail).toBeLessThanOrEqual(140.1);
      expect.soft(Math.min(...g.gaps),detail).toBeGreaterThanOrEqual(7.5);
      expect.soft(g.globalOverflow,detail).toBeLessThanOrEqual(1);
      for(const r of g.items){
       expect.soft(r[0],detail).toBeGreaterThanOrEqual(-1);
       expect.soft(r[2],detail).toBeLessThanOrEqual(g.viewport[0]+1);
       expect.soft(r[3],detail).toBeLessThanOrEqual(g.viewport[1]+1);
      }
      if(mode==="long"){
       expect.soft(height(g.field),detail).toBeGreaterThanOrEqual(139);
       expect.soft(g.scrollHeight,detail).toBeGreaterThan(g.clientHeight);
       const scroll=await input.evaluate(el=>{el.scrollTop=el.scrollHeight;return el.scrollTop;});
       expect.soft(scroll,detail).toBeGreaterThan(0);
      }
      if(shot){
       const path=dir+"/composer-cap-"+profile+"-"+owner+"-"+locale+"-"+stage+".png";
       const png=await page.screenshot({animations:"disabled"});
       await writeFile(path,png);screenshots.push({path,sha256:createHash("sha256").update(png).digest("hex")});
      }
      samples.push({stage,mode,...g});
     };
     await input.fill("");await measure("empty","empty");
     await input.fill(short);await measure("short-wide","short",false);
     await page.setViewportSize({width:320,height:844});
     await expect(input).toHaveValue(short);
     // Regression: a width-only change previously clipped 24px of first-contact text on all three adapters.
     await measure("short-narrow","short");
     await input.press("End");await input.press("Enter");
     await expect(input).toHaveValue(short+"\n");
     await input.fill(long);await expect(input).toHaveValue(long);
     await measure("cap","long");
     // Shortened CSS viewport is a keyboard-layout surrogate, not OS IME evidence.
     await page.setViewportSize({width:320,height:480});
     await expect(input).toHaveValue(long);await measure("short-viewport","long");
     await input.fill("");await expect(input).toHaveValue("");await measure("cleared","empty",false);
     expect(writes).toBe(0);
     expect(state(await read())).toEqual(state(ready));
     expect(await readTeacher()).toEqual(teacherBefore);
     observations.push({owner,locale,samples,mutations:writes,newlineRetained:true,authorityUnchanged:true});
    }finally{await ctx.close();}
   }
  }
  await writeFile(manifests+"/composer-cap-"+profile+".json",JSON.stringify({
    candidate:process.env.GITHUB_SHA??null,caseId:"UI-T11-07",owners:["WF-018","WF-020","WF-051"],profile,
    fixture:"signed-existing-thread-and-first-contact",observations,screenshots
  }));
 }finally{await school.close();}
});

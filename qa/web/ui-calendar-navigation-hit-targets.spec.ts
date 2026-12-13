import {createHash,randomUUID} from "node:crypto";
import {mkdir,writeFile} from "node:fs/promises";
import {expect,test,type Locator} from "@playwright/test";
import {settingsSchema,yearSchema,dayExceptionSchema} from "../../packages/contracts/src/school/calendar";
import {schoolFixtures} from "../fixtures/school";
import {fixtureApi} from "../support/api";
import {localOrigin,performanceProduction} from "../support/target";
import {browserOptionsFor} from "../support/editor-platform";

const active=process.env.QA_V3_CALENDAR_NAV_TARGET_ACTIVE==="1";
const profile=process.env.QA_V3_CALENDAR_NAV_TARGET_ADAPTER??"android";
if(!["ios","android","web"].includes(profile))throw Error("Expected established Calendar profile");
test.use({...browserOptionsFor(profile),serviceWorkers:"block"});
const words={
 de:{title:"Schuljahr und Kalender",next:"Nächster Monat",previous:"Vorheriger Monat",today:"Heute",weekdays:"Reguläre Unterrichtstage",close:"Schließen"},
 ar:{title:"السنة الدراسية والتقويم",next:"الشهر التالي",previous:"الشهر السابق",today:"اليوم",weekdays:"تعديل أيام الدراسة",close:"إغلاق"},
} as const;

async function target(control:Locator){
 return control.evaluate(el=>{
  const r=el.getBoundingClientRect();
  const points=[[r.left+2,r.top+r.height/2],[r.right-2,r.top+r.height/2],
    [r.left+r.width/2,r.top+2],[r.left+r.width/2,r.bottom-2]];
  return {left:r.left,right:r.right,top:r.top,bottom:r.bottom,width:r.width,height:r.height,points,
    hits:points.map(([x,y])=>el.contains(document.elementFromPoint(x,y)))};
 });
}
type Target=Awaited<ReturnType<typeof target>>;
const separation=(a:Target,b:Target)=>Math.max(a.left-b.right,b.left-a.right,a.top-b.bottom,b.top-a.bottom);
function facing(a:Target,b:Target){
 const horizontal=Math.max(a.left-b.right,b.left-a.right);
 const vertical=Math.max(a.top-b.bottom,b.top-a.bottom);
 return horizontal>=vertical?(b.left>=a.right?1:0):(b.top>=a.bottom?3:2);
}
const opposite=[1,0,3,2];
if(active)test("UI-T02-01 signed Calendar month arrows and Close have independent effective edge targets",async({page,context,browserName})=>{
 test.setTimeout(150_000);
 expect(browserName).toBe(profile==="ios"?"webkit":"chromium");
 const school=schoolFixtures();
 try{
  await school.seed();
  const admin=await school.bearer("admin","admin"),auth={token:admin,persona:"admin" as const};
  const timezone="Europe/Berlin";
  await fixtureApi(school,"/school/settings",{...auth,key:randomUUID(),method:"PATCH",
   body:{timezone,nameAr:"مدرسة اختبار",nameDe:"QA-Schule",currency:"EUR",dueDay:25,revision:0}});
  const year=yearSchema.parse((await fixtureApi(school,"/school/years",{...auth,key:randomUUID(),method:"POST",
   body:{startsOn:"2023-12-01",endsExclusive:"2024-04-01",teachingWeekdays:[1,2,3,4,5],state:"active"},status:[200,201]})).payload.data);
  const dayPath="/school/years/"+year.id+"/days";
  const authority=async()=>({
   settings:settingsSchema.parse((await fixtureApi(school,"/school/settings",auth)).payload.data),
   years:yearSchema.array().parse((await fixtureApi(school,"/school/years",auth)).payload.data),
   days:dayExceptionSchema.array().parse((await fixtureApi(school,dayPath,auth)).payload.data),
  });
  const before=await authority();
  expect(before.years).toEqual([year]);
  expect(before.days).toEqual([]);
  const prefix=performanceProduction?"__Host-":"";
  await context.addCookies([{name:prefix+"madrasty-session",value:admin,url:localOrigin,httpOnly:true,secure:performanceProduction,sameSite:"Lax"}]);
  let writes=0;
  await context.route(url=>url.origin===localOrigin&&url.pathname.startsWith("/api/v1/school/"),async route=>{
   if(["GET","HEAD","OPTIONS"].includes(route.request().method()))return route.continue();
   writes++;await route.abort("failed");
  });
  const imageDir="qa-artifacts/ui-after",manifestDir="qa-artifacts/ui-manifests";
  await mkdir(imageDir,{recursive:true});await mkdir(manifestDir,{recursive:true});
  const shots:{path:string;sha256:string}[]=[];
  const observations=[];
  const minimum=profile==="android"?48:44;
  const interact=async([x,y]:number[])=>profile==="web"?page.mouse.click(x,y):page.touchscreen.tap(x,y);
  const ordinary=async(control:Locator)=>profile==="web"?control.click():control.tap();
  for(const locale of ["de","ar"] as const){
   const t=words[locale];
   await context.addCookies([{name:"madrasty-ui-locale",value:locale,url:localOrigin}]);
   await page.goto("/"+locale+"/school/more/calendar");
   const shell=page.locator(".school-shell");
   await expect(shell).toHaveAttribute("data-platform",profile);
   await expect(shell).toHaveAttribute("data-persona","admin");
   await expect(page.locator("html")).toHaveAttribute("dir",locale==="ar"?"rtl":"ltr");
   const grid=page.getByRole("region",{name:t.title,exact:true});
   const previous=grid.getByRole("button",{name:t.previous,exact:true});
   const next=grid.getByRole("button",{name:t.next,exact:true});
   const today=grid.getByRole("button",{name:t.today,exact:true});
   const group=previous.locator("..");
   const date=grid.locator('input[type="date"]');
   await expect(date).toHaveAttribute("min","2023-12-01");
   const monthName=(month:string)=>page.evaluate(({month,locale})=>new Intl.DateTimeFormat(
    locale==="ar"?"ar-EG":"de-DE",{month:"long",year:"numeric",timeZone:"UTC"}).format(new Date(month+"T12:00:00Z")),{month,locale});
   const december=await monthName("2023-12-01"),january=await monthName("2024-01-01");
   const assertMonth=async(name:string)=>{
    await expect(grid.getByRole("heading",{level:2,name,exact:true})).toBeVisible();
    await expect(date).toHaveValue("2023-12-01");
   };
   const capture=async(control:Locator,stage:string,width:number)=>{
    const bytes=await control.screenshot({animations:"disabled"});
    const path=imageDir+"/calendar-nav-target-"+profile+"-"+locale+"-"+width+"-"+stage+".png";
    await writeFile(path,bytes);
    shots.push({path,sha256:createHash("sha256").update(bytes).digest("hex")});
   };
   for(const width of [320,profile==="web"?1280:390]){
    await page.setViewportSize({width,height:844});
    await ordinary(today);await assertMonth(december);
    const measure=async()=>{
     await group.evaluate(el=>el.scrollIntoView({block:"center",inline:"nearest",behavior:"instant"}));
     return {previous:await target(previous),next:await target(next),today:await target(today)};
    };
    const sample=await measure();
    const detail=profile+"/"+locale+"/"+width+" "+JSON.stringify(sample);
    const check=(role:string,value:Target)=>{
     expect(value.width,role+" "+detail).toBeGreaterThanOrEqual(minimum);
     expect(value.height,role+" "+detail).toBeGreaterThanOrEqual(minimum);
     expect(value.hits,role+" "+detail).toEqual([true,true,true,true]);
    };
    check("previous",sample.previous);check("next",sample.next);
    const gaps=[separation(sample.previous,sample.next),separation(sample.previous,sample.today),separation(sample.next,sample.today)];
    for(const gap of gaps)expect(gap,detail).toBeGreaterThanOrEqual(8);
    await capture(group,"arrows",width);
    const taps=[];
    // Both facing and outside edges must drive exactly the intended one-month transition.
    for(const outer of [false,true]){
     let m=await measure();
     let i=facing(m.next,m.previous);if(outer)i=opposite[i];
     expect(m.next.hits[i],detail).toBe(true);
     await interact(m.next.points[i]);await assertMonth(january);
     taps.push({control:"next",edge:i,expectedMonth:"2024-01"});
     m=await measure();
     i=facing(m.previous,m.next);if(outer)i=opposite[i];
     expect(m.previous.hits[i],detail).toBe(true);
     await interact(m.previous.points[i]);await assertMonth(december);
     taps.push({control:"previous",edge:i,expectedMonth:"2023-12"});
    }
    const opener=page.getByRole("button",{name:t.weekdays,exact:true});
    const dialog=page.getByRole("dialog",{name:t.weekdays,exact:true});
    const close=dialog.getByRole("button",{name:t.close,exact:true});
    const closes=[];
    for(const edge of [2,1]){
     await ordinary(opener);
     await expect(dialog).toBeVisible();
     await expect(page.locator("dialog:modal")).toHaveCount(1);
     await expect(close).toHaveAccessibleName(t.close);
     await close.scrollIntoViewIfNeeded();
     const bounds=await target(close);
     check("close",bounds);
     expect(Math.abs(bounds.height-bounds.width),"Icon-only Close must not stretch with its heading: "+JSON.stringify(bounds)).toBeLessThanOrEqual(1);
     if(edge===2)await capture(dialog,"close",width);
     const current=await target(close);
     expect(current.hits[edge],detail).toBe(true);
     await interact(current.points[edge]);
     await expect(dialog).toHaveCount(0);
     await expect(opener).toBeFocused();
     await expect(page).toHaveURL(new URL("/"+locale+"/school/more/calendar",localOrigin).href);
     await assertMonth(december);
     closes.push({edge,bounds,callerRestored:true});
    }
    expect(writes).toBe(0);
    observations.push({locale,width,minimum,targets:sample,gaps,taps,closes});
   }
  }
  expect(writes).toBe(0);
  expect(await authority()).toEqual(before);
  await writeFile(manifestDir+"/calendar-nav-target-"+profile+".json",JSON.stringify({
   caseId:"UI-T02-01",owner:"WF-061",profile,fixture:"signed-isolated-school-calendar-navigation",
   actualMonthTransitions:true,localizedClose:true,schoolMutations:0,authorityUnchanged:true,observations,screenshots:shots,
  }));
 }finally{await school.close();}
});

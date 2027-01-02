import {randomUUID} from "node:crypto";
import {mkdir} from "node:fs/promises";
import {expect,test} from "@playwright/test";
import {homeworkGradeRow} from "../../packages/contracts/src/academics/gradebook";
import {timetablePreviewSchema,timetableSavedSchema,timetableWeekSchema} from "../../packages/contracts/src/school/timetable";
import {setUpCalendar} from "../fixtures/calendar";
import {schoolClock as clock} from "../fixtures/clock";
import {schoolFixtures} from "../fixtures/school";
import {fixtureApi} from "../support/api";
import {localOrigin,performanceProduction} from "../support/target";

const shift=(day:string,offset:number)=>new Date(Date.parse(day+"T12:00:00Z")+offset*86400000).toISOString().slice(0,10);

// Owner retired the standalone grading page and seven-day timetable rail.
// This is new acceptance of canonical Homework grading and compact actual
// occurrence week, not a pass of those historical controls.
test("U34 signed tablet Homework grading retains exact pupil and unsaved score across rotation; compact week retains exact scheduled dates",async({browser,browserName})=>{
 test.setTimeout(150000);const school=schoolFixtures();
 try{
  await school.seed();
  const admin=await school.bearer("admin","admin"),token=await school.bearer("teacher","teacher");
  const {offering,ids,year,room,apple,command}=await setUpCalendar(school,admin);
  const auth={token,persona:"teacher" as const};
  const title="QA tablet assignment "+randomUUID().slice(0,8);
  const work=(await fixtureApi(school,"/academics/homework",{...auth,method:"POST",key:randomUUID(),status:201,body:{offeringId:offering.offeringId,title,instructions:"Synthetic",lessonId:null,issuedOn:clock.day,dueOn:clock.homeworkDue}})).payload.data;
  const path=`/academics/homework/${work.id}/grades?limit=35`;
  const signedGrades=async()=>homeworkGradeRow.array().parse((await fixtureApi(school,path,auth)).payload.data);
  const before=await signedGrades(),pupil=before.find(row=>row.studentId===ids.ahmed)!,sibling=before.find(row=>row.studentId===ids.omar)!;
  expect(before.map(row=>row.studentId).sort()).toEqual([ids.ahmed,ids.omar].sort());
  expect(pupil).toMatchObject({score:null,canEdit:true});expect(sibling).toMatchObject({score:null,canEdit:true});

  // Two real occurrences in a different future civil week. The signed API
  // is the truth for dates, schedule IDs, class and lesson labels.
  const next=shift(clock.weekOf,7),third=shift(next,2);
  const subject=(await fixtureApi(school,"/school/subjects",{token:admin,persona:"admin"})).payload.data.find((item:{code:string})=>item.code==="FIQH");
  expect(subject).toBeTruthy();
  const slots=[{from:next,weekday:1,start:540,end:600},{from:third,weekday:3,start:660,end:720}].map(s=>({
    ...s,untilExclusive:shift(s.from,1),assignmentId:offering.id,subjectId:subject.id,roomId:room.id,
  }));
  const preview=timetablePreviewSchema.parse(await command("/school/timetable/preview","u34-tablet-preview",{yearId:year.id,slots}));
  expect(preview.canSave).toBe(true);
  const saved=timetableSavedSchema.parse(await command("/school/timetable","u34-tablet-slots",{yearId:year.id,yearRevision:preview.yearRevision,slots:preview.entries.map(entry=>entry.slot)}));
  const readWeek=async()=>timetableWeekSchema.parse((await fixtureApi(school,`/school/timetable?weekOf=${next}`,auth)).payload.data);
  const signedWeek=await readWeek();
  expect(signedWeek.weekOf).toBe(next);
  expect(signedWeek.slots.map(slot=>slot.id).sort()).toEqual([...saved.ids].sort());
  expect(signedWeek.slots.map(slot=>slot.date)).toEqual([next,third]);
  expect(signedWeek.slots.every(slot=>slot.classId===apple.id&&slot.teaching)).toBe(true);

  await mkdir("qa-artifacts/ui-after",{recursive:true});
  for(const locale of ["de","ar"] as const){
   const context=await browser.newContext({baseURL:localOrigin,viewport:{width:768,height:1024},hasTouch:true,locale:locale==="de"?"de-DE":"ar-EG",serviceWorkers:"block"});
   const prefix=performanceProduction?"__Host-madrasty-":"madrasty-";
   const cookies=[
    {name:prefix+"session",value:token,url:localOrigin,httpOnly:true,secure:performanceProduction,sameSite:"Lax" as const},
    {name:"madrasty-ui-locale",value:locale,url:localOrigin},
   ];
   const capture=async(page:import("@playwright/test").Page,stage:string)=>page.screenshot({path:`qa-artifacts/ui-after/u34-${browserName}-${locale}-tablet-${stage}.png`,animations:"disabled"});
   try{
    await context.addCookies(cookies);
    const page=await context.newPage();const writes:string[]=[];
    await context.route(url=>url.origin===localOrigin&&url.pathname.startsWith("/api/v1/academics/"),async route=>{
     if(!["GET","HEAD","OPTIONS"].includes(route.request().method())){writes.push(route.request().method());return route.abort("failed");}return route.continue();
    });
    // Exact real Homework detail, then its actual owner-provided roster link.
    await page.goto(`/${locale}/school/more/homework?work=${work.id}`);
    const detail=page.locator("[data-homework-detail]");
    await expect(detail.getByRole("heading",{name:title,exact:true})).toBeVisible({timeout:30000});
    const open=detail.locator(`a[href="/${locale}/school/more/homework?mode=roster&work=${work.id}"]`);
    await expect(open).toBeVisible();await open.click();
    await expect(page).toHaveURL(url=>url.pathname===`/${locale}/school/more/homework`&&url.searchParams.get("mode")==="roster"&&url.searchParams.get("work")===work.id);
    await expect(page.locator(".school-shell")).toHaveAttribute("data-persona","teacher");
    const region=page.locator(".teacher-gradebook");
    const row=region.locator(".teacher-gradebook-entry").filter({has:page.getByText(pupil.officialNumber??pupil.studentNumber,{exact:true})});
    const siblingRow=region.locator(".teacher-gradebook-entry").filter({has:page.getByText(sibling.officialNumber??sibling.studentNumber,{exact:true})});
    await expect(row).toHaveCount(1);await expect(siblingRow).toHaveCount(1);
    const input=row.getByRole("textbox"),otherInput=siblingRow.getByRole("textbox");
    await expect(input).toBeEnabled();await expect(otherInput).toHaveValue("");await input.fill("7");
    const caller=page.url();
    const assertDraft=async()=>{
      await expect(input).toHaveValue("7");await expect(otherInput).toHaveValue("");
      await expect(row.getByText(pupil.studentName,{exact:true})).toBeVisible();
      await expect(siblingRow.getByText(sibling.studentName,{exact:true})).toBeVisible();
      expect(page.url()).toBe(caller);
      expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);
    };
    await assertDraft();await capture(page,"grading-portrait");
    await page.setViewportSize({width:1024,height:768});await assertDraft();await capture(page,"grading-landscape");
    await page.setViewportSize({width:768,height:1024});await assertDraft();expect(writes).toEqual([]);expect(await signedGrades()).toEqual(before);
   }finally{await context.close();}
   const weekContext=await browser.newContext({baseURL:localOrigin,viewport:{width:768,height:1024},hasTouch:true,serviceWorkers:"block",locale:locale==="de"?"de-DE":"ar-EG"});
   try{
    await weekContext.addCookies(cookies);const page=await weekContext.newPage();const writes:string[]=[];
    await weekContext.route(url=>url.origin===localOrigin&&["/api/v1/school/","/api/v1/academics/","/api/v1/attendance/"].some(prefix=>url.pathname.startsWith(prefix)),async route=>{
      if(!["GET","HEAD","OPTIONS"].includes(route.request().method())){writes.push(route.request().method());return route.abort("failed");}return route.continue();
    });
    await page.goto(`/${locale}/school/more/timetable?weekOf=${clock.weekOf}`);
    const range=page.locator("[data-teacher-week-range]");
    await expect(range).toBeEnabled({timeout:30000});await range.click();
    const picker=page.getByRole("dialog").locator('input[type="date"]');
    await expect(picker).toBeVisible();await picker.fill(next);
    await expect(page).toHaveURL(url=>url.searchParams.get("weekOf")===next);
    const week=page.locator("[data-teacher-week-rows]");
    await expect(week.locator("[data-week-date]")).toHaveCount(2,{timeout:30000});
    const rangeLabel=await range.innerText(),caller=page.url();
    const assertCompactWeek=async()=>{
      await expect(week.locator(".native-week-strip")).toHaveCount(0);
      await expect(page.locator("[data-teacher-week-range]")).toHaveCount(1);
      expect(await range.innerText()).toBe(rangeLabel);expect(page.url()).toBe(caller);
      expect(await week.locator("[data-week-date]").evaluateAll(nodes=>nodes.map(node=>node.getAttribute("data-week-date")))).toEqual([next,third]);
      for(const slot of signedWeek.slots){
        const occurrence=week.locator(`[data-occurrence-id="${slot.id}"]`);
        await expect(occurrence).toBeVisible();
        await expect(occurrence).toHaveAttribute("href",`/${locale}/school/more/unterricht?slot=${slot.id}&date=${slot.date}&from=timetable`);
      }
      expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);
    };
    await assertCompactWeek();await capture(page,"compact-week-portrait");
    await page.setViewportSize({width:1024,height:768});await assertCompactWeek();await capture(page,"compact-week-landscape");
    await page.setViewportSize({width:768,height:1024});await assertCompactWeek();expect(writes).toEqual([]);expect(await readWeek()).toEqual(signedWeek);
   }finally{await weekContext.close();}
  }
 }finally{await school.close();}
});

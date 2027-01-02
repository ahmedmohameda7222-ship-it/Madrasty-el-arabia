import {randomUUID} from "node:crypto";
import {expect,test} from "@playwright/test";
import {attendanceClasses,attendanceSheetSchema} from "../../packages/contracts/src/attendance/sheets";
import {timetablePreviewSchema,timetableSavedSchema,timetableWeekSchema} from "../../packages/contracts/src/school/timetable";
import {setUpCalendar} from "../fixtures/calendar";
import {schoolClock as clock} from "../fixtures/clock";
import {schoolFixtures} from "../fixtures/school";
import {fixtureApi} from "../support/api";
import {localOrigin,performanceProduction} from "../support/target";

const nextDay=(day:string)=>new Date(Date.parse(day+"T12:00:00Z")+86400000).toISOString().slice(0,10);
test("W24 authenticated actual Unterricht occurrence vs calendar event, separate class-day authority, scoped denial and compact week",async({browser})=>{
 test.setTimeout(150_000);
 const school=schoolFixtures();
 try{
  await school.seed();
  const admin=await school.bearer("admin","admin"),teacher=await school.bearer("teacher","teacher"),guardian=await school.bearer("guardian-ar","guardian"),other=await school.bearer("guardian-other","guardian");
  const {apple,berry,year,offering,room,ids,command}=await setUpCalendar(school,admin);
  const subjects=(await fixtureApi(school,"/school/subjects",{token:admin})).payload.data as {id:string;code:string}[];
  const staff=(await fixtureApi(school,"/school/staff",{token:admin})).payload.data as {id:string;accountId:string}[];
  const subject=subjects.find(s=>s.code==="FIQH")!;
  const instructor=staff.find(s=>s.accountId===ids.teacher)!;
  const secondary=await command(`/school/classes/${berry.id}/assignments`,"w24-subject-only",{staffId:instructor.id,kind:"subject",subjectId:subject.id,from:clock.startsOn,untilExclusive:clock.endsExclusive,capabilities:["academics.plan","academics.log"]});
  const day=clock.day,weekday=new Date(day+"T12:00:00Z").getUTCDay()||7;
  const slots=[{assignmentId:offering.id,start:540,end:600},{assignmentId:secondary.id,start:660,end:720}].map(s=>({...s,subjectId:subject.id,roomId:room.id,weekday,from:day,untilExclusive:nextDay(day)}));
  const preview=timetablePreviewSchema.parse(await command("/school/timetable/preview","w24-preview",{yearId:year.id,slots}));
  expect(preview.canSave).toBe(true);
  const saved=timetableSavedSchema.parse(await command("/school/timetable","w24-save",{yearId:year.id,yearRevision:preview.yearRevision,slots:preview.entries.map(e=>e.slot)}));expect(saved.ids).toHaveLength(2);
  const lessonWeek=timetableWeekSchema.parse((await fixtureApi(school,`/school/timetable?weekOf=${day}`,{token:teacher,persona:"teacher"})).payload.data);
  expect(lessonWeek.slots.filter(s=>saved.ids.includes(s.id)).map(s=>s.classId).sort()).toEqual([apple.id,berry.id].sort());
  const attendance=attendanceClasses.parse((await fixtureApi(school,`/attendance/classes?date=${day}`,{token:teacher,persona:"teacher"})).payload.data);
  expect(attendance.date).toBe(day);expect(attendance.classes.map(c=>c.id)).toContain(apple.id);expect(attendance.classes.map(c=>c.id)).not.toContain(berry.id);
  await fixtureApi(school,`/attendance/classes/${berry.id}/days/${day}`,{token:teacher,persona:"teacher",status:404});
  const title="Synthetische Klassenveranstaltung W24";
  const event=await command("/events","w24-event",{audience:{kind:"class",classId:apple.id},sourceLocale:"de",copy:{de:{title,body:"Synthetic separate event"}},timing:{start:{date:day,time:"13:00"},end:{date:day,time:"14:00"},allDay:false}});
  const published=(await fixtureApi(school,`/events/${event.id}`,{token:admin,persona:"admin",method:"PATCH",key:randomUUID(),body:{action:"publish",revision:event.revision}})).payload.data;
  const eventRead=(await fixtureApi(school,`/events/${event.id}`,{token:guardian,persona:"guardian"})).payload.data;
  expect(eventRead).toMatchObject({id:published.id,revision:published.revision,state:"published"});
  expect(timetableWeekSchema.parse((await fixtureApi(school,`/school/timetable?weekOf=${day}`,{token:teacher,persona:"teacher"})).payload.data)).toEqual(lessonWeek);
  await fixtureApi(school,`/events/${event.id}`,{token:other,persona:"guardian",status:404});
  const contextFor=async(token:string,width:number)=>{
    const context=await browser.newContext({baseURL:localOrigin,viewport:{width,height:800},serviceWorkers:"block"});
    await context.addCookies([{name:performanceProduction?"__Host-madrasty-session":"madrasty-session",value:token,url:localOrigin,secure:performanceProduction,httpOnly:true,sameSite:"Lax"},{name:"madrasty-ui-locale",value:"de",url:localOrigin}]);
    return context;
  };
  const staffContext=await contextFor(teacher,1366);
  try{
   const page=await staffContext.newPage();let writes=0,held=0,wasDenied=false,release!:()=>void,legacyReads=0;
   const gate=new Promise<void>(resolve=>{release=resolve;});
   await staffContext.route(url=>url.origin===localOrigin&&url.pathname.startsWith("/api/v1/"),async route=>{
    const request=route.request(),url=new URL(request.url());
    if(!["GET","HEAD","OPTIONS"].includes(request.method())){writes++;return route.abort("failed");}
    if(url.pathname==="/api/v1/attendance/classes")legacyReads++;
    if(url.pathname==="/api/v1/school/timetable"&&url.searchParams.get("weekOf")===day){
      const actual=await route.fetch({maxRedirects:0,maxRetries:0});expect(actual.status()).toBe(200);
      expect(timetableWeekSchema.parse((await actual.json()).data)).toEqual(lessonWeek);
      if(++held===1){await gate;wasDenied=true;return route.fulfill({status:503,contentType:"application/json",body:JSON.stringify({error:{code:"unavailable",messageKey:"error.unavailable"}})});}
      return route.fulfill({response:actual});
    }
    return route.continue();
   });
   try{
    await page.goto(`/de/school/more/timetable?weekOf=${day}`);
    await expect.poll(()=>held).toBe(1);
    await expect(page.locator('[data-teacher-week-rows] a')).toHaveCount(0);
    release();await expect.poll(()=>wasDenied).toBe(true);
    await expect(page.getByRole("button",{name:"Erneut versuchen",exact:true})).toBeVisible();
    await page.getByRole("button",{name:"Erneut versuchen",exact:true}).click();
    const week=page.getByRole("region",{name:"Wochenplan",exact:true});
    const date=week.locator(`[data-week-date="${day}"]`),lessonRows=date.locator('[data-calendar-event-kind="lesson"]');
    await expect(lessonRows).toHaveCount(2,{timeout:25_000});
    const first=lessonRows.filter({hasText:apple.nameDe}),second=lessonRows.filter({hasText:berry.nameDe});
    await expect(first).toContainText("09:00");await expect(second).toContainText("11:00");
    const groups=week.locator('[data-full-week="true"]');
    await expect(groups.locator("[data-week-date]")).toHaveCount(1);
    await expect(week.getByRole("group",{name:"Wochentage"})).toHaveCount(0);
    expect(await groups.evaluate(el=>getComputedStyle(el).gridTemplateColumns.split(" ").length)).toBe(1);
    const primarySlot=lessonWeek.slots.find(s=>s.classId===apple.id)!;
    const subjectSlot=lessonWeek.slots.find(s=>s.classId===berry.id)!;
    const lessonHref=(id:string)=>`/de/school/more/unterricht?slot=${id}&date=${day}&from=timetable`;
    await expect(first).toHaveAttribute("href",lessonHref(primarySlot.id));
    await expect(second).toHaveAttribute("href",lessonHref(subjectSlot.id));
    expect(legacyReads).toBe(0); // weekly projection is not a class-day attendance lookup
    for(const slot of [primarySlot,subjectSlot]){
      const detail=page.waitForResponse(r=>new URL(r.url()).pathname===`/api/v1/academics/unterricht/${slot.id}`&&new URL(r.url()).searchParams.get("date")===day&&r.ok());
      await week.locator(`[data-occurrence-id="${slot.id}"]`).click();
      const body=await (await detail).json();expect(body.data.occurrence).toMatchObject({slotId:slot.id,date:day,classId:slot.classId});
      await expect(page).toHaveURL(url=>url.pathname==="/de/school/more/unterricht"&&url.searchParams.get("slot")===slot.id&&url.searchParams.get("date")===day);
      await page.goBack();await expect(page).toHaveURL(url=>url.pathname==="/de/school/more/timetable"&&url.searchParams.get("weekOf")===day);
      await expect(week.locator(`[data-occurrence-id="${slot.id}"]`)).toBeVisible();
    }
    // Legacy class-day attendance remains independently authorized and navigable;
    // an ordinary subject teacher never acquires the class-day permission.
    const classes=page.waitForResponse(r=>new URL(r.url()).pathname===`/api/v1/attendance/classes/${apple.id}/days/${day}`&&r.ok());
    await page.goto(`/de/school/attendance?class=${apple.id}&date=${day}`);
    const sheet=attendanceSheetSchema.parse((await (await classes).json()).data);
    expect(sheet).toMatchObject({classroom:{id:apple.id},schoolDate:day,state:"unstarted"});
    await expect(page.getByRole("heading",{name:"Anwesenheit",exact:true})).toBeVisible();
    await expect(page.getByLabel("Anwesenheitstag",{exact:false})).toHaveValue(day);
    await expect(page.locator("#daily-attendance-class")).toHaveValue(apple.id);
    await expect(page.locator("#daily-attendance-sheet-heading")).toHaveText(apple.nameDe);
    await expect(page.getByText("Die Liste wurde noch nicht geöffnet.",{exact:true})).toBeVisible();
    expect(writes).toBe(0);
   }finally{release();}
  }finally{await staffContext.close();}
  const familyContext=await contextFor(guardian,390);
  try{
   const page=await familyContext.newPage();
   await page.goto(`/de/school/calendar?month=${day.slice(0,7)}&day=${day}&classId=${apple.id}`);
   const row=page.locator(`[id="event-agenda-${event.id}"]`);
   await expect(row).toContainText(title,{timeout:25_000});await expect(row).toContainText(apple.nameDe);await expect(row).toContainText("13:00");
   expect(await row.getAttribute("href")).toContain(`item=${event.id}`);expect(await row.getAttribute("href")).not.toContain("attendance");
   await row.click();await expect(page).toHaveURL(url=>url.searchParams.get("item")===event.id);
   await expect(page.getByText("Synthetic separate event",{exact:true})).toBeVisible();
   await expect(page.getByRole("link",{name:"Klassenanwesenheit öffnen",exact:true})).toHaveCount(0);
  }finally{await familyContext.close();}
 }finally{await school.close();}
});

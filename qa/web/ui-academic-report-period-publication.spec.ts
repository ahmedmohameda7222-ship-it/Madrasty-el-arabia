import {randomUUID} from "node:crypto";
import {expect,test} from "@playwright/test";
import {academicReport,reportPupil} from "../../packages/contracts/src/academics/reports";
import {examRosterRow} from "../../packages/contracts/src/academics/exams";
import {setUpCalendar} from "../fixtures/calendar";
import {schoolClock as clock} from "../fixtures/clock";
import {schoolFixtures} from "../fixtures/school";
import {fixtureApi} from "../support/api";
import {localOrigin,performanceProduction} from "../support/target";

test("W26 actual teacher authoritative current period, published zero vs missing exam mark, scoped family report and confirmed blank vs 503",async({browser})=>{
 test.setTimeout(150_000);
 const school=schoolFixtures();
 try{
  await school.seed();
  const admin=await school.bearer("admin","admin"),teacher=await school.bearer("teacher","teacher"),guardian=await school.bearer("guardian-ar","guardian"),stranger=await school.bearer("guardian-other","guardian");
  const {offering,year,ids}=await setUpCalendar(school,admin);
  const write=async(path:string,body:unknown,method:"POST"|"PUT"="POST")=>(await fixtureApi(school,path,{token:teacher,persona:"teacher",method,key:randomUUID(),body,status:[200,201]})).payload.data;
  const title="Synthetische Prüfung W26 (Null ist eine Note)";
  const exam=await write("/academics/exams",{offeringId:offering.offeringId,date:clock.day,time:"11:00",kind:"oral",title,maxScore:25});
  const examPath=`/academics/exams/${exam.id}`;
  const announcement=await write(examPath+"/announce",{revision:exam.revision,date:clock.day,time:"11:00"});
  const roster=examRosterRow.array().parse((await fixtureApi(school,examPath+"/marks",{token:teacher,persona:"teacher"})).payload.data);
  const zero=roster.find(r=>r.studentId===ids.ahmed)!,missing=roster.find(r=>r.studentId===ids.omar)!;
  expect(zero).toBeTruthy();expect(missing.score).toBeNull();
  const marked=await write(examPath+`/marks/${ids.ahmed}`,{revision:zero.revision,score:0,feedback:"Synthetic zero"},"PUT");
  const reportPath=(id:string)=>`/academics/reports/students/${id}`;
  const period=new URLSearchParams({from:year.startsOn,to:clock.day});
  const report=async(id:string,token:string,persona:"teacher"|"guardian",query=period.toString())=>academicReport.parse((await fixtureApi(school,reportPath(id)+"?"+query,{token,persona})).payload.data);
  const examSources=(data:Awaited<ReturnType<typeof report>>)=>data.sources.filter(s=>s.kind==="exam"&&s.resourceId===exam.id);
  const beforeTeacher=await report(ids.ahmed,teacher,"teacher"),beforeFamily=await report(ids.ahmed,guardian,"guardian","yearId="+year.id);
  expect(examSources(beforeTeacher)).toHaveLength(0);expect(examSources(beforeFamily)).toHaveLength(0);
  expect(beforeTeacher.sources).toHaveLength(0);
  await fixtureApi(school,reportPath(ids.ahmed)+"?"+period,{token:stranger,persona:"guardian",status:404});
  await fixtureApi(school,reportPath(ids.other)+"?"+period,{token:teacher,persona:"teacher",status:404});
  const pupils=reportPupil.array().parse((await fixtureApi(school,`/academics/reports/students?${period}&limit=30`,{token:teacher,persona:"teacher"})).payload.data);
  const pupil=pupils.find(p=>p.id===ids.ahmed)!,otherPupil=pupils.find(p=>p.id===ids.omar)!;
  expect(pupil).toBeTruthy();expect(otherPupil).toBeTruthy();
  const contextFor=async(token:string,width:number)=>{
   const context=await browser.newContext({baseURL:localOrigin,viewport:{width,height:800},serviceWorkers:"block"});
   await context.addCookies([{name:performanceProduction?"__Host-madrasty-session":"madrasty-session",value:token,url:localOrigin,secure:performanceProduction,httpOnly:true,sameSite:"Lax"},{name:"madrasty-ui-locale",value:"de",url:localOrigin}]);
   return context;
  };
  const teacherContext=await contextFor(teacher,1366),familyContext=await contextFor(guardian,390);
  try{
   const page=await teacherContext.newPage(),familyPage=await familyContext.newPage();
   let failReport=false,failures=0,writes=0;
   await teacherContext.route(url=>url.origin===localOrigin&&url.pathname.startsWith("/api/v1/"),async route=>{
    const request=route.request(),url=new URL(request.url());
    if(!["GET","HEAD","OPTIONS"].includes(request.method())){writes++;return route.abort("failed");}
    if(failReport&&url.pathname===`/api/v1${reportPath(ids.ahmed)}`){
      failures++;return route.fulfill({status:503,contentType:"application/json",body:JSON.stringify({error:{code:"unavailable",messageKey:"error.unavailable"}})});
    }
    return route.continue();
   });
   await page.goto("/de/school/more/reports");
   await expect(page.getByRole("heading",{name:"Lernbericht"})).toBeVisible({timeout:25_000});
   const from=page.getByLabel("Ab Datum",{exact:true}),to=page.getByLabel("Bis Datum",{exact:true});
   await expect(from).toHaveValue(year.startsOn,{timeout:25_000});await expect(to).toHaveValue(clock.day);
   const noPeriod="Im gewählten Zeitraum liegen keine veröffentlichten oder bestätigten Einträge vor.";
   const noYear="Für dieses Schuljahr liegen keine veröffentlichten oder bestätigten Einträge vor.";
   const pupilButton=(name:string,number:string)=>page.getByRole("button").filter({hasText:name}).filter({hasText:number});
   const first=pupilButton(pupil.displayName,pupil.studentNumber);
   await expect(first).toHaveAttribute("aria-pressed","false");
   await expect(first).not.toHaveAttribute("aria-disabled","true");
   await first.click();
   await expect(page.getByText(noPeriod,{exact:true})).toBeVisible();await expect(page.getByText(title,{exact:true})).toHaveCount(0);
   await familyPage.goto(`/de/school/more/reports?child=${ids.ahmed}`);
   const familyPanel=familyPage.locator(".reference-report-panel");
   await expect(familyPage.locator(".report-year-select")).toHaveValue(year.id,{timeout:25_000});
   await expect(familyPanel.getByText(noYear,{exact:true})).toBeVisible();
   await expect(familyPanel.getByText(title,{exact:true})).toHaveCount(0);
   // Fail an actual current report read after a successful confirmed empty response.
   failReport=true;await page.getByRole("button",{name:"Bericht aktualisieren",exact:true}).click();
   await expect.poll(()=>failures).toBeGreaterThan(0);
   await expect(page.getByRole("button",{name:"Erneut versuchen",exact:true})).toBeVisible();
   await expect(page.getByText(noPeriod,{exact:true})).toHaveCount(0);
   failReport=false;await page.getByRole("button",{name:"Erneut versuchen",exact:true}).click();await expect(page.getByText(noPeriod,{exact:true})).toBeVisible();
   // Real publication of the zero, without fabricating a mark for the second pupil.
   await write(examPath+"/results/publish",{revision:announcement.revision,reviewedRows:[{studentId:ids.ahmed,revision:marked.revision}]});
   const teacherAfter=await report(ids.ahmed,teacher,"teacher"),familyAfter=await report(ids.ahmed,guardian,"guardian","yearId="+year.id),missingAfter=await report(ids.omar,teacher,"teacher");
   for(const data of [teacherAfter,familyAfter]){
    expect(examSources(data)).toHaveLength(1);expect(examSources(data)[0]).toMatchObject({numerator:0,maximum:25,included:true,visibility:"published",inclusionReason:"published_result"});
    expect(data.groups.some(g=>g.exams.count===1&&g.exams.earned===0&&g.exams.possible===25)).toBe(true);
   }
   expect(examSources(missingAfter)).toHaveLength(0);
   expect(missingAfter.groups.every(g=>g.exams.count===0)).toBe(true);
   await page.getByRole("button",{name:"Bericht aktualisieren",exact:true}).click();
   await expect(page.getByText("0 / 25 · Erfasste Wertungen 1",{exact:true})).toBeVisible();
   await expect(page.getByText(title,{exact:true})).toBeVisible();await expect(page.getByText(noPeriod,{exact:true})).toHaveCount(0);
   await familyPage.getByRole("button",{name:"Bericht aktualisieren",exact:true}).click();
   await expect(familyPanel.getByText(/Prüfungen: 0 \/ 25 · Erfasste Wertungen 1/)).toBeVisible();
   const second=pupilButton(otherPupil.displayName,otherPupil.studentNumber);
   await expect(second).not.toHaveAttribute("aria-disabled","true");await second.click();
   await expect(page.getByText(noPeriod,{exact:true})).toBeVisible();await expect(page.getByText("0 / 25 · Erfasste Wertungen 1",{exact:true})).toHaveCount(0);
   await expect(page.getByText(title,{exact:true})).toHaveCount(0);
   // Changing the manual range cannot be overridden by the authoritative default.
   await to.fill(clock.holiday);await from.fill(clock.holiday);
   await page.getByRole("button",{name:"Zeitraum anzeigen",exact:true}).click();
   await expect(first).not.toHaveAttribute("aria-disabled","true");await first.click();
   await expect(page.getByText(noPeriod,{exact:true})).toBeVisible();
   await expect(from).toHaveValue(clock.holiday);await expect(to).toHaveValue(clock.holiday);
   await expect(page.getByText(title,{exact:true})).toHaveCount(0);expect(writes).toBe(0);
  }finally{await teacherContext.close();await familyContext.close();}
 }finally{await school.close();}
});

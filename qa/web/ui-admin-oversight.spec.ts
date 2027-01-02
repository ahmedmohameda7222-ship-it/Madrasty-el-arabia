import {expect,test} from "@playwright/test";
import {randomUUID} from "node:crypto";
import {localOrigin,performanceProduction} from "../support/target";
import {schoolFixtures} from "../fixtures/school";
import {setUpCalendar} from "../fixtures/calendar";
import {schoolClock as clock} from "../fixtures/clock";
import {fixtureApi} from "../support/api";

async function signInAdmin(context:import("@playwright/test").BrowserContext,token:string){
 await context.addCookies([
  {name:performanceProduction?"__Host-madrasty-session":"madrasty-session",value:token,url:localOrigin,httpOnly:true,secure:performanceProduction,sameSite:"Lax"},
  {name:performanceProduction?"__Host-madrasty-csrf":"madrasty-csrf",value:"a".repeat(64),url:localOrigin,secure:performanceProduction,sameSite:"Lax"},
 ]);
}
test("Admin sees class list first, then a read-only class dashboard and student profile",async({page,context})=>{
 const school=schoolFixtures();
 try{
  await school.seed();
  const admin=await school.bearer("admin","admin");
  const {apple,ids}=await setUpCalendar(school,admin);
  // The recorded failing browser reached the correct student URL but was still
  // loading. In dev only, isolate cold route compilation with a real authorized
  // API request; the actual browser must still fetch and render the profile.
  if(!performanceProduction){
   const started=performance.now();
   await fixtureApi(school,`/school/monitor/classes/${apple.id}/students/${ids.ahmed}`,{token:admin,persona:"admin"});
   console.log("Admin student route dev compile/read ms",Math.round(performance.now()-started));
  }
  await signInAdmin(context,admin);
  await page.goto("/de/school/more/oversight");
  // The actual dev-only cold redirect can finish during the 5s poll deadline.
  // Keep the existing 5s production bound and await the exact committed route.
  await page.waitForURL(url=>url.pathname==="/de/school/more/classes",{waitUntil:"load",timeout:performanceProduction?5000:20000});
  await expect(page).toHaveURL(url=>url.pathname==="/de/school/more/classes");
  await expect(page.getByRole("heading",{name:"Klassen und Einschreibungen",exact:true})).toBeVisible();
  await expect(page.getByRole("heading",{name:"Unterricht & Leistungen",exact:true})).toHaveCount(0);
  await page.getByRole("button",{name:new RegExp(apple.code)}).and(page.locator(".class-directory-row")).click();
  await page.getByRole("link",{name:"Unterricht & Leistungen",exact:true}).click();
  await expect(page.getByRole("heading",{name:"Unterricht & Leistungen",exact:true})).toBeVisible();
  await expect(page.getByText("Nur ansehen")).toBeVisible();
  await expect(page.getByRole("button",{name:"Prüfung hinzufügen"})).toHaveCount(0);
  const pupils=page.getByRole("tab",{name:"Schüler",exact:true});
  await pupils.click();
  await expect(pupils).toHaveAttribute("aria-selected","true");
  const pupilPanel=page.getByRole("tabpanel",{name:"Schüler",exact:true});
  await expect(pupilPanel).toBeVisible();
  const studentReads:string[]=[];
  const started=performance.now();
  const record=(url:string,event:string)=>{
   const path=new URL(url).pathname;
   if(/\/api\/v1\/school\/monitor\/classes\/[^/]+\/students\/[^/]+$/.test(path))
    studentReads.push(Math.round(performance.now()-started)+"ms "+event);
  };
  page.on("request",request=>record(request.url(),"request"));
  page.on("response",response=>record(response.url(),"response "+response.status()));
  page.on("requestfailed",request=>record(request.url(),"failed "+request.failure()?.errorText));
  const pupilButton=pupilPanel.getByRole("button",{name:"Schülerakte ansehen",exact:true})
    .and(pupilPanel.locator(`#monitor-pupil-roster-${ids.ahmed}`));
  await pupilButton.click();
  try{
   await expect(page.getByRole("heading",{name:"Schülerakte",exact:true})).toBeVisible();
  }finally{console.log("Admin student profile browser lifecycle",studentReads);}
  await expect(page.getByText("Noch kein veröffentlichtes Ergebnis").first()).toBeVisible();
  await page.getByRole("button",{name:"Zurück zur Klasse"}).click();
  await expect(page.getByRole("heading",{name:"Unterricht & Leistungen",exact:true})).toBeVisible();
  await page.getByRole("button",{name:"Zurück zu Klassen"}).click();
  await expect(page).toHaveURL(url=>url.pathname==="/de/school/more/classes"&&url.searchParams.get("class")===apple.id);
  await expect(page.getByRole("heading",{name:apple.nameDe,exact:true})).toBeVisible();
  await page.getByRole("button",{name:"Klassen",exact:true}).click();
  await expect(page.getByRole("heading",{name:"Klassen und Einschreibungen",exact:true})).toBeVisible();
 }finally{await school.close();}
});

test("Admin can open the monitoring dashboard directly from class administration",async({page,context})=>{
 const school=schoolFixtures();
 try{
  await school.seed();
  const admin=await school.bearer("admin","admin");
  const {year,apple}=await setUpCalendar(school,admin);
  await signInAdmin(context,admin);
  let releaseRoster!:()=>void;
  const rosterGate=new Promise<void>(resolve=>{releaseRoster=resolve;});
  const rosterRoute=`**/api/v1/school/classes/${apple.id}/roster?*`;
  await page.route(rosterRoute,async route=>{await rosterGate;await route.continue();});
  await page.goto(`/de/school/more/classes?year=${year.id}&class=${apple.id}`);
  const link=page.getByRole("link",{name:"Unterricht & Leistungen"});
  await expect(link).toHaveAttribute("href",new RegExp(`/de/school/more/oversight\\?year=${year.id}&class=${apple.id}`));
  try {
   await expect(link).toBeDisabled();
   await expect(link).toHaveAttribute("aria-busy","true");
   await link.dispatchEvent("click");
   await expect(page).toHaveURL(url=>url.pathname==="/de/school/more/classes"&&url.searchParams.get("class")===apple.id);
  } finally {releaseRoster();}
  await expect(link).toBeEnabled();
  await expect(link).not.toHaveAttribute("aria-busy","true");
  await link.click();
  // Dev webpack may compile a cold destination for longer than 5 seconds.
  await expect(page).toHaveURL(new RegExp(`/de/school/more/oversight\\?year=${year.id}&class=${apple.id}`),{timeout:performanceProduction?5000:20000});
  await expect(page.getByRole("heading",{name:"Unterricht & Leistungen",exact:true})).toBeVisible();
  await page.getByRole("button",{name:"Zurück zu Klassen"}).click();
  await expect(page).toHaveURL(url=>url.pathname==="/de/school/more/classes"&&url.searchParams.get("class")===apple.id);
  await expect(page.getByRole("heading",{name:apple.nameDe,exact:true})).toBeVisible();
  await page.getByRole("button",{name:"Klassen",exact:true}).click();
  await expect(page.getByRole("heading",{name:"Klassen und Einschreibungen",exact:true})).toBeVisible();
 }finally{await school.close();}
});

test("Admin sees only announced exams for selected class; another class and teacher drafts stay hidden",async({page,context})=>{
 const school=schoolFixtures();
 try {
  await school.seed();
  const admin=await school.bearer("admin","admin");
  const teacher=await school.bearer("teacher","teacher");
  const other=await school.bearer("teacher-other","teacher");
  const {apple,berry,offering,command,ids}=await setUpCalendar(school,admin);
  const staff=(await fixtureApi(school,"/school/staff",{token:admin})).payload.data as {id:string;accountId:string}[];
  const profile=staff.find(s=>s.accountId===ids["teacher-other"]);
  const subjects=(await fixtureApi(school,"/school/subjects",{token:admin})).payload.data as {id:string;code:string}[];
  const fiqh=subjects.find(x=>x.code==="FIQH");
  if(!profile||!fiqh)throw Error("Missing synthetic staff and subjects");
  const berryOffering=await command(`/school/classes/${berry.id}/assignments`,"berry-scope-exam",{
    staffId:profile.id,kind:"subject",subjectId:fiqh.id,
    from:clock.startsOn,untilExclusive:clock.endsExclusive,
    capabilities:["academics.plan","academics.log","academics.grade","academics.publish"],
  });
  const createExam=async(token:string,offeringId:string,title:string,announce:boolean)=>{
    const exam=(await fixtureApi(school,"/academics/exams",{method:"POST",token,persona:"teacher",key:randomUUID(),
      body:{offeringId,date:clock.day,time:"10:00",kind:"oral",title,maxScore:20},status:201})).payload.data;
    if(announce)await fixtureApi(school,`/academics/exams/${exam.id}/announce`,{
      method:"POST",token,persona:"teacher",key:randomUUID(),
      body:{revision:exam.revision,date:clock.day,time:"10:00"},status:200});
  };
  await createExam(teacher,offering.offeringId,"APPLE CLASS PUBLIC EXAM",true);
  await createExam(other,berryOffering.offeringId,"BERRY CLASS PUBLIC EXAM",true);
  await createExam(other,berryOffering.offeringId,"PRIVATE BERRY DRAFT EXAM",false);
  await signInAdmin(context,admin);
  await page.goto("/de/school/more/oversight");
  // The actual dev-only cold redirect can finish during the 5s poll deadline.
  // Keep the existing 5s production bound and await the exact committed route.
  await page.waitForURL(url=>url.pathname==="/de/school/more/classes",{waitUntil:"load",timeout:performanceProduction?5000:20000});
  await expect(page).toHaveURL(url=>url.pathname==="/de/school/more/classes");
  await page.getByRole("button",{name:new RegExp(berry.code)}).and(page.locator(".class-directory-row")).click();
  await page.getByRole("link",{name:"Unterricht & Leistungen",exact:true}).click();
  const exams=page.getByRole("tab",{name:"Prüfungen und Noten",exact:true});
  await exams.click();
  await expect(exams).toHaveAttribute("aria-selected","true");
  const examPanel=page.getByRole("tabpanel",{name:"Prüfungen und Noten",exact:true});
  await expect(examPanel.getByText("BERRY CLASS PUBLIC EXAM")).toBeVisible();
  await expect(examPanel.getByText("APPLE CLASS PUBLIC EXAM")).toHaveCount(0);
  await expect(examPanel.getByText("PRIVATE BERRY DRAFT EXAM")).toHaveCount(0);
  await expect(page.getByRole("button",{name:"Prüfung hinzufügen"})).toHaveCount(0);
 }finally{await school.close();}
});


test("Administrator attendance shortcut keeps its day through class selection, reload and return",async({page,context})=>{
 test.setTimeout(120_000);
 const school=schoolFixtures();
 try{
  await school.seed();
  const admin=await school.bearer("admin","admin"),teacher=await school.bearer("teacher","teacher");
  const {apple}=await setUpCalendar(school,admin);
  const day=clock.nextMonth+"-11",otherDay=clock.nextMonth+"-12";
  for(const date of [day,otherDay]){
   const path=`/attendance/classes/${apple.id}/days/${date}`;
   const command=(name:string)=>({method:"POST" as const,token:teacher,persona:"teacher" as const,key:school.run+".monitor."+date+"."+name});
   const sheet=(await fixtureApi(school,path+"/open",{...command("open"),body:{},status:[200,201]})).payload.data;
   if(sheet.state!=="approved"){
    await fixtureApi(school,`/attendance/sheets/${sheet.id}/mark-present`,{...command("mark"),body:{rows:sheet.rows.map((row:{id:string;revision:number})=>({rowId:row.id,revision:row.revision}))}});
    const fresh=(await fixtureApi(school,path,{token:teacher})).payload.data;
    await fixtureApi(school,`/attendance/sheets/${sheet.id}/approve`,{...command("approve"),body:{approvalRevision:fresh.approvalRevision,expectedRows:fresh.rows.map((row:{id:string;revision:number})=>({rowId:row.id,revision:row.revision}))}});
   }
  }
  await signInAdmin(context,admin);
  const legacyPath="/de/school/more/attendance?date="+day;
  const reviewPath="/de/school/more/attendance-review?date="+day;
  // The actual WebKit dev trace reloaded the intermediate /oversight page
  // during Fast Refresh while the canonical review route was compiling.
  // Precompile the authenticated route chain before a live document exists;
  // retain the actual legacy journey and unchanged production cold bound.
  if(!performanceProduction){
   for(const path of [reviewPath,"/de/school/more/oversight?date="+day,legacyPath]){
    const warmed=await context.request.get(localOrigin+path,{maxRedirects:0});
    // Next sends a streamed 200 or redirect, depending on rendering phase.
    expect([200,307,308],path).toContain(warmed.status());
    await warmed.body();await warmed.dispose();
   }
  }
  await page.goto(legacyPath);
  await page.waitForURL(url=>url.pathname==="/de/school/more/attendance-review"&&url.searchParams.get("date")===day,{waitUntil:"load",timeout:5000});
  await expect(page).toHaveURL(reviewPath);
  await page.locator("[data-legacy-attendance-review] li").filter({hasText:apple.code}).getByRole("link",{name:"Anwesenheit ansehen"}).click();
  const dateLabel=(date:string)=>new Intl.DateTimeFormat("de-DE",{day:"2-digit",month:"short",year:"numeric",timeZone:"UTC"}).format(new Date(date+"T12:00:00Z"));
  const section=page.getByRole("tabpanel",{name:"Anwesenheit",exact:true});
  await expect(page.getByRole("tab",{name:"Anwesenheit",exact:true})).toHaveAttribute("aria-selected","true");
  await expect(section).toBeVisible();
  await expect(section.locator("article").filter({hasText:dateLabel(day)})).toHaveCount(2);
  await expect(section.locator("article").filter({hasText:dateLabel(otherDay)})).toHaveCount(0);
  expect(new URL(page.url()).searchParams.get("class")).toBe(apple.id);
  expect(new URL(page.url()).searchParams.get("date")).toBe(day);
  await page.reload();
  await expect(section.locator("article").filter({hasText:dateLabel(day)})).toHaveCount(2);
  await expect(section.locator("article").filter({hasText:dateLabel(otherDay)})).toHaveCount(0);
  await page.getByRole("button",{name:"Zurück zu Klassen"}).click();
  expect(new URL(page.url()).searchParams.get("date")).toBe(day);
  await page.locator("[data-legacy-attendance-review] li").filter({hasText:apple.code}).getByRole("link",{name:"Anwesenheit ansehen"}).click();
  await expect(section.locator("article").filter({hasText:dateLabel(day)})).toHaveCount(2);
  await section.getByRole("button",{name:"Alle Tage"}).click();
  await expect(page).toHaveURL(url=>!url.searchParams.has("date")&&url.searchParams.get("class")===apple.id&&url.searchParams.get("panel")==="attendance");
  await expect(section.getByRole("button",{name:"Alle Tage"})).toHaveCount(0);
  await expect(section.locator("article").filter({hasText:dateLabel(day)})).toHaveCount(2);
  await expect(section.locator("article").filter({hasText:dateLabel(otherDay)})).toHaveCount(2);
 }finally{await school.close();}
});


test("Approved attendance history is read-only for a supervisor, including a direct row URL",async({page,context})=>{
 test.setTimeout(120_000);
 const school=schoolFixtures();
 try{
  await school.seed();
  const admin=await school.bearer("admin","admin"),teacher=await school.bearer("teacher","teacher");
  const supervisor=await school.bearer("supervisor","admin");
  const {apple}=await setUpCalendar(school,admin);
  const day=clock.nextMonth+"-13",path=`/attendance/classes/${apple.id}/days/${day}`;
  const command=(name:string)=>({method:"POST" as const,token:teacher,persona:"teacher" as const,key:school.run+".history-supervision."+name});
  const sheet=(await fixtureApi(school,path+"/open",{...command("open"),body:{},status:[200,201]})).payload.data;
  if(sheet.state!=="approved"){
   await fixtureApi(school,`/attendance/sheets/${sheet.id}/mark-present`,{...command("mark"),body:{rows:sheet.rows.map((row:{id:string;revision:number})=>({rowId:row.id,revision:row.revision}))}});
   const fresh=(await fixtureApi(school,path,{token:teacher})).payload.data;
   await fixtureApi(school,`/attendance/sheets/${sheet.id}/approve`,{...command("approve"),body:{approvalRevision:fresh.approvalRevision,expectedRows:fresh.rows.map((row:{id:string;revision:number})=>({rowId:row.id,revision:row.revision}))}});
  }
  const history=(await fixtureApi(school,`/attendance/history?classId=${apple.id}&from=${day}&to=${day}`,{token:supervisor,persona:"admin"})).payload.data;
  expect(history).toHaveLength(2);
  const row=history[0];
  await fixtureApi(school,`/attendance/rows/${row.id}/history`,{token:supervisor,persona:"admin",status:403});
  await signInAdmin(context,supervisor);
  const url=`/de/school/more/attendance/history?class=${apple.id}&from=${day}&to=${day}`;
  const privateReads:string[]=[];
  page.on("request",request=>{if(/\/api\/v1\/attendance\/rows\//.test(new URL(request.url()).pathname))privateReads.push(new URL(request.url()).pathname);});
  for(const entry of [url,url+"&row="+row.id]){
   await page.goto(entry);
   await expect(page.getByRole("heading",{name:"Anwesenheitsverlauf"})).toBeVisible();
   for(const record of history)await expect(page.getByText(record.studentName,{exact:true})).toBeVisible({timeout:30_000});
   await expect(page.getByRole("button",{name:"Bestätigung und Korrekturen"})).toHaveCount(0);
   await expect(page.getByRole("button",{name:"Anwesenheitsstatus korrigieren"})).toHaveCount(0);
  }
  expect(privateReads).toEqual([]);
  // The actual assigned teacher still has the permitted detail workflow.
  await signInAdmin(context,teacher);
  await page.goto(url);
  const details=page.getByRole("button",{name:"Bestätigung und Korrekturen"});
  await expect(details).toHaveCount(2,{timeout:30_000});
  await details.first().click();
  await expect(page.getByText("Ursprüngliche Bestätigung",{exact:true})).toBeVisible({timeout:30_000});
 }finally{await school.close();}
});

test("Admin finds a pupil through linked guardian and opens exact oversight without discarding silently or writing",async({page,context})=>{
 test.setTimeout(120_000);
 const school=schoolFixtures();
 try{
  await school.seed();
  const admin=await school.bearer("admin","admin"),guardian=await school.bearer("guardian-ar","guardian");
  const {apple,ids}=await setUpCalendar(school,admin);
  const path=`/school/students/${ids.ahmed}`;
  const baseline=(await fixtureApi(school,path,{token:admin,persona:"admin"})).payload.data;
  const relation=baseline.guardianRelationships.find((rel:{state:string;guardianName:string})=>rel.state==="approved"&&rel.guardianName==="سلمى عبد الرحمن محمد");
  if(!relation)throw Error("Fixture must have a real approved linked guardian");
  const linkedName=relation.guardianName as string;
  const expected=(await fixtureApi(school,`/school/students?query=${encodeURIComponent(linkedName)}&limit=100`,{token:admin,persona:"admin"})).payload.data as {id:string;displayName:string}[];
  expect(expected.some(row=>row.id===ids.ahmed)).toBe(true);
  expect(expected.some(row=>row.id===ids.other)).toBe(false);
  expect(expected.every(row=>!row.displayName.includes(linkedName))).toBe(true);
  const monitorPath=`/school/monitor/classes/${apple.id}/students/${ids.ahmed}`;
  const monitor=(await fixtureApi(school,monitorPath,{token:admin,persona:"admin"})).payload.data;
  expect(monitor.student.studentId).toBe(ids.ahmed);
  await fixtureApi(school,monitorPath,{token:guardian,persona:"guardian",status:403});
  await signInAdmin(context,admin);
  const writes:string[]=[];
  page.on("request",request=>{if(request.method()!=="GET"&&request.method()!=="HEAD"&&new URL(request.url()).pathname.includes("/api/v1/school/"))writes.push(request.method());});
  await page.goto("/de/school/students");
  const search=page.getByRole("searchbox",{name:"Nach Name, Schülernummer oder Erziehungsberechtigten suchen"});
  await expect(search).toBeVisible();
  const searched=page.waitForResponse(response=>{const url=new URL(response.url());return url.pathname.endsWith("/school/students")&&url.searchParams.get("query")===linkedName&&response.ok();});
  await search.fill(linkedName);await searched;
  const list=page.locator(".family-directory-list .family-list");
  await expect(list.locator("li")).toHaveCount(expected.length);
  for(const row of expected)await expect(list.getByText(row.displayName,{exact:true})).toBeVisible();
  await list.getByText(baseline.displayName,{exact:true}).click();
  await expect(page).toHaveURL(url=>url.pathname==="/de/school/students"&&url.searchParams.get("student")===ids.ahmed);
  const link=page.getByRole("link",{name:"Schülerakte",exact:true});
  await expect(link).toHaveAttribute("href",`/de/school/more/oversight?class=${apple.id}&student=${ids.ahmed}`);
  const name=page.locator(".family-student-record input[name=name]");
  await expect(name).toHaveCount(0);
  await page.getByRole("button",{name:"Bearbeiten",exact:true}).click();
  await expect(name).toHaveValue(baseline.displayName);
  await name.fill("QA unsaved student name");
  await link.click();
  const dialog=page.getByRole("dialog",{name:"Änderungen verwerfen?"});
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button",{name:"Weiter bearbeiten"}).click();
  await expect(name).toHaveValue("QA unsaved student name");
  await expect(link).toBeVisible();
  await link.click();await dialog.getByRole("button",{name:"Änderungen verwerfen",exact:true}).click();
  await expect(page).toHaveURL(url=>url.pathname==="/de/school/more/oversight"&&url.searchParams.get("class")===apple.id&&url.searchParams.get("student")===ids.ahmed);
  await expect(page.getByRole("heading",{name:"Schülerakte",exact:true})).toBeVisible();
  await expect(page.getByText("Nur ansehen")).toBeVisible();
  await expect(page.getByText(monitor.student.name,{exact:true}).first()).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(url=>url.pathname==="/de/school/students"&&url.searchParams.get("student")===ids.ahmed);
  await expect(name).toHaveCount(0);
  await page.getByRole("button",{name:"Bearbeiten",exact:true}).click();
  await expect(name).toHaveValue(baseline.displayName);
  await expect(link).toBeVisible();
  expect((await fixtureApi(school,path,{token:admin,persona:"admin"})).payload.data).toEqual(baseline);
  expect(writes).toEqual([]);
 }finally{await school.close();}
});

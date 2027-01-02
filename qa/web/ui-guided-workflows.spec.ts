import {fixtureApi} from "../support/api";
import {adminOperationalCapabilities} from "../../packages/contracts/src/capabilities";
import {staffSchema} from "../../packages/contracts/src/school/assignments";
import {mkdirSync,writeFileSync} from "node:fs";
import {createHash} from "node:crypto";
import { expect, test } from "@playwright/test";
import { setUpCalendar } from "../fixtures/calendar";
import { schoolFixtures } from "../fixtures/school";
import { localOrigin, performanceProduction } from "../support/target";

test("family-first dashboard opens one guardian-and-children form with optional class selection", async ({ page, context }) => {
  test.setTimeout(75_000);
  const school = schoolFixtures();
  try {
    await school.seed();
    const token = await school.bearer("admin","admin");
    const {year,berry,command} = await setUpCalendar(school, token);
    const apple = await command("/school/classes","guided-family-class",{
      yearId:year.id,code:"QA_GUIDED_FAMILY",nameAr:"عائلة اختبار الواجهة",nameDe:"UI Familienklasse",capacity:10,
    });
    await context.addCookies([
      {name:performanceProduction?"__Host-madrasty-session":"madrasty-session",value:token,url:localOrigin,secure:performanceProduction,httpOnly:true,sameSite:"Lax"},
      {name:performanceProduction?"__Host-madrasty-csrf":"madrasty-csrf",value:"a".repeat(64),url:localOrigin,secure:performanceProduction,sameSite:"Lax"},
    ]);
    await page.goto("/de/school/home");
    await expect(page.locator("a[data-admin-home-card] [data-admin-home-label]")).toHaveText(["Schüler","Klassen","Lehrkräfte","Finanzen"]);
    await page.locator('a[data-admin-home-card=students]').click();
    await page.getByRole("button",{name:"Schüler hinzufügen",exact:true}).click();
    await page.locator("#family-add-options").getByRole("button",{name:"Neue Familie hinzufügen",exact:true}).click();
    await expect(page).toHaveURL(url=>url.pathname==="/de/school/students"&&url.searchParams.get("add")==="family");
    await expect(page.getByRole("heading",{name:"Neue Familie hinzufügen",exact:true})).toBeVisible();
    await expect(page.getByRole("button",{name:"Schüler hinzufügen",exact:true})).toHaveCount(0);
    const seed=Date.now();
    await page.getByRole("textbox",{name:"Familienname",exact:true}).fill("QA Group "+seed);
    await page.locator('input[name="guardian1Name"]').fill("QA Family "+seed);
    await page.locator('input[name="guardian1Email"]').fill(`qa-family-${seed}@madrasty.invalid`);
    await page.getByRole("combobox",{name:"Schuljahr für die Klassenauswahl"}).selectOption(year.id);
    await page.locator('input[name="child1Name"]').fill("QA Child "+seed);
    const familyClass=page.getByRole("combobox",{name:"Klasse (optional)"});
    await expect(familyClass.locator(`option[value="${berry.id}"]`)).toHaveCount(1);
    await expect(familyClass.locator(`option[value="${apple.id}"]`)).toHaveCount(1);
    await familyClass.selectOption(berry.id);
    await expect(familyClass).toHaveValue(berry.id);
    await familyClass.selectOption(apple.id);
    await expect(familyClass).toHaveValue(apple.id);
    expect((await familyClass.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await page.getByRole("button",{name:"Weiter",exact:true}).click();
    await page.getByRole("combobox",{name:"Zugang zum Kind",exact:true}).selectOption("approved");
    await page.getByRole("combobox",{name:"Beziehung zum Kind",exact:true}).selectOption("mother");
    await expect(page.getByText("UI Familienklasse",{exact:true})).toBeVisible();
    await page.getByRole("checkbox",{name:"Ich habe die Angaben und Berechtigungen geprüft."}).check();
    await page.getByRole("button",{name:"Familie und Kinder speichern",exact:true}).click();
    await expect(page.getByRole("status").filter({hasText:"Die Familie mit ihren Kindern wurde gespeichert."})).toBeVisible();
    await expect(page).toHaveURL(/family=[0-9a-f-]{36}/);
    await expect(page.locator(".family-group-profile [data-family-created=true]")).toBeVisible();
    await expect(page.locator(".family-group-profile .family-member-list").first().getByText("QA Child "+seed,{exact:true})).toBeVisible();
    await expect(page.getByRole("button",{name:"Familie und Kinder speichern",exact:true})).toHaveCount(0);
    await expect(page.getByRole("button",{name:"Kind hinzufügen",exact:true})).toBeVisible();
    await expect(page.getByText("QA Child "+seed,{exact:true}).first()).toBeVisible();
    await page.locator('nav a[href$="/school/messages"]').click();
    await expect(page).toHaveURL("/de/school/messages");
  } finally { await school.close(); }
});

test("an Admin with legacy finance label has full operational parity but no Hauptadmin permission",async ({page,context})=>{
  const school = schoolFixtures();
  const navigation:string[]=[];
  if(!performanceProduction){
    page.on("framenavigated",frame=>{if(frame===page.mainFrame())navigation.push("frame "+new URL(frame.url()).pathname);});
    page.on("request",request=>{if(request.isNavigationRequest())navigation.push("document "+new URL(request.url()).pathname);});
    page.on("websocket",socket=>{if(!socket.url().includes("hmr"))return;socket.on("framereceived",({payload})=>{
      try{const message=JSON.parse(typeof payload==="string"?payload:payload.toString());const event=message.action??message.type;if(["building","built","sync","reloadPage","serverComponentChanges","serverOnlyChanges","clientChanges"].includes(event))navigation.push("HMR "+event);}catch{}
    });});
  }
  try {
    await school.seed();
    const token = await school.bearer("finance","admin");
    const teacher=await school.bearer("teacher","teacher");
    const caps=(await fixtureApi(school,"/auth/capabilities",{token,persona:"admin"})).payload.data;
    expect([...caps].sort()).toEqual([...adminOperationalCapabilities].sort());
    await fixtureApi(school,"/staff/admin-candidates",{token,persona:"admin",status:403});
    const pupils=await fixtureApi(school,"/school/students?limit=100",{token,persona:"admin"});
    expect(pupils.payload.data.length).toBeGreaterThan(0);
    await fixtureApi(school,"/school/students?limit=100",{token:teacher,persona:"teacher",status:403});
    await fixtureApi(school,"/finance/overview",{token:teacher,persona:"teacher",status:403});
    const finance=(await fixtureApi(school,"/finance/overview",{token,persona:"admin"})).payload.data;
    const financePath="/de/school/more/finance-reports?period="+finance.month;
    await context.addCookies([{name:performanceProduction?"__Host-madrasty-session":"madrasty-session",value:token,url:localOrigin,secure:performanceProduction,httpOnly:true,sameSite:"Lax"}]);
    // Cold webpack dev compilation can reload the preceding document in
    // WebKit (the hosted witness returned to a fresh loading Finance screen).
    // Precompile actual authorized targets before there is a live document;
    // production keeps its real cold path. The browser below still clicks and
    // verifies every canonical destination and signed monthly cohort.
    if(!performanceProduction){
      for(const path of ["/de/school/more","/de/school/home",financePath,"/de/school/more/assignments",`/api/v1/finance/reports/summary?period=${finance.month}`,"/api/v1/finance/automatic-billing"]){
        const warmed=await context.request.get(localOrigin+path,{maxRedirects:0});
        expect(warmed.status(),path).toBe(200);await warmed.dispose();
      }
    }
    await page.goto("/de/school/more");
    await expect(page.getByRole("heading",{name:"Mehr",exact:true})).toBeVisible();
    await expect(page.getByRole("navigation").getByRole("link",{name:"Schüler",exact:true})).toHaveAttribute("href","/de/school/students");
    await page.goto("/de/school/home");
    await expect(page.locator('a[data-admin-home-card=students]')).toBeVisible();
    const financeCard=page.locator('a[data-admin-home-card=finance]');
    await expect(financeCard).toHaveAttribute("href",financePath,{timeout:15_000});
    // WebKit can paint the destination while its previous navigation is still
    // committing. Wait for the exact authorized month route before another goto.
    await Promise.all([page.waitForURL(url=>url.pathname==="/de/school/more/finance-reports"&&url.searchParams.get("period")===finance.month,{waitUntil:"load"}),financeCard.click()]);
    await expect(page.locator("[data-admin-finance-overview]")).toBeVisible();
    await expect(page.locator("[data-finance-cohort] [data-finance-metric]")).toHaveCount(3);
    await expect(page.locator('[data-finance-metric="billedMinor"]')).toHaveAttribute("href",`/de/school/more/invoices?view=all&period=${finance.month}`);
    const [billing]=await Promise.all([
      page.waitForResponse(response=>new URL(response.url()).pathname==="/api/v1/finance/automatic-billing"&&response.request().method()==="GET"),
      page.getByRole("button",{name:"Weitere Optionen",exact:true}).click(),
    ]);
    expect(billing.status()).toBe(200);
    await expect(page.getByRole("link",{name:"Rechnung erstellen",exact:true})).toHaveAttribute("href",`/de/school/more/issue-invoices?period=${finance.month}`);
    await expect(page).toHaveURL(url=>url.pathname==="/de/school/more/finance-reports"&&url.searchParams.get("period")===finance.month);
    // Real same-tab navigation from Finance via its canonical owning Admin
    // root, not a second raw goto racing a dev document reload.
    const adminNav=page.getByRole("navigation",{name:"Hauptnavigation"}).getByRole("link",{name:"Admin",exact:true});
    await expect(adminNav).toHaveAttribute("href","/de/school/more");
    await Promise.all([page.waitForURL(url=>url.pathname==="/de/school/more",{waitUntil:"load"}),adminNav.click()]);
    await expect(page.getByRole("heading",{name:"Mehr",exact:true})).toBeVisible();
    const staff=page.getByRole("link",{name:"Lehrkräfte und Verwaltung",exact:true});
    await expect(staff).toHaveAttribute("href","/de/school/more/assignments");
    await Promise.all([page.waitForURL(url=>url.pathname==="/de/school/more/assignments",{waitUntil:"load"}),staff.click()]);
    await expect(page.getByRole("heading",{name:"Lehrkräfte und Verwaltung",exact:true})).toBeVisible();
    await expect(page.getByRole("button",{name:"Admin hinzufügen",exact:true})).toHaveCount(0);
  } finally {
    if(!performanceProduction)console.log("Admin parity navigation lifecycle",navigation);
    await school.close();
  }
});

test("an operational non-Hauptadmin can provision teachers before school setup without root access",async({page,context})=>{
  const school=schoolFixtures();
  try{
    await school.seed();
    const token=await school.bearer("office","admin");
    // Active Admin membership has fixed operational parity; a legacy
    // invitation-only Admin cannot be synthesized under the current ACL.
    const capabilities=(await fixtureApi(school,"/auth/capabilities",{token,persona:"admin"})).payload.data;
    expect([...capabilities].sort()).toEqual([...adminOperationalCapabilities].sort());
    await fixtureApi(school,"/staff/admin-candidates",{token,persona:"admin",status:403});
    const settings=(await fixtureApi(school,"/school/settings",{token,persona:"admin"})).payload.data;
    const directory=staffSchema.array().parse((await fixtureApi(school,"/school/staff?limit=100",{token,persona:"admin"})).payload.data);
    const teachers=directory.filter(person=>person.role==="teacher");
    expect(teachers.length).toBeGreaterThan(0);
    // In the dedicated fresh lane school_today() is null. The optional
    // status must be unknown, never a fabricated missing assignment.
    if(settings===null){expect(teachers.every(person=>person.assignmentToday===null)).toBe(true);console.log("W15 actual unconfigured school: signed staff projection unavailable, never missing");}
    else expect(teachers.every(person=>!!person.assignmentToday?.asOf)).toBe(true);
    await context.addCookies([{name:performanceProduction?"__Host-madrasty-session":"madrasty-session",value:token,url:localOrigin,secure:performanceProduction,httpOnly:true,sameSite:"Lax"},
      {name:performanceProduction?"__Host-madrasty-csrf":"madrasty-csrf",value:"b".repeat(64),url:localOrigin,secure:performanceProduction,sameSite:"Lax"}]);
    const provisionWrites:string[]=[];
    page.on("request",r=>{if(r.method()==="POST"&&new URL(r.url()).pathname==="/api/v1/staff/provision")provisionWrites.push(r.url());});
    await page.goto("/de/school/more/assignments");
    await expect(page.getByRole("heading",{name:"Lehrkräfte und Verwaltung",exact:true})).toBeVisible();
    await expect(page.getByRole("button",{name:"Admin hinzufügen",exact:true})).toHaveCount(0);
    await page.getByRole("button",{name:"Lehrkraft hinzufügen",exact:true}).click();
    await expect(page.getByRole("heading",{name:"Lehrkraft hinzufügen",exact:true})).toBeVisible();
    await expect(page.getByRole("textbox",{name:"E-Mail-Adresse"})).toBeVisible();
    const name="QA Operational "+school.run,email=school.run+".operational@madrasty.invalid";
    await page.locator('input[name="displayName"]').fill(name);await page.locator('input[name="email"]').fill(email);
    await page.locator('input[name="password"]').fill("QA-operational-permanent-2026");await page.locator('input[name="confirmPassword"]').fill("QA-operational-permanent-2026");
    const response=page.waitForResponse(r=>new URL(r.url()).pathname==="/api/v1/staff/provision"&&r.request().method()==="POST");
    await page.getByRole("button",{name:"Konto erstellen"}).click();expect((await response).status()).toBe(201);
    const actual=staffSchema.array().parse((await fixtureApi(school,"/school/staff?query="+encodeURIComponent(name),{token,persona:"admin"})).payload.data).filter(person=>person.displayName===name&&person.role==="teacher");
    expect(actual).toHaveLength(1);expect(actual[0].accountId).toBeTruthy();
    if(settings===null)expect(actual[0].assignmentToday).toBeNull();
    const receipt=page.locator(`[data-staff-provision-receipt="${actual[0].id}"]`);
    await expect(receipt).toContainText("Konto erstellt");
    const detail=page.locator(`[data-staff-detail="${actual[0].id}"]`);await expect(detail).toContainText(name);
    const follow=detail.getByRole("link",{name:/Klassen und Zuordnungen öffnen|Zuordnung vervollständigen/});
    await expect(follow).toHaveAttribute("href",`/de/school/more/assignments?advanced=1&staff=${actual[0].id}`);
    // The confirmed receipt is status-only; timetable has its canonical Admin entry.
    await expect(receipt.getByRole("link")).toHaveCount(0);
    await expect(detail.getByRole("link",{name:"Wochenplan öffnen",exact:true})).toHaveCount(0);
    expect(provisionWrites).toHaveLength(1);
    const read=staffSchema.parse((await fixtureApi(school,`/school/staff/${actual[0].id}`,{token,persona:"admin"})).payload.data);
    expect(read.accountId).toBe(actual[0].accountId);
    await fixtureApi(school,"/staff/admin-candidates",{token,persona:"admin",status:403});
    await follow.click();
    await expect(page.locator(`[data-staff-assignment-context="${actual[0].id}"]`)).toContainText(name);
    expect(provisionWrites).toHaveLength(1);
  }finally{await school.close();}
});

test("the team workspace uses a dark compact directory and offers permanent-password classroom onboarding",async({page,context})=>{
  test.setTimeout(75_000);
  const school=schoolFixtures();
  try{
    await school.seed();
    const token=await school.bearer("admin","admin");
    const {year,berry,command}=await setUpCalendar(school,token);
    const classroom=await command("/school/classes","staff-ux-class",{
      yearId:year.id,code:"QA_TEAM_UI",nameAr:"فصل المدرس",nameDe:"Lehrkraft UI",capacity:15,
    });
    await context.addCookies([
      {name:performanceProduction?"__Host-madrasty-session":"madrasty-session",value:token,url:localOrigin,secure:performanceProduction,httpOnly:true,sameSite:"Lax"},
      {name:performanceProduction?"__Host-madrasty-csrf":"madrasty-csrf",value:"a".repeat(64),url:localOrigin,secure:performanceProduction,sameSite:"Lax"},
    ]);
    await page.goto("/de/school/more/assignments");
    await expect(page.getByRole("heading",{name:"Lehrkräfte und Verwaltung"})).toBeVisible();
    await expect(page.getByRole("button",{name:"Klasseneinsätze",exact:true})).toHaveCount(0);
    await expect(page.getByText("♧")).toHaveCount(0);
    await page.getByRole("button",{name:"Lehrkraft hinzufügen",exact:true}).click();
    await expect(page.getByText(/Passwort ist dauerhaft, nicht temporär/)).toHaveCount(0);
    await expect(page.getByRole("combobox",{name:"Klasse (optional)"})).toBeVisible();
    await page.locator("details summary").filter({hasText:"Schuljahr"}).click();
    const schoolYear=page.getByRole("combobox",{name:"Schuljahr"});
    const classChoice=page.getByRole("combobox",{name:"Klasse (optional)"});
    await schoolYear.selectOption(year.id);
    await expect(classChoice.locator(`option[value="${berry.id}"]`)).toHaveCount(1);
    await classChoice.selectOption(berry.id);
    await expect(classChoice).toHaveValue(berry.id);
    await classChoice.selectOption(classroom.id);
    await expect(classChoice).toHaveValue(classroom.id);
    expect((await classChoice.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    // Re-emitting a change for the same controlled year must not clear loaded classes or assignment.
    await schoolYear.selectOption(year.id);
    await expect(schoolYear).toHaveValue(year.id);
    await expect(classChoice).toHaveValue(classroom.id);
    await expect(classChoice.locator(`option[value="${classroom.id}"]`)).toHaveCount(1);
    await expect(page.getByText("Klassenlehrkraft",{exact:true})).toHaveCount(0);
    await expect(page.getByText("Fachlehrkraft",{exact:true})).toHaveCount(0);
    await expect(page.getByRole("combobox",{name:"Fach",exact:true})).toHaveCount(0);
    await expect(page.getByText("So funktioniert es jetzt")).toHaveCount(0);
    await expect(page.getByText("Lehrkräfte und Admins zentral verwalten. Klassenzuweisungen erfolgen direkt in der jeweiligen Klasse.")).toHaveCount(0);
    const teacherName="QA Volunteer "+Date.now();
    await page.locator('input[name="displayName"]').fill(teacherName);
    await page.locator('input[name="email"]').fill(`qa-${school.run}-volunteer@madrasty.invalid`);
    const syntheticPassword="QA-volunteer-permanent-2026";
    await page.locator('input[name="password"]').fill(syntheticPassword);
    await page.locator('input[name="confirmPassword"]').fill(syntheticPassword);
    const [provisioned]=await Promise.all([
      page.waitForResponse(response=>new URL(response.url()).pathname==="/api/v1/staff/provision"&&response.request().method()==="POST",{timeout:25_000}),
      page.getByRole("button",{name:"Konto erstellen"}).click(),
    ]);
    expect(provisioned.status(),"actual authorized staff provisioning response").toBe(201);
    const createdStaff=(await fixtureApi(school,"/school/staff?query="+encodeURIComponent(teacherName),{token,persona:"admin"})).payload.data;
    const created=createdStaff.find((person:{displayName:string;role:string})=>person.displayName===teacherName&&person.role==="teacher");
    expect(created?.id).toBeTruthy();expect(created?.accountId).toBeTruthy();
    const receipt=page.locator(`[data-staff-provision-receipt="${created.id}"]`);
    await expect(receipt).toContainText("Konto erstellt");
    const detail=page.locator(`[data-staff-detail="${created.id}"]`);await expect(detail).toContainText(teacherName);
    const follow=detail.getByRole("link",{name:/Klassen und Zuordnungen öffnen|Zuordnung vervollständigen/});
    await expect(follow).toHaveAttribute("href",`/de/school/more/assignments?advanced=1&staff=${created.id}&class=${classroom.id}&year=${year.id}`);

    // Opening the exact staff context must not create another account or assignment.
    const beforeFollow=(await fixtureApi(school,`/school/classes/${classroom.id}/assignments`,{token,persona:"admin"})).payload.data;
    await follow.click();
    await expect(page).toHaveURL(url=>url.searchParams.get("staff")===created.id&&url.searchParams.get("class")===classroom.id);
    await expect(page.locator(`[data-staff-assignment-context="${created.id}"]`)).toContainText(teacherName);
    await page.getByRole("button",{name:"Lehrkraft zuordnen",exact:true}).click();
    await expect(page.locator('select[name="staffId"]')).toHaveValue(created.id);
    await expect(page.getByRole("combobox",{name:"Fach",exact:true})).toBeVisible();
    expect((await fixtureApi(school,`/school/classes/${classroom.id}/assignments`,{token,persona:"admin"})).payload.data).toEqual(beforeFollow);
    await page.goBack();
    await expect(page.locator("[data-staff-detail]")).toBeVisible();
    await page.getByRole("button",{name:"Zurück",exact:true}).click();
    await expect(page.getByRole("button",{name:"Lehrkraft hinzufügen",exact:true})).toBeEnabled({timeout:25_000});
    // Wait for the account-creation refresh before leaving the workspace.
    await expect(page.getByRole("button",{name:"Lehrkraft hinzufügen",exact:true})).toBeEnabled();
    // Use a separate tab for the persisted-state check so the source page refresh cannot interrupt navigation.
    const classPage=await context.newPage();
    try {
      const reads=[
        `/api/v1/school/classes/${classroom.id}/assignments`,
        "/api/v1/school/publishing-options",
      ].map(path=>classPage.waitForResponse(response=>
        new URL(response.url()).pathname===path&&response.request().method()==="GET",
        {timeout:20_000}));
      await classPage.goto(`/de/school/more/classes?year=${year.id}&class=${classroom.id}`);
      const [assignments,...otherReads]=await Promise.all(reads);
      expect(assignments.status(),assignments.url()).toBe(200);
      // WebKit can release the DevTools response body during a document reload.
      // Assert the browser GET status, then independently read the persisted
      // assignment through the same actual authorized application endpoint.
      const persisted=await fixtureApi(school,`/school/classes/${classroom.id}/assignments`,{token,persona:"admin",status:200});
      expect(persisted.payload.data.map((entry:{staffName:string})=>entry.staffName)).toContain(teacherName);
      for(const response of otherReads) expect(response.status(),response.url()).toBe(200);
      await expect(classPage.getByRole("heading",{name:"Lehrkräfte dieser Klasse"})).toBeVisible();
      await expect(classPage.getByRole("region",{name:"Lehrkräfte dieser Klasse"}).getByText(teacherName,{exact:true})).toBeVisible();
      await expect(classPage.getByRole("link",{name:"Klasseneinsätze",exact:true})).toHaveAttribute("href",`/de/school/more/assignments?advanced=1&year=${year.id}&class=${classroom.id}`);
    }finally{await classPage.close();}
  }finally{await school.close();}
});

test("classroom teacher management lives inside Klassen und Einschreibungen",async({page,context})=>{
  const school=schoolFixtures();
  try{
    await school.seed();
    const token=await school.bearer("admin","admin");
    const {year,command}=await setUpCalendar(school,token);
    const room=await command("/school/classes","class-teachers-ui",{
      yearId:year.id,code:"QA_CLASS_TEAM",nameAr:"فصل المعلمين",nameDe:"Klassenlehrkräfte",capacity:20,
    });
    await context.addCookies([
      {name:performanceProduction?"__Host-madrasty-session":"madrasty-session",value:token,url:localOrigin,secure:performanceProduction,httpOnly:true,sameSite:"Lax"},
      {name:performanceProduction?"__Host-madrasty-csrf":"madrasty-csrf",value:"a".repeat(64),url:localOrigin,secure:performanceProduction,sameSite:"Lax"},
    ]);
    await page.goto(`/de/school/more/classes?year=${year.id}&class=${room.id}`);
    await expect(page.getByRole("heading",{name:"Lehrkräfte dieser Klasse"})).toBeVisible();
    const assignmentsLink=page.getByRole("region",{name:"Lehrkräfte dieser Klasse"}).getByRole("link",{name:"Klasseneinsätze",exact:true});
    await expect(assignmentsLink).toHaveAttribute("href",`/de/school/more/assignments?advanced=1&year=${year.id}&class=${room.id}`);
    await assignmentsLink.click();
    await expect(page).toHaveURL(url=>url.pathname==="/de/school/more/assignments"&&url.searchParams.get("advanced")==="1"&&url.searchParams.get("year")===year.id&&url.searchParams.get("class")===room.id);
    await expect(page.getByRole("heading",{name:"Klasseneinsätze",exact:true})).toBeVisible();
    const addTeacher=page.getByRole("button",{name:"Lehrkraft zuordnen",exact:true});
    await addTeacher.click();
    const teacherChoice=page.getByRole("combobox",{name:"Lehrkraft",exact:true});
    const subjectChoice=page.getByRole("combobox",{name:"Fach",exact:true});
    await expect(teacherChoice).toBeVisible();
    await expect(subjectChoice).toBeVisible();
    await expect(page.getByRole("combobox",{name:"Aufgabe",exact:true})).toHaveCount(0);
    const staff=(await fixtureApi(school,"/school/staff?limit=100",{token,persona:"admin"})).payload.data as {id:string;accountId:string}[];
    const ids=await school.references();
    const first=staff.find(p=>p.accountId===ids.teacher),second=staff.find(p=>p.accountId===ids["teacher-other"]);
    if(!first||!second)throw Error("Missing exact synthetic staff");
    const subjects=(await fixtureApi(school,"/school/subjects",{token,persona:"admin"})).payload.data as {id:string;code:string}[];
    const fiqh=subjects.find(p=>p.code==="FIQH");if(!fiqh)throw Error("Missing exact synthetic subject");
    await teacherChoice.selectOption(first.id);await subjectChoice.selectOption(fiqh.id);
    const assignmentResponse=page.waitForResponse(response=>
      new URL(response.url()).pathname===`/api/v1/school/classes/${room.id}/assignments`&&response.request().method()==="POST");
    await page.getByRole("button",{name:"Speichern",exact:true}).click();
    const posted=await assignmentResponse;expect(posted.status()).toBe(201);
    const persisted=(await fixtureApi(school,`/school/classes/${room.id}/assignments`,{token,persona:"admin"})).payload.data;
    expect(persisted.some((entry:{staffId:string;subjectId:string})=>entry.staffId===first.id&&entry.subjectId===fiqh.id)).toBe(true);
    // Multiple teachers remain possible; the next form offers the second exact staff record.
    await expect(addTeacher).toBeEnabled();await addTeacher.click();
    await expect(teacherChoice.locator(`option[value="${second.id}"]`)).toHaveCount(1);
    await expect(page.getByRole("combobox",{name:"Aufgabe",exact:true})).toHaveCount(0);
  }finally{await school.close();}
});


test("legacy primary and subject assignments render the volunteer only once",async({page,context})=>{
  const school=schoolFixtures();
  try{
    await school.seed();
    const token=await school.bearer("admin","admin");
    const {year,apple}=await setUpCalendar(school,token);
    await context.addCookies([{name:performanceProduction?"__Host-madrasty-session":"madrasty-session",value:token,url:localOrigin,secure:performanceProduction,httpOnly:true,sameSite:"Lax"}]);
    await page.goto(`/de/school/more/classes?year=${year.id}&class=${apple.id}`);
    await expect(page.getByRole("heading",{name:"Lehrkräfte dieser Klasse"})).toBeVisible();
    await expect(page.getByText("يوسف عبد الرحمن محمود",{exact:true})).toHaveCount(1);
    await expect(page.getByRole("region",{name:"Lehrkräfte dieser Klasse"}).getByRole("link",{name:"Klasseneinsätze",exact:true})).toHaveAttribute("href",`/de/school/more/assignments?advanced=1&year=${year.id}&class=${apple.id}`);
  }finally{await school.close();}
});


test("student relationship Back preserves family context and guardian access changes persist across roles",async({page,context,browser,browserName})=>{
  test.setTimeout(120_000);
  const school=schoolFixtures();
  const heldRevoke=process.env.QA_V3_HELD_SCOPE_REVOKE==="1";
  const isApple=browserName==="webkit";
  const desktop=heldRevoke&&process.env.QA_V3_HELD_REVOKE_DESKTOP==="1";
  if(desktop)expect(browserName).toBe("chromium");
  const guardianContext=await browser.newContext({
    baseURL:localOrigin,viewport:desktop?{width:1280,height:900}:{width:390,height:844},serviceWorkers:heldRevoke?"block":"allow",
    ...(heldRevoke&&!desktop?{hasTouch:true,isMobile:true,userAgent:isApple
      ?"Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1"
      :"Mozilla/5.0 (Linux; Android 15; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Mobile Safari/537.36"}:{}),
  });
  let releaseOld=()=>{};
  let oldSnapshotHasChild=false,oldDeliveryAttempted=false;
  const profile=desktop?"web":isApple?"ios":"android";
  const evidenceScreenshots:{path:string;sha256:string}[]=[];
  let observedFrames:{frames:number;staleFrames:number}|undefined;
  try{
    const ids=await school.seed();
    const admin=await school.bearer("admin","admin"),guardian=await school.bearer("guardian-de","guardian");
    const suffix=crypto.randomUUID();
    const familyName="QA Relationship Family "+suffix,childName="QA Relationship Child "+suffix;
    // Create a separate synthetic child; never revoke the shared seed child's link.
    const created=(await fixtureApi(school,"/school/families",{token:admin,persona:"admin",method:"POST",
      key:school.run+".ui-relationship."+suffix,status:201,body:{displayName:familyName,situation:"unknown",
        guardians:[{displayName:"QA Relationship Adult",contactEmail:null,contactPhone:null,correspondenceLocale:"de"}],
        children:[{displayName:childName,guardianLinks:[{guardianIndex:0,relationship:"legal",approved:true}]}]}})).payload.data;
    const child=created.children[0].id,family=created.familyId;
    const seeded=(await fixtureApi(school,"/school/students/"+ids.ahmed,{token:admin,persona:"admin"})).payload.data;
    const existing=seeded.guardianRelationships.find((link:{guardianName:string})=>link.guardianName==="Johanna Marie Sophie von Hohenlohe-Langenburg-Wiśniewska-Kowalczyk");
    expect(existing).toBeTruthy();
    const pending=(await fixtureApi(school,"/school/guardian-links",{token:admin,persona:"admin",method:"POST",status:201,
      key:school.run+".ui-relationship.pending."+suffix,body:{guardianId:existing.guardianId,studentId:child}})).payload.data;
    expect(pending.state).toBe("pending");
    const readLink=async()=>(await fixtureApi(school,"/school/guardians/"+existing.guardianId,{token:admin,persona:"admin"})).payload.data.links.find((link:{id:string})=>link.id===pending.id);
    const childPath="/me/children/"+child;
    await fixtureApi(school,childPath,{token:guardian,persona:"guardian",status:404});
    await context.addCookies([
      {name:performanceProduction?"__Host-madrasty-session":"madrasty-session",value:admin,url:localOrigin,secure:performanceProduction,httpOnly:true,sameSite:"Lax"},
      {name:performanceProduction?"__Host-madrasty-csrf":"madrasty-csrf",value:"a".repeat(64),url:localOrigin,secure:performanceProduction,sameSite:"Lax"},
    ]);
    await guardianContext.addCookies([{name:performanceProduction?"__Host-madrasty-session":"madrasty-session",value:guardian,url:localOrigin,secure:performanceProduction,httpOnly:true,sameSite:"Lax"}]);
    const guardianPage=await guardianContext.newPage();
    await guardianPage.goto("/de/school/children?child="+child);
    if(heldRevoke)await expect(guardianPage.locator(".school-shell")).toHaveAttribute("data-platform",desktop?"web":isApple?"ios":"android");
    const forbidden=guardianPage.locator(".school-content [data-async-state='forbidden']");
    await expect(forbidden).toBeVisible({timeout:30_000});
    await expect(guardianPage.locator(".guardian-child-identity")).toHaveCount(0);

    await page.setViewportSize({width:390,height:844});
    const filters=new URLSearchParams({view:"guardians",family,studentQuery:"QA Relationship",guardianQuery:"Johanna"});
    await page.goto("/de/school/students?"+filters);
    await expect(page.getByRole("heading",{name:familyName,exact:true})).toBeVisible();
    const childrenSection=page.locator("section.family-detail-card").filter({has:page.getByRole("heading",{name:"Kinder",exact:true})});
    const childProfile=childrenSection.getByRole("button",{name:new RegExp(childName)});
    await expect(childProfile).toHaveCount(1);
    await childProfile.click();
    await expect(page).toHaveURL(url=>url.searchParams.get("student")===child&&url.searchParams.get("fromFamily")===family&&
      url.searchParams.get("studentQuery")==="QA Relationship"&&url.searchParams.get("guardianQuery")==="Johanna");
    await expect(page.getByRole("heading",{name:childName,exact:true})).toBeVisible();
    const relationship=page.locator('a.family-list-row').filter({hasText:existing.guardianName});
    await relationship.click();
    await expect(page).toHaveURL(url=>url.searchParams.get("guardian")===existing.guardianId&&url.searchParams.get("returnStudent")===child&&url.searchParams.get("fromFamily")===family);
    const row=page.locator("#guardian-link-"+pending.id);
    await expect(row).toContainText("Zur Prüfung");
    const approval="Verknüpfung bestätigen",revocation="Verknüpfung widerrufen";
    await row.getByRole("button",{name:approval,exact:true}).click();
    const approvalForm=page.locator("form").filter({has:page.getByRole("textbox",{name:"Grund",exact:true})});
    await approvalForm.getByRole("textbox",{name:"Grund",exact:true}).fill("QA reviewed access");
    const approvedResponse=page.waitForResponse(response=>new URL(response.url()).pathname==="/api/v1/school/guardian-links/"+pending.id+"/approve"&&response.request().method()==="POST");
    await approvalForm.getByRole("button",{name:approval,exact:true}).click();
    expect((await approvedResponse).status()).toBe(200);
    await expect(row).toContainText("Bestätigt");
    const approved=await readLink();
    expect(approved.state).toBe("approved");
    expect(approved.revision).toBe(pending.revision+1);
    expect((await fixtureApi(school,childPath,{token:guardian,persona:"guardian"})).payload.data.id).toBe(child);
    await guardianPage.reload();
    await expect(guardianPage.locator(".guardian-child-identity h2")).toHaveText(childName,{timeout:30_000});
    await expect(guardianPage.getByRole("link",{name:"Lernbericht",exact:true})).toHaveCount(0);

    if(heldRevoke){
      const barrier=new Promise<void>(resolve=>{releaseOld=resolve;});
      let holdNext=true;
      await guardianContext.route(url=>url.origin===localOrigin&&url.pathname==="/api/v1/me/children",async route=>{
        if(!holdNext||route.request().method()!=="GET"){await route.continue();return;}
        holdNext=false;
        const older=await route.fetch();
        const body=await older.json();
        oldSnapshotHasChild=older.ok()&&Array.isArray(body.data)&&body.data.some((item:{id:string})=>item.id===child);
        await barrier;
        // The real scoped read may have aborted the request after a newer
        // response. Both transport abort and ignoring late bytes are allowed.
        try{await route.fulfill({response:older});}
        catch(error){if(!guardianPage.isClosed()&&!/abort|intercept|handled/i.test(String(error)))throw error;}
        finally{oldDeliveryAttempted=true;}
      });
      await guardianPage.evaluate(()=>window.dispatchEvent(new Event("focus")));
      await expect.poll(()=>oldSnapshotHasChild,{timeout:15000}).toBe(true);
      await expect(guardianPage.locator(".guardian-child-identity h2")).toHaveText(childName);
    }

    await row.getByRole("button",{name:revocation,exact:true}).click();
    const revokeForm=page.locator("form").filter({has:page.getByRole("textbox",{name:"Grund",exact:true})});
    const revokeReason=revokeForm.getByRole("textbox",{name:"Grund",exact:true});
    const revokeClose=revokeForm.getByRole("button",{name:"Schließen",exact:true});
    await revokeReason.fill("QA cancelled revocation");
    await revokeClose.click();
    const discardRevoke=page.getByRole("dialog",{name:"Änderungen verwerfen?",exact:true});
    await expect(discardRevoke).toBeVisible();
    const keepRevoke=discardRevoke.getByRole("button",{name:"Weiter bearbeiten",exact:true});
    await expect(keepRevoke).toBeFocused();
    await keepRevoke.click();
    await expect(discardRevoke).toBeHidden();
    await expect(revokeReason).toHaveValue("QA cancelled revocation");
    expect(await readLink()).toEqual(approved);
    await revokeClose.click();
    await expect(discardRevoke).toBeVisible();
    await discardRevoke.getByRole("button",{name:"Änderungen verwerfen",exact:true}).click();
    await expect(discardRevoke).toBeHidden();
    await expect(revokeForm).toHaveCount(0);
    expect(await readLink()).toEqual(approved);
    await row.getByRole("button",{name:revocation,exact:true}).click();
    await revokeForm.getByRole("textbox",{name:"Grund",exact:true}).fill("QA reviewed revocation");
    const revokedResponse=page.waitForResponse(response=>new URL(response.url()).pathname==="/api/v1/school/guardian-links/"+pending.id+"/revoke"&&response.request().method()==="POST");
    await revokeForm.getByRole("button",{name:revocation,exact:true}).click();
    expect((await revokedResponse).status()).toBe(200);
    await expect(row).toContainText("Widerrufen");
    const revoked=await readLink();
    expect(revoked.state).toBe("revoked");
    expect(revoked.revision).toBe(approved.revision+1);
    await fixtureApi(school,childPath,{token:guardian,persona:"guardian",status:404});
    // Revalidate the already-open child's UI after an actual revocation.
    await guardianPage.evaluate(()=>window.dispatchEvent(new Event("focus")));
    await expect(forbidden).toBeVisible({timeout:30_000});
    await expect(guardianPage.locator(".guardian-child-identity")).toHaveCount(0);
    await expect(guardianPage.locator(".guardian-child-action")).toHaveCount(0);
    const safeRevokeCapture=async(stage:string)=>{
      const path="qa-artifacts/ui-after/"+(desktop?"desktop":profile)+"-revoke-forbidden-"+stage+".png";
      const png=await guardianPage.screenshot({path,animations:"disabled"});
      evidenceScreenshots.push({path,sha256:createHash("sha256").update(png).digest("hex")});
    };
    if(heldRevoke){
      const scope=guardianPage.locator(".school-shell");
      await expect(scope).toHaveAttribute("data-platform",profile);
      await expect(scope).toHaveAttribute("data-persona","guardian");
      mkdirSync("qa-artifacts/ui-after",{recursive:true});
      await safeRevokeCapture("while-held");
      // The confirmed forbidden view is painted before the old authorized
      // payload is released. Frame checks run on the same live document.
      await guardianPage.evaluate(privateLabel=>{
        let frames=0,staleFrames=0;
        const check=()=>{
          frames++;
          const old=[...document.querySelectorAll(".school-content *")].some(node=>
            node.childElementCount===0&&node.textContent?.includes(privateLabel)&&node.getClientRects().length>0
            &&getComputedStyle(node).visibility!=="hidden");
          if(old||document.getAnimations().some(animation=>"animationName" in animation&&String(animation.animationName).includes("view-transition")))staleFrames++;
          if(frames<45)requestAnimationFrame(check);
        };
        requestAnimationFrame(check);
        Object.defineProperty(window,"__qaRevokedFrames",{value:()=>({frames,staleFrames}),configurable:true});
      },childName);
      releaseOld();
      await expect.poll(()=>oldDeliveryAttempted,{timeout:15000}).toBe(true);
      await expect.poll(async()=>{
        observedFrames=await guardianPage.evaluate(()=>Reflect.get(window,"__qaRevokedFrames")());
        return observedFrames;
      }).toEqual({frames:45,staleFrames:0});
      await expect(forbidden).toBeVisible();
      await expect(guardianPage.locator(".guardian-child-identity")).toHaveCount(0);
      await safeRevokeCapture("after-release");
    }

    // The owner removed the redundant family overview. Neither the old family
    // shortcuts nor revoked-child actions should be rendered after revalidation.
    await expect(guardianPage.locator(".guardian-family-actions, .guardian-family-action")).toHaveCount(0);
    await guardianPage.reload();
    await expect(forbidden).toBeVisible({timeout:30_000});
    await guardianPage.getByRole("button",{name:"Kind auswählen",exact:true}).click();
    const recovery=guardianPage.getByRole("group",{name:"Kind auswählen",exact:true}).getByRole("button");
    await expect(recovery).toHaveCount(1);
    await expect(recovery.first()).not.toContainText(childName);
    if(heldRevoke){
      await expect(guardianPage).toHaveURL(url=>url.searchParams.get("child")===child);
      await recovery.first().click();
      await expect(guardianPage).toHaveURL(url=>url.searchParams.get("child")===ids.ahmed);
      await expect(forbidden).toHaveCount(0);
      await expect(guardianPage.locator(".guardian-child-identity")).toBeVisible();
      await expect(guardianPage.getByText(childName,{exact:true})).toHaveCount(0);
      mkdirSync("qa-artifacts/ui-manifests",{recursive:true});
      writeFileSync("qa-artifacts/ui-manifests/scope-revoke-"+profile+".json",JSON.stringify({
        caseId:"UI-T09-11",profile,fixture:"signed-family-link-revocation",
        authoritativeRevoked:revoked.state==="revoked",oldAuthorizedReadHeld:oldSnapshotHasChild,oldDeliveryAttempted,
        concealedBeforeRelease:true,...observedFrames,retryConcealed:true,explicitAuthorizedSibling:true,
        screenshots:evidenceScreenshots,
      }));
    }

    await page.reload();
    await expect(row).toContainText("Widerrufen");
    await expect(row.getByRole("button",{name:revocation,exact:true})).toHaveCount(0);
    await page.locator(".family-workspace > .family-back").click();
    await expect(page).toHaveURL(url=>url.searchParams.get("student")===child&&url.searchParams.get("fromFamily")===family&&url.searchParams.get("studentQuery")==="QA Relationship"&&url.searchParams.get("guardianQuery")==="Johanna"&&!url.searchParams.has("returnStudent"));
    await expect(page.getByRole("heading",{name:childName,exact:true})).toBeVisible();
    await page.locator(".family-workspace > .family-back").click();
    await expect(page).toHaveURL(url=>url.searchParams.get("family")===family&&!url.searchParams.has("student"));
    await expect(page.getByRole("heading",{name:familyName,exact:true})).toBeVisible();
  }finally{releaseOld();await guardianContext.close();await school.close();}
});

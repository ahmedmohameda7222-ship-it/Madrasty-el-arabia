import {visualCheckpoint} from "../support/visual-evidence";
import { expect, test } from "@playwright/test";
import { setUpCalendar } from "../fixtures/calendar";
import { schoolFixtures } from "../fixtures/school";
import { localOrigin } from "../support/target";

test("family-first dashboard opens one guardian-and-children form with optional class selection", async ({ page, context }) => {
  test.setTimeout(180_000);
  const school = schoolFixtures();
  try {
    await school.seed();
    const token = await school.bearer("admin","admin");
    const {year,command} = await setUpCalendar(school, token);
    const apple = await command("/school/classes","guided-family-class",{
      yearId:year.id,code:"QA_GUIDED_FAMILY",nameAr:"عائلة اختبار الواجهة",nameDe:"UI Familienklasse",capacity:10,
    });
    await context.addCookies([
      {name:"madrasty-session",value:token,url:localOrigin,httpOnly:true,sameSite:"Lax"},
      {name:"madrasty-csrf",value:"a".repeat(64),url:localOrigin,sameSite:"Lax"},
    ]);
    await page.goto("/de/school/home");
    await expect(page.locator(".admin-start-metrics dt")).toHaveText(["Schüler","Klassen","Lehrkräfte"]);
    await page.locator('.admin-start-actions a[href$="/students?add=family"]').click();
    await expect(page).toHaveURL(/students\?add=family$/);
    await expect(page.getByRole("heading",{name:"Neue Familie hinzufügen",exact:true})).toBeVisible();
    await visualCheckpoint(page,"guided-workflows","new-family-from-home","admin","verified wizard opened from dashboard");
    await expect(page.getByRole("button",{name:"Schüler hinzufügen",exact:true})).toHaveCount(0);
    const seed=Date.now();
    await page.getByRole("textbox",{name:"Familienname",exact:true}).fill("QA Group "+seed);
    await page.getByRole("button",{name:"Weiter",exact:true}).click();
    await page.locator('input[name="guardian1Name"]').fill("QA Family "+seed);
    await page.locator('input[name="guardian1Email"]').fill(`qa-family-${seed}@madrasty.invalid`);
    await page.getByRole("button",{name:"Weiter",exact:true}).click();
    await page.getByRole("combobox",{name:"Schuljahr für die Klassenauswahl"}).selectOption(year.id);
    await page.getByRole("textbox",{name:"Name",exact:true}).last().fill("QA Child "+seed);
    await page.getByRole("combobox",{name:"Klasse (optional)"}).selectOption(apple.id);
    await page.getByRole("button",{name:"Weiter",exact:true}).click();
    await page.getByRole("combobox",{name:"Zugang zum Kind",exact:true}).selectOption("approved");
    await page.getByRole("combobox",{name:"Beziehung zum Kind",exact:true}).selectOption("mother");
    await page.getByRole("button",{name:"Weiter",exact:true}).click();
    await page.getByRole("checkbox",{name:"Ich habe die Angaben und Berechtigungen geprüft."}).check();
    await page.getByRole("button",{name:"Familie und Kinder speichern",exact:true}).click();
    await expect(page).toHaveURL(/family=[0-9a-f-]{36}/);
    await expect(page.getByRole("button",{name:"Kind zur Familie hinzufügen",exact:true})).toBeVisible();
    await expect(page.getByText("QA Child "+seed,{exact:true}).first()).toBeVisible();
    await visualCheckpoint(page,"guided-workflows","saved-family-with-class","admin","verified persisted family and child");
    await page.locator('nav a[href$="/school/messages"]').click();
    await expect(page).toHaveURL("/de/school/messages");
  } finally { await school.close(); }
});

test("a finance-only administrator has no pupil navigation or school-wide pupil count",async ({page,context})=>{
  const school = schoolFixtures();
  try {
    await school.seed();
    // The finance dashboard quick actions require a configured school year.
    const setupAdmin=await school.bearer("admin","admin");
    await setUpCalendar(school,setupAdmin);
    const token = await school.bearer("finance","admin");
    await context.addCookies([{name:"madrasty-session",value:token,url:localOrigin,httpOnly:true,sameSite:"Lax"}]);
    await page.goto("/de/school/more");
    await expect(page.getByRole("heading",{name:"Mehr",exact:true})).toBeVisible();
    await expect(page.getByRole("navigation").getByRole("link",{name:"Schüler",exact:true})).toHaveCount(0);
    await visualCheckpoint(page,"guided-workflows","finance-restricted-more","finance","verified no student navigation");
    await page.goto("/de/school/home");
    await expect(page.locator('.admin-start-actions a[href$="/more/issue-invoices"]')).toBeVisible({timeout:15_000});
    for(const label of ["Schüler","Klassen","Lehrkräfte"])await expect(page.locator(".admin-start-metrics dt").filter({hasText:new RegExp("^"+label+"$")})).toHaveCount(0);
    await visualCheckpoint(page,"guided-workflows","finance-restricted-home","finance","verified restricted dashboard");
  } finally {
    await school.close();
  }
});

test("an invitation-only administrator can provision teachers without school administration access",async({page,context})=>{
  const school=schoolFixtures();
  try{
    await school.seed();
    const token=await school.bearer("office","admin");
    await context.addCookies([{name:"madrasty-session",value:token,url:localOrigin,httpOnly:true,sameSite:"Lax"}]);
    await page.goto("/de/school/more/assignments");
    await expect(page.getByRole("heading",{name:"Lehrkraft hinzufügen"}).first()).toBeVisible();
    await expect(page.getByRole("textbox",{name:"E-Mail-Adresse"})).toBeVisible();
    await expect(page.getByRole("button",{name:"Admin hinzufügen"})).toHaveCount(0);
    await expect(page.getByRole("button",{name:"Klasseneinsätze"})).toHaveCount(0);
    await visualCheckpoint(page,"guided-workflows","office-teacher-onboarding","office","verified invitation-only permissions");
  }finally{await school.close();}
});

test("the team workspace uses a dark compact directory and offers permanent-password classroom onboarding",async({page,context})=>{
  const school=schoolFixtures();
  try{
    await school.seed();
    const token=await school.bearer("admin","admin");
    const {year,command}=await setUpCalendar(school,token);
    const classroom=await command("/school/classes","staff-ux-class",{
      yearId:year.id,code:"QA_TEAM_UI",nameAr:"فصل المدرس",nameDe:"Lehrkraft UI",capacity:15,
    });
    await context.addCookies([
      {name:"madrasty-session",value:token,url:localOrigin,httpOnly:true,sameSite:"Lax"},
      {name:"madrasty-csrf",value:"a".repeat(64),url:localOrigin,sameSite:"Lax"},
    ]);
    await page.goto("/de/school/more/assignments");
    await expect(page.getByRole("heading",{name:"Lehrkräfte und Verwaltung"})).toBeVisible();
    await expect(page.getByRole("button",{name:"Klasseneinsätze",exact:true})).toHaveCount(0);
    await expect(page.getByText("♧")).toHaveCount(0);
    await visualCheckpoint(page,"guided-workflows","staff-directory","admin","verified staff directory");
    await page.getByRole("button",{name:"Lehrkraft hinzufügen",exact:true}).click();
    await expect(page.getByText(/Passwort ist dauerhaft, nicht temporär/)).toBeVisible();
    await expect(page.getByRole("combobox",{name:"Klasse (optional)"})).toBeVisible();
    const yearSelect=page.getByRole("combobox",{name:"Schuljahr",exact:true});
    const classSelect=page.getByRole("combobox",{name:"Klasse (optional)",exact:true});
    await expect(yearSelect.locator(`option[value="${year.id}"]`)).toHaveCount(1,{timeout:30000});
    // DirectStaffForm auto-selects the active year; dispatching a redundant change
    // clears its class list without changing yearId, so the read effect cannot run again.
    if(await yearSelect.inputValue()!==year.id)await yearSelect.selectOption(year.id);
    await expect(classSelect.locator(`option[value="${classroom.id}"]`)).toHaveCount(1,{timeout:30000});
    await classSelect.selectOption(classroom.id,{timeout:15000});
    await expect(classSelect).toHaveValue(classroom.id);
    await expect(page.getByText("Klassenlehrkraft",{exact:true})).toHaveCount(0);
    await expect(page.getByText("Fachlehrkraft",{exact:true})).toHaveCount(0);
    await expect(page.getByRole("combobox",{name:"Fach",exact:true})).toHaveCount(0);
    await expect(page.getByText("So funktioniert es jetzt")).toHaveCount(0);
    await expect(page.getByText("Lehrkräfte und Admins zentral verwalten. Klassenzuweisungen erfolgen direkt in der jeweiligen Klasse.")).toHaveCount(0);
    const teacherName="QA Volunteer "+Date.now();
    await visualCheckpoint(page,"guided-workflows","teacher-onboarding-class-selected","admin","verified optional class onboarding before password entry");
    await page.locator('input[name="displayName"]').fill(teacherName);
    await page.locator('input[name="email"]').fill(`qa-${school.run}-volunteer@madrasty.invalid`);
    await page.locator('input[name="password"]').fill("QA-volunteer-permanent-2026");
    await page.getByRole("button",{name:"Konto erstellen"}).click();
    await expect(page.getByText(teacherName)).toBeVisible();
    // Wait for the account-creation refresh before leaving the workspace.
    await expect(page.getByRole("button",{name:"Lehrkraft hinzufügen",exact:true})).toBeEnabled();
    // Use a separate tab for the persisted-state check so the source page refresh cannot interrupt navigation.
    const classPage=await context.newPage();
    try {
      await classPage.goto(`/de/school/more/classes?year=${year.id}&class=${classroom.id}`);
      await expect(classPage.getByRole("heading",{name:"Lehrkräfte dieser Klasse"})).toBeVisible();
      await expect(classPage.getByText(teacherName)).toBeVisible();
      await expect(classPage.getByRole("button",{name:"Lehrkraft zuweisen"})).toBeEnabled();
      await visualCheckpoint(classPage,"guided-workflows","persisted-teacher-class-assignment","admin","verified actual persisted assignment");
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
      {name:"madrasty-session",value:token,url:localOrigin,httpOnly:true,sameSite:"Lax"},
      {name:"madrasty-csrf",value:"a".repeat(64),url:localOrigin,sameSite:"Lax"},
    ]);
    await page.goto(`/de/school/more/classes?year=${year.id}&class=${room.id}`);
    await expect(page.getByRole("heading",{name:"Lehrkräfte dieser Klasse"})).toBeVisible();
    await page.getByRole("button",{name:"Lehrkraft zuweisen"}).click();
    await expect(page.getByText("Klassenlehrkraft",{exact:true})).toHaveCount(0);
    await expect(page.getByText("Fachlehrkraft",{exact:true})).toHaveCount(0);
    await expect(page.getByRole("combobox",{name:"Fach",exact:true})).toHaveCount(0);
    await expect(page.getByRole("combobox",{name:"Lehrkraft",exact:true})).toBeVisible();
    await expect(page.getByText("Erweiterte Einstellungen")).toBeVisible();
    await visualCheckpoint(page,"guided-workflows","class-teacher-assignment-form","admin","verified teacher assignment form");
    await page.getByRole("combobox",{name:"Lehrkraft",exact:true}).selectOption({index:1});
    const assignmentResponse=page.waitForResponse(response=>
      response.url().includes(`/api/v1/school/classes/${room.id}/assignments`) &&
      response.request().method()==="POST");
    await page.getByRole("button",{name:"Zuordnung speichern"}).click();
    const posted=await assignmentResponse;
    expect(posted.status(),await posted.text()).toBe(201);
    // A classroom now supports multiple teachers; the first assignment must not close the workflow.
    const addTeacher=page.getByRole("button",{name:"Lehrkraft zuweisen"});
    await expect(addTeacher).toBeEnabled();
    await addTeacher.click();
    const secondChoice=page.getByRole("combobox",{name:"Lehrkraft",exact:true});
    await expect(secondChoice).toBeVisible();
    await expect(secondChoice.locator("option")).not.toContainText(["Klassenlehrkraft","Fachlehrkraft"]);
    await visualCheckpoint(page,"guided-workflows","add-second-teacher","admin","verified multiple teacher assignment");
    await page.getByRole("button",{name:"Abbrechen",exact:true}).click();
    await page.getByRole("link",{name:"Zuordnungen und Vertretungen"}).click();
    await expect(page.getByRole("combobox",{name:"Aufgabe",exact:true})).toHaveCount(0);
  }finally{await school.close();}
});


test("legacy primary and subject assignments render the volunteer only once",async({page,context})=>{
  const school=schoolFixtures();
  try{
    await school.seed();
    const token=await school.bearer("admin","admin");
    const {year,apple}=await setUpCalendar(school,token);
    await context.addCookies([{name:"madrasty-session",value:token,url:localOrigin,httpOnly:true,sameSite:"Lax"}]);
    await page.goto(`/de/school/more/classes?year=${year.id}&class=${apple.id}`);
    await expect(page.getByRole("heading",{name:"Lehrkräfte dieser Klasse"})).toBeVisible();
    await expect(page.getByText("يوسف عبد الرحمن محمود",{exact:true})).toHaveCount(1);
    await expect(page.getByRole("button",{name:"Lehrkraft zuweisen"})).toBeEnabled();
  }finally{await school.close();}
});

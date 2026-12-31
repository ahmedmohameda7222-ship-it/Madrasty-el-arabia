import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { expect, test, type Locator } from "@playwright/test";
import { setUpCalendar } from "../fixtures/calendar";
import { schoolClock } from "../fixtures/clock";
import { schoolFixtures } from "../fixtures/school";
import { fixtureApi } from "../support/api";
import { localOrigin, performanceProduction } from "../support/target";
import {browserOptionsFor,editorBrowserOptions,editorPlatform} from "../support/editor-platform";

const attendanceIos={
  userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1",
  viewport: { width: 390, height: 844 },
  hasTouch: true,
  reducedMotion: "reduce",
  colorScheme: "light",
} as const;
test.use({...editorBrowserOptions,...(process.env.QA_V3_ATTENDANCE_HISTORY_COMPILED==="1"?{serviceWorkers:"block" as const}:{})});

test("Teacher iPhone roster keeps Save within the task viewport and persists the draft", async ({ page, context, browserName }) => {
  test.setTimeout(120_000);
  const school = schoolFixtures();
  const actualHistory=process.env.QA_V3_ATTENDANCE_REAL_HISTORY==="1";
  try {
    await school.seed();
    const { apple, ids } = await setUpCalendar(school, await school.bearer("admin", "admin"));
    const teacher = await school.bearer("teacher", "teacher");
    const day = schoolClock.nextMonth + "-23";
    const path = `/attendance/classes/${apple.id}/days/${day}`;
    const actor = { token: teacher, persona: "teacher" } as const;
    const sheet = await fixtureApi(school, `${path}/open`, { ...actor, method: "POST", key: `${school.run}.iphone-roster.${day}` });
    const pupil = sheet.payload.data.rows.find((row: { studentId: string }) => row.studentId === ids.omar);
    expect(pupil).toBeTruthy();
    await context.addCookies([
      { name: performanceProduction?"__Host-madrasty-session":"madrasty-session", value: teacher, url: localOrigin, httpOnly: true, secure:performanceProduction, sameSite: "Lax" },
      { name: performanceProduction?"__Host-madrasty-csrf":"madrasty-csrf", value: randomUUID().replaceAll("-", "") + randomUUID().replaceAll("-", ""), url: localOrigin, secure:performanceProduction, sameSite: "Lax" },
    ]);
    if(actualHistory){
      await page.goto("/de/school/home");
      await expect(page.locator(".school-shell")).toHaveAttribute("data-persona","teacher");
    }
    await page.goto(`/de/school/attendance?date=${day}&class=${apple.id}`);
    const row = page.getByRole("combobox", { name: pupil.displayName, exact: true });
    await expect(row).toBeEnabled({ timeout: 25_000 });
    if(editorPlatform)await expect(page.locator(".school-shell")).toHaveAttribute("data-platform",editorPlatform);
    const previousMark=await row.inputValue();
    const nextMark = previousMark === "present" ? "absent_unexcused" : "present";
    let historyWrites=0;
    if(actualHistory)page.on("request",request=>{
      if(request.method()==="PATCH"&&new URL(request.url()).pathname===`/api/v1/attendance/sheets/${sheet.payload.data.id}/rows`)historyWrites++;
    });
    await row.selectOption(nextMark);
    await row.blur();
    const originalViewport=page.viewportSize();
    await page.setViewportSize({width:768,height:900});
    await expect(row).toHaveValue(nextMark);
    const rosterRow=row.locator("xpath=ancestor::li[1]");
    const identity=rosterRow.locator("[data-attendance-row-identity]");
    const mark=rosterRow.locator("[data-attendance-row-mark]");
    await expect(identity).toBeVisible();await expect(mark).toBeVisible();
    const boxes=await Promise.all([identity.boundingBox(),mark.boundingBox()]);
    expect(boxes[0]).not.toBeNull();expect(boxes[1]).not.toBeNull();
    expect(boxes[1]!.x).toBeGreaterThanOrEqual(boxes[0]!.x+boxes[0]!.width-1);
    expect(Math.abs(boxes[0]!.y-boxes[1]!.y)).toBeLessThanOrEqual(2);
    const afterResize=await fixtureApi(school,path,actor);
    expect(afterResize.payload.data.rows.find((entry:{id:string})=>entry.id===pupil.id)?.status??"").toBe(previousMark);
    if(originalViewport)await page.setViewportSize(originalViewport);
    await expect(row).toHaveValue(nextMark);
    if(actualHistory){
      await expect(page.locator(".school-shell")).toHaveAttribute("data-screen-mode","task");
      await expect(page.locator(".school-nav")).toBeHidden();
      await expect(row).toHaveValue(nextMark);
      // The existing offline draft is scoped to account/class/day.
      const savedUrl=page.url();
      await page.goBack();
      await expect(page).toHaveURL("/de/school/home");
      await expect(page.locator(".school-shell")).toHaveAttribute("data-persona","teacher");
      const forward=await page.goForward();
      try{
        await expect(page).toHaveURL(savedUrl);
      }catch(error){
        console.error("ATTENDANCE_BROWSER_HISTORY",{
          forwardProducedDocument:forward!==null,
          stayedAtTeacherHome:new URL(page.url()).pathname==="/de/school/home",
          stagedWrites:historyWrites,
        });
        throw error;
      }
      await expect(page.locator(".school-shell")).toHaveAttribute("data-screen-mode","task");
      await expect(row).toHaveValue(nextMark,{timeout:25_000});
      await expect(page.getByRole("button",{name:"Entwurf speichern",exact:true})).toBeEnabled();
      const authoritative=(await fixtureApi(school,path,actor)).payload.data;
      expect(authoritative.rows.find((item:{studentId:string})=>item.studentId===ids.omar)?.status).toBe(previousMark||null);
      expect(historyWrites).toBe(0);
      mkdirSync("qa-artifacts/ui-after",{recursive:true});
      await row.scrollIntoViewIfNeeded();
      await page.screenshot({path:`qa-artifacts/ui-after/attendance-browser-history-${editorPlatform}.png`,animations:"disabled"});
      return;
    }
    if(process.env.QA_V3_ATTENDANCE_DIRTY_BACK==="1"){
      const attendanceUrl=new URL(page.url());
      await expect(page.locator(".school-shell")).toHaveAttribute("data-screen-mode","task");
      await expect(page.locator(".school-nav")).toBeHidden();
      const attendanceDay=page.locator('.teacher-attendance-controls input[type="date"]');
      await expect(attendanceDay).toHaveAttribute("aria-describedby","date-format-attendance-day");
      const showDay=page.getByRole("button",{name:"Tag anzeigen",exact:true});
      const otherDay=schoolClock.nextMonth+"-24";
      let writes=0;
      page.on("request",request=>{
        if(request.method()==="PATCH"&&new URL(request.url()).pathname===`/api/v1/attendance/sheets/${sheet.payload.data.id}/rows`)writes++;
      });
      await attendanceDay.fill(otherDay);
      await showDay.click();
      const scopeDecision=page.getByRole("alertdialog",{name:"Der Anwesenheitsentwurf ist noch offen",exact:true});
      await expect(scopeDecision).toBeVisible();
      await expect(scopeDecision.getByRole("button",{name:"Weiter bearbeiten",exact:true})).toBeFocused();
      await expect(page).toHaveURL(attendanceUrl.href);
      await scopeDecision.getByRole("button",{name:"Wechseln, Entwurf behalten",exact:true}).click();
      await expect(scopeDecision).toHaveCount(0);
      await expect(page).toHaveURL(url=>url.pathname==="/de/school/attendance"&&url.searchParams.get("date")===otherDay);
      await attendanceDay.fill(day);
      await showDay.click();
      await expect(page).toHaveURL(url=>url.pathname===attendanceUrl.pathname&&url.searchParams.get("date")===day&&url.searchParams.get("class")===apple.id);
      await expect(row).toHaveValue(nextMark);
      const authoritative=(await fixtureApi(school,path,actor)).payload.data;
      expect(authoritative.rows.find((item:{studentId:string})=>item.studentId===ids.omar)?.status).toBe(previousMark||null);
      expect(writes).toBe(0);
      mkdirSync("qa-artifacts/ui-after",{recursive:true});
      await row.scrollIntoViewIfNeeded();
      await page.screenshot({path:`qa-artifacts/ui-after/attendance-dirty-${browserName}-restored.png`});
    }
    await page.getByRole("main").evaluate(main => {
      main.scrollTop += 48;
    });
    const save = page.getByRole("button", { name: "Entwurf speichern", exact: true });
    await expect(save).toBeEnabled();
    const nav = page.locator(".school-nav");
    const scrollClearance = await page.getByRole("main").evaluate(main => getComputedStyle(main).scrollPaddingBlockEnd);
    const actions=page.locator(".attendance-save-actions");
    // Match the declared adapter position; every profile must still keep the
    // real save action visible, unobstructed, and able to persist the draft.
    if(editorPlatform==="web")await expect(actions).toHaveCSS("position","static");
    else if(editorPlatform==="android")await expect(actions).toHaveCSS("bottom","0px");
    else await expect(actions).toHaveCSS("bottom",scrollClearance);
    // The current task shell removes the tab bar while editable attendance
    // owns the workspace. Check the real unobstructed scrollport, not a
    // nonexistent legacy navigation bounding box.
    await expect(page.locator(".school-shell")).toHaveAttribute("data-screen-mode","task");
    await expect(nav).toBeHidden();
    if(editorPlatform==="web"||process.env.QA_V3_ATTENDANCE_DIRTY_BACK==="1")await save.scrollIntoViewIfNeeded();
    await expect.poll(async () => {
      const [action,main]=await Promise.all([save.boundingBox(),page.getByRole("main").boundingBox()]);
      return !!action&&!!main&&action.y>=main.y-1&&action.y+action.height<=main.y+main.height+1;
    }).toBe(true);
    await save.click({trial:true});
    const stage = process.env.POLISH_CAPTURE_STAGE;
    const directory = `qa-artifacts/parent-teacher-polish/teacher/ios-${browserName}/de/light`;
    if (stage === "before" || stage === "after") {
      mkdirSync(directory, { recursive: true });
      await page.screenshot({ path: `${directory}/attendance-draft-ready-${stage}.png`, animations: "disabled" });
    }
    await save.click();
    await expect.poll(async () => {
      const latest = await fixtureApi(school, path, actor);
      return latest.payload.data.rows.find((item: { studentId: string }) => item.studentId === ids.omar)?.status;
    }, { timeout: 15_000 }).toBe(nextMark);
    if (stage === "before" || stage === "after") {
      await page.screenshot({ path: `${directory}/attendance-draft-persisted-${stage}.png`, animations: "disabled" });
    }
  } finally {
    await school.close();
  }
});

test("UI-T04-05 pending attendance open defers an available role exit without a duplicate sheet",async({browser,browserName})=>{
  test.setTimeout(120_000);
  const adapter=process.env.QA_V3_ATTENDANCE_PENDING_ROLE_ADAPTER;
  const context=await browser.newContext({...(!adapter?attendanceIos:browserOptionsFor(adapter)),baseURL:localOrigin,serviceWorkers:"block"});
  const school=schoolFixtures();
  let release=()=>{};
  try{
    await school.seed();
    const admin=await school.bearer("admin","admin");
    const {year,ids,command}=await setUpCalendar(school,admin);
    // Administrative membership deliberately removes teaching scope; use the
    // real supported Teacher/Guardian combination and an assigned class.
    const staff=(await fixtureApi(school,"/school/staff",{token:admin,persona:"admin"})).payload.data;
    const dual=staff.find((member:{accountId:string})=>member.accountId===ids["dual-role"]);
    expect(dual).toBeTruthy();
    const classroom=await command("/school/classes","pending-role-class",{
      yearId:year.id,code:"QA_ROLE",nameAr:"فصل اختبار الأدوار",nameDe:"QA Rollenklasse",capacity:6,
    });
    await command(`/school/classes/${classroom.id}/assignments`,"pending-role-teacher",{
      staffId:dual.id,kind:"primary",subjectId:null,from:schoolClock.startsOn,untilExclusive:schoolClock.endsExclusive,
      capabilities:["attendance.read","attendance.mark","attendance.approve"],
    });
    await command(`/school/classes/${classroom.id}/enrollments`,"pending-role-roster",{
      studentIds:[ids.revoked],from:schoolClock.startsOn,revision:classroom.revision,
    });
    const teacher=await school.bearer("dual-role","teacher");
    const session=(await fixtureApi(school,"/auth/session",{token:teacher})).payload.data;
    expect(session.personas.sort()).toEqual(["guardian","teacher"]);
    if(session.activePersona!=="teacher")await fixtureApi(school,"/auth/persona",{
      token:teacher,persona:session.activePersona,method:"POST",body:{persona:"teacher"},
    });
    const actor={token:teacher,persona:"teacher"} as const;
    const day=schoolClock.nextMonth+"-23";
    const path=`/attendance/classes/${classroom.id}/days/${day}`;
    expect((await fixtureApi(school,path,actor)).payload.data.state).toBe("unstarted");
    await context.addCookies([
      {name:"madrasty-session",value:teacher,url:localOrigin,httpOnly:true,sameSite:"Lax"},
      {name:"madrasty-csrf",value:randomUUID().replaceAll("-","").repeat(2),url:localOrigin,sameSite:"Lax"},
    ]);
    let opens=0,roleWrites=0,opened=false;
    const hold=new Promise<void>(resolve=>{release=resolve;});
    context.on("request",request=>{
      if(request.method()==="POST"&&new URL(request.url()).pathname==="/api/v1/auth/persona")roleWrites++;
    });
    await context.route(localOrigin+"/api/v1"+path+"/open",async route=>{
      if(route.request().method()==="POST"){
        opens++;
        await hold;
        if(!opened){await route.abort().catch(()=>undefined);return;}
      }
      await route.continue();
    });
    const page=await context.newPage();
    await page.goto(`/de/school/attendance?date=${day}&class=${classroom.id}`);
    if(adapter)await expect(page.locator(".school-shell")).toHaveAttribute("data-platform",adapter);
    const url=page.url();
    const account=page.getByRole("button",{name:"Profil",exact:true});
    const menu=page.getByRole("dialog",{name:"Profil",exact:true});
    const otherRole=menu.getByRole("button",{name:"Zur Ansicht für Elternteil wechseln",exact:true});
    await account.click();
    await expect(otherRole).toBeEnabled();
    await menu.getByRole("button",{name:"Schließen",exact:true}).click();
    const button=page.getByRole("button",{name:"Anwesenheitsliste öffnen",exact:true});
    await button.click();
    await expect.poll(()=>opens,{timeout:15000}).toBe(1);
    await expect(button).toBeDisabled();
    await expect(page.locator(".school-shell")).toHaveAttribute("data-screen-mode","task");
    await expect(account).toHaveCount(0);
    await expect(page.locator(".school-nav")).toBeHidden();
    mkdirSync("qa-artifacts/ui-after",{recursive:true});
    await page.screenshot({path:`qa-artifacts/ui-after/attendance-pending-${adapter??browserName}-guarded.png`});
    await expect(page).toHaveURL(url);
    await expect(page.locator(".school-shell")).toHaveAttribute("data-persona","teacher");
    expect(roleWrites,"no persona POST while the authoritative open is in flight").toBe(0);
    expect((await fixtureApi(school,"/auth/session",{token:teacher})).payload.data.activePersona).toBe("teacher");
    expect((await fixtureApi(school,path,actor)).payload.data.state).toBe("unstarted");
    const completion=page.waitForResponse(response=>new URL(response.url()).pathname==="/api/v1"+path+"/open"&&response.request().method()==="POST");
    opened=true;
    release();
    expect((await completion).ok()).toBe(true);
    await expect(page.getByRole("heading",{name:"Anwesenheitsentwurf",exact:true})).toBeVisible();
    const result=(await fixtureApi(school,path,actor)).payload.data;
    expect(result.state).toBe("open");
    expect(result.counts.unmarked).toBe(1);
    expect(opens).toBe(1);
  }finally{release();await context.close();await school.close();}
});

test("Teacher attendance keeps a full-size class selector and existing open-sheet action", async ({ page, context, browserName }) => {
  test.setTimeout(120_000);
  const school = schoolFixtures();
  try {
    await school.seed();
    await setUpCalendar(school, await school.bearer("admin", "admin"));
    const token = await school.bearer("teacher", "teacher");
    await context.addCookies([{ name: "madrasty-session", value: token, url: localOrigin, httpOnly: true, sameSite: "Lax" }]);
    // Keep this sheet independent of suites that open or approve today's attendance.
    await page.goto(`/de/school/attendance?date=${schoolClock.homeworkDue}`);
    const classes = page.getByRole("combobox", { name: "Klasse auswählen" });
    await expect(classes).toBeVisible({ timeout: 25_000 });
    await classes.selectOption({ index: 1 });
    const open = page.getByRole("button", { name: "Anwesenheitsliste öffnen" });
    await expect(open).toBeVisible({ timeout: 20_000 });
    const stage = process.env.POLISH_CAPTURE_STAGE;
    if (stage === "before" || stage === "after") {
      const directory = `qa-artifacts/parent-teacher-polish/teacher/ios-${browserName}/de/light`;
      mkdirSync(directory, { recursive: true });
      await page.screenshot({ path: `${directory}/attendance-ready-${stage}.png`, animations: "disabled" });
      await open.scrollIntoViewIfNeeded();
      await page.screenshot({ path: `${directory}/attendance-open-action-${stage}.png`, animations: "disabled" });
    }
    const secondary = page.locator(".teacher-attendance-links > a");
    const [drafts, history] = await Promise.all([secondary.first().boundingBox(), secondary.last().boundingBox()]);
    expect(drafts).not.toBeNull();expect(history).not.toBeNull();
    const separatedVertically=history!.y>=drafts!.y+drafts!.height-1||drafts!.y>=history!.y+history!.height-1;
    const separatedHorizontally=history!.x>=drafts!.x+drafts!.width-1||drafts!.x>=history!.x+history!.width-1;
    expect(separatedVertically||separatedHorizontally).toBe(true);
    for(const bounds of [drafts!,history!]){
      expect(bounds.width).toBeGreaterThanOrEqual(44);
      expect(bounds.height).toBeGreaterThanOrEqual(44);
    }
    const size=await classes.evaluate(element=>{
      const label=element.closest("label");
      if(!label)return null;
      const style=getComputedStyle(label),bounds=element.getBoundingClientRect();
      return {width:bounds.width,height:bounds.height,available:label.clientWidth-parseFloat(style.paddingLeft)-parseFloat(style.paddingRight)};
    });
    expect(size).not.toBeNull();
    expect(size!.height).toBeGreaterThanOrEqual(44);
    expect(size!.width).toBeGreaterThanOrEqual(size!.available-1);
    await secondary.first().click({trial:true});
    await secondary.last().click({trial:true});
  } finally {
    await school.close();
  }
});


test("Teacher resolves a live attendance conflict, confirms approval and restores navigation",async({page,context,browserName})=>{
  test.setTimeout(180_000);
  const school=schoolFixtures();
  try{
    await school.seed();
    const {apple,ids}=await setUpCalendar(school,await school.bearer("admin","admin"));
    const teacher=await school.bearer("teacher","teacher"),guardian=await school.bearer("guardian-ar","guardian");
    const day=schoolClock.nextMonth+"-24",path=`/attendance/classes/${apple.id}/days/${day}`;
    const actor={token:teacher,persona:"teacher" as const};
    const opened=(await fixtureApi(school,`${path}/open`,{...actor,method:"POST",key:randomUUID()})).payload.data;
    const first=opened.rows.find((row:{studentId:string})=>row.studentId===ids.ahmed);
    const second=opened.rows.find((row:{studentId:string})=>row.studentId===ids.omar);
    expect(first?.status).toBeNull();expect(second?.status).toBeNull();
    await context.addCookies([{name:"madrasty-session",value:teacher,url:localOrigin,httpOnly:true,sameSite:"Lax"},{name:"madrasty-csrf",value:randomUUID().replaceAll("-","")+randomUUID().replaceAll("-",""),url:localOrigin,sameSite:"Lax"}]);
    await page.goto(`/de/school/attendance?date=${day}&class=${apple.id}`);
    const main=page.getByRole("main"),nav=page.locator(".school-nav");
    const row=page.locator(".attendance-roster > li").filter({hasText:"MA-000001"});
    const capture=async(state:string,target:Locator)=>{
      await expect(target).toBeVisible({timeout:25_000});
      await target.scrollIntoViewIfNeeded();
      expect(await main.evaluate(el=>el.scrollWidth-el.clientWidth),state).toBeLessThanOrEqual(1);
      if(process.env.POLISH_CAPTURE_STAGE!=="after")return;
      const directory=`qa-artifacts/parent-teacher-polish/teacher/ios-${browserName}/de/light`;
      mkdirSync(directory,{recursive:true});
      await page.screenshot({path:`${directory}/${state}-after.png`,animations:"disabled"});
    };
    const firstMark=page.getByRole("combobox",{name:first.displayName,exact:true});
    const secondMark=page.getByRole("combobox",{name:second.displayName,exact:true});
    await expect(firstMark).toBeEnabled({timeout:25_000});
    await expect(secondMark).toBeEnabled();
    await firstMark.selectOption("present");await secondMark.selectOption("present");
    await fixtureApi(school,`/children/${ids.ahmed}/attendance/excuses`,{token:guardian,persona:"guardian",method:"POST",key:randomUUID(),status:201,body:{schoolDate:day,reason:"QA synthetic excuse conflict"}});
    const refresh=page.getByRole("button",{name:"Liste aktualisieren",exact:true});
    await expect(refresh).toBeEnabled();
    await refresh.click();
    const resolve=row.getByRole("button",{name:"Gespeicherten Status übernehmen",exact:true});
    await capture("attendance-conflict",resolve);
    await resolve.click();
    await expect(resolve).toHaveCount(0);
    await expect(secondMark).toHaveValue("present");
    await page.getByRole("button",{name:"Entwurf speichern",exact:true}).click();
    await expect.poll(async()=>(await fixtureApi(school,path,actor)).payload.data.rows.find((entry:{studentId:string})=>entry.studentId===ids.omar)?.status,{timeout:25_000}).toBe("present");
    const after=(await fixtureApi(school,path,actor)).payload.data;
    expect(after.rows.find((entry:{studentId:string})=>entry.studentId===ids.ahmed)?.status).toBe("absent_excused");
    await row.getByRole("button",{name:"Eintrag ansehen",exact:true}).click();
    await expect(row.getByText("QA synthetic excuse conflict",{exact:true})).toBeVisible({timeout:25_000});
    await row.getByRole("radio",{name:"Verspätet eingetroffen",exact:true}).check();
    await row.getByRole("button",{name:"Tatsächliche Ankunft bestätigen",exact:true}).click();
    const arrival=row.getByRole("button",{name:"Tatsächliche Ankunft erfassen",exact:true});
    await expect(page.locator(".teacher-attendance-sheet")).toHaveAttribute("data-approval-ready","true");
    await expect(page.locator(".attendance-save-actions")).toBeHidden();
    await capture("attendance-arrival-review",arrival);
    await expect(page.locator(".school-shell")).toHaveAttribute("data-screen-mode","task");
    await expect(nav).toBeHidden();
    await arrival.click({trial:true});
    await arrival.click();
    await expect.poll(async()=>(await fixtureApi(school,path,actor)).payload.data.rows.find((entry:{studentId:string})=>entry.studentId===ids.ahmed)?.status,{timeout:25_000}).toBe("late");
    const approve=page.getByRole("button",{name:"Anwesenheit freigeben",exact:true});
    await expect(approve).toBeEnabled({timeout:25_000});
    await approve.click();
    const confirm=page.getByRole("button",{name:"Endgültige Anwesenheit bestätigen",exact:true});
    await capture("attendance-approval-review",confirm);
    await expect(page.locator(".attendance-save-actions")).toBeHidden();
    await expect(page.locator(".school-shell")).toHaveAttribute("data-screen-mode","task");
    await expect(nav).toBeHidden();
    await expect(approve).toHaveCount(0);
    await expect.poll(async()=>{
      const [action,viewport]=await Promise.all([confirm.boundingBox(),main.boundingBox()]);
      return !!action&&!!viewport&&action.y>=viewport.y-1&&action.y+action.height<=viewport.y+viewport.height+1;
    }).toBe(true);
    await confirm.click({trial:true});
    expect((await fixtureApi(school,path,actor)).payload.data.state).toBe("open");
    await confirm.click();
    const approved=page.getByRole("heading",{name:"Liste bestätigt",exact:true});
    await capture("attendance-approved",approved);
    expect((await fixtureApi(school,path,actor)).payload.data.state).toBe("approved");
    await expect(nav).toBeVisible();
    await nav.getByRole("link",{name:"Kalender"}).click({trial:true});
  }finally{await school.close();}
});

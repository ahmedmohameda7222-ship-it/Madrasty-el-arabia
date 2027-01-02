import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { expect, test, type Page, type Locator } from "@playwright/test";
import { setUpCalendar } from "../fixtures/calendar";
import { schoolClock as clock } from "../fixtures/clock";
import { schoolFixtures } from "../fixtures/school";
import { fixtureApi } from "../support/api";
import { localOrigin, performanceProduction } from "../support/target";

import {editorBrowserOptions,editorPlatform} from "../support/editor-platform";

test.use({...editorBrowserOptions,...(process.env.QA_V3_GRADE_BUSY_COMPILED==="1"?{serviceWorkers:"block" as const}:{})});

test("Teacher can open a homework roster and save zero without grading the second pupil", async ({ page, context, browserName }) => {
  test.setTimeout(120_000);
  const school = schoolFixtures();
  const holdGrade=process.env.QA_V3_GRADE_PENDING_BACK==="1";
  let releaseGrade=()=>{};
  let gradeWrites=0;
  try {
    await school.seed();
    const { offering, ids } = await setUpCalendar(school, await school.bearer("admin", "admin"));
    const token = await school.bearer("teacher", "teacher");
    const title = "QA mobile grading " + randomUUID().slice(0, 8);
    const work = (await fixtureApi(school, "/academics/homework", {
      token, persona: "teacher", method: "POST", key: randomUUID(), status: 201,
      body: { offeringId: offering.offeringId, title, instructions: "QA mobile grading", lessonId: null, issuedOn: clock.day, dueOn: clock.homeworkDue },
    })).payload.data;
    await context.addCookies([
      { name: performanceProduction?"__Host-madrasty-session":"madrasty-session", value: token, url: localOrigin, httpOnly: true, secure:performanceProduction, sameSite: "Lax" },
      { name: performanceProduction?"__Host-madrasty-csrf":"madrasty-csrf", value: randomUUID().replaceAll("-", "") + randomUUID().replaceAll("-", ""), url: localOrigin, secure:performanceProduction, sameSite: "Lax" },
    ]);
    const detailPath=`/de/school/more/homework?work=${work.id}`;
    const exactRoster=()=>page.locator("[data-homework-detail]").locator(`a[href="/de/school/more/homework?mode=roster&work=${work.id}"]`);
    await page.goto(detailPath);
    await expect(page.locator("[data-homework-detail]").getByRole("heading",{name:title,exact:true})).toBeVisible({timeout:25_000});
    await exactRoster().click();
    await expect(page).toHaveURL(url=>url.searchParams.get("mode")==="roster"&&url.searchParams.get("work")===work.id);
    const scores = page.getByRole("textbox", { name: /Punkte von 20/ });
    await expect(scores).toHaveCount(2, { timeout: 25_000 });
    if(editorPlatform)await expect(page.locator(".school-shell")).toHaveAttribute("data-platform",editorPlatform);
    const pupilRow=page.locator(".teacher-gradebook-entry").filter({hasText:"MA-000001"});
    const name=await pupilRow.locator(".teacher-gradebook-pupil").boundingBox();
    const rowBounds=await pupilRow.boundingBox();
    // Mobile's full-width pupil identity is not the desktop split row contract.
    if(editorPlatform!=="web")expect(name!.width,"long pupil name has the full row").toBeGreaterThanOrEqual(rowBounds!.width-1);
    else expect(name!.width,"desktop pupil identity remains visible in its row").toBeGreaterThan(0);
    const scoreEnds=await scores.evaluateAll(nodes=>nodes.map(node=>Math.round(node.getBoundingClientRect().right)));
    expect(new Set(scoreEnds).size,"score fields share a trailing rail").toBe(1);
    const stage = process.env.POLISH_CAPTURE_STAGE;
    if (stage === "before" || stage === "after") {
      const directory = `qa-artifacts/parent-teacher-polish/teacher/ios-${browserName}/de/light`;
      mkdirSync(directory, { recursive: true });
      await page.screenshot({ path: `${directory}/grading-roster-${stage}.png`, animations: "disabled" });
    }
    const first = page.locator("li").filter({ hasText: "MA-000001" }).getByRole("textbox", { name: /Punkte von 20/ });
    expect((await first.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    // The responsive shell retains header and content copies. Only one
    // should be user-presented; role filtering excludes the hidden copy.
    const rosterBack=page.getByRole("button").and(page.locator('button[data-academic-back="homework"]')).or(
      page.getByRole("button",{name:"Zurück zur Übersicht",exact:true}));
    const discardDialog=page.getByRole("alertdialog",{name:"Ungespeicherte Änderungen verwerfen?",exact:true});
    async function answerDiscard(keep:boolean){
      await expect(discardDialog).toBeVisible();
      const safe=discardDialog.getByRole("button",{name:"Weiter bearbeiten",exact:true});
      await expect(safe).toBeFocused();
      await (keep?safe:discardDialog.getByRole("button",{name:"Änderungen verwerfen",exact:true})).click();
      await expect(discardDialog).toBeHidden();
    }
    if(process.env.QA_V3_GRADE_DIRTY_HISTORY==="1"){
      const rosterPath=`/academics/homework/${work.id}/grades`;
      const read=async()=> (await fixtureApi(school,rosterPath,{token,persona:"teacher"})).payload.data;
      const before=await read();
      const entryUrl=page.url();
      expect(new URL(entryUrl).searchParams.get("work")).toBe(work.id);
      let writes=0;
      page.on("request",request=>{
        if(request.method()!=="GET"&&new URL(request.url()).pathname.startsWith("/api/v1"+rosterPath))writes++;
      });
      await first.fill("7");
      await expect(page.locator(".school-shell")).toHaveAttribute("data-screen-mode","task");
      await expect(page.locator(".school-nav")).toBeHidden();
      await expect(page.getByRole("button",{name:"Profil",exact:true})).toHaveCount(0);
      await page.evaluate(()=>window.setTimeout(()=>window.history.back(),0));
      await answerDiscard(true);
      await expect(page).toHaveURL(entryUrl);
      await expect(first).toHaveValue("7");
      await expect(first).toBeFocused();
      expect(await read()).toEqual(before);
      mkdirSync("qa-artifacts/ui-after",{recursive:true});
      await page.screenshot({path:`qa-artifacts/ui-after/grade-dirty-history-${editorPlatform}.png`,animations:"disabled"});
      await rosterBack.click();
      await answerDiscard(false);
      await expect(exactRoster()).toBeVisible();
      await expect(page).toHaveURL(url=>url.searchParams.get("work")===work.id&&!url.searchParams.has("mode"));
      expect(await read()).toEqual(before);
      expect(writes).toBe(0);
      return;
    }
    if(process.env.QA_V3_GRADE_PENDING_INDIVIDUAL==="1"){
      const rosterPath=`/academics/homework/${work.id}/grades`;
      const read=async()=> (await fixtureApi(school,rosterPath,{token,persona:"teacher"})).payload.data;
      const before=await read();
      const requestPath="/api/v1"+rosterPath+"/"+ids.ahmed;
      const hold=new Promise<void>(resolve=>{releaseGrade=resolve;});
      let observeIndividual=()=>{};
      const intercepted=new Promise<void>(resolve=>{observeIndividual=resolve;});
      await context.route(localOrigin+requestPath,async route=>{
        if(route.request().method()==="PATCH"){gradeWrites++;observeIndividual();await hold;}
        await route.continue();
      });
      const opened=page.url();
      const staged="Synthetic feedback while the authorized write waits";
      const individual=page.locator(".teacher-gradebook ul.group-list > li").filter({hasText:"MA-000001"});
      const opener=individual.locator(`#grade-individual-${ids.ahmed}`);
      const back=rosterBack;
      await expect(opener).toHaveAccessibleName(/^Einzelbewertung · /);
      await opener.click({timeout:25_000});
      const editor=page.locator(".teacher-gradebook > form").filter({has:page.getByText("MA-000001",{exact:true})});
      const feedback=editor.getByRole("textbox",{name:"Rückmeldung",exact:true});
      await feedback.fill(staged);
      const started=page.waitForRequest(request=>new URL(request.url()).pathname===requestPath&&request.method()==="PATCH");
      await editor.getByRole("button",{name:"Speichern",exact:true}).click();
      await started;
      await intercepted;
      expect(gradeWrites).toBe(1);
      await expect(editor.getByRole("button",{name:"Abbrechen",exact:true})).toBeDisabled();
      await expect(back).toHaveCount(1);
      await back.click();
      await expect(page).toHaveURL(opened);
      await expect(page.getByRole("link",{name:"Aufgabe ansehen",exact:true})).toHaveCount(0);
      await expect(feedback).toHaveValue(staged);
      expect(await read()).toEqual(before);
      expect(gradeWrites).toBe(1);
      mkdirSync("qa-artifacts/ui-after",{recursive:true});
      await page.screenshot({path:`qa-artifacts/ui-after/grade-individual-save-held-${editorPlatform==="web"?"desktop":editorPlatform}.png`,animations:"disabled"});
      const completed=page.waitForResponse(response=>new URL(response.url()).pathname===requestPath&&response.request().method()==="PATCH");
      releaseGrade();
      expect((await completed).ok()).toBe(true);
      await expect(feedback).toHaveCount(0);
      await expect(individual.getByText(staged,{exact:true})).toBeVisible();
      const after=await read();
      expect(after.find((row:{studentId:string})=>row.studentId===ids.ahmed)).toMatchObject({feedback:staged,score:null});
      expect(after.find((row:{studentId:string})=>row.studentId===ids.omar)).toEqual(before.find((row:{studentId:string})=>row.studentId===ids.omar));
      await back.click();
      await expect(exactRoster()).toBeVisible();
      expect(gradeWrites).toBe(1);
      return;
    }
    if(process.env.QA_V3_GRADE_DIRTY_BACK==="1"){
      const rosterUrl=page.url();
      const back=rosterBack;
      const gradePath=`/api/v1/academics/homework/${work.id}/grades`;
      let writes=0;
      page.on("request",request=>{
        const path=new URL(request.url()).pathname;
        if(request.method()!=="GET"&&path.startsWith(gradePath))writes++;
      });
      await first.fill("7");
      for(const keep of [true,false]){
        await back.focus();
        await back.click();
        await answerDiscard(keep);
        if(keep){
          await expect(page).toHaveURL(rosterUrl);
          await expect(first).toHaveValue("7");
          await expect(back).toBeFocused();
          mkdirSync("qa-artifacts/ui-after",{recursive:true});
          await page.screenshot({path:`qa-artifacts/ui-after/grade-dirty-${browserName}-kept.png`});
        }
      }
      const reopen=exactRoster();
      await expect(reopen).toBeVisible();
      expect(writes).toBe(0);
      const unchanged=(await fixtureApi(school,`/academics/homework/${work.id}/grades`,{token})).payload.data;
      expect(unchanged.find((row:{studentId:string})=>row.studentId===ids.ahmed)?.score).toBeNull();
      expect(unchanged.find((row:{studentId:string})=>row.studentId===ids.omar)?.score).toBeNull();
      await reopen.click();
      await expect(first).toHaveValue("");
      if(process.env.QA_V3_INDIVIDUAL_DIRTY==="1"){
        const feedback="Keep this synthetic individual feedback";
        await page.locator(`#grade-individual-${ids.ahmed}`).click();
        const editable=page.locator(".teacher-gradebook > form").getByRole("textbox",{name:"Rückmeldung",exact:true});
        await editable.fill(feedback);
        for(const keep of [true,false]){
          await back.click();
          await answerDiscard(keep);
          if(keep){
            await expect(page).toHaveURL(rosterUrl);
            await expect(editable).toHaveValue(feedback);
            await expect(back).toBeFocused();
          }
        }
        await expect(reopen).toBeVisible();
        const result=(await fixtureApi(school,`/academics/homework/${work.id}/grades`,{token})).payload.data;
        expect(result.find((row:{studentId:string})=>row.studentId===ids.ahmed)?.feedback).toBeNull();
        expect(writes).toBe(0);
        await reopen.click();
        await expect(first).toHaveValue("");
        await expect(editable).toHaveCount(0);
      }
    }
    await first.fill("0");
    const save = page.getByRole("button", { name: /Ausgewählte Punkte speichern.*1/ });
    await expect(save).toBeEnabled();
    if (stage === "before" || stage === "after") {
      const directory = `qa-artifacts/parent-teacher-polish/teacher/ios-${browserName}/de/light`;
      await expect(first).toBeFocused();
      await page.screenshot({ path: `${directory}/grading-focused-score-${stage}.png`, animations: "disabled" });
      await save.scrollIntoViewIfNeeded();
      await page.screenshot({ path: `${directory}/grading-save-ready-${stage}.png`, animations: "disabled" });
    }
    const rosterPath=`/academics/homework/${work.id}/grades`;
    if(holdGrade){
      const read=async()=> (await fixtureApi(school,rosterPath,{token,persona:"teacher"})).payload.data;
      const before=await read();
      const requestPath="/api/v1"+rosterPath+"/bulk";
      const hold=new Promise<void>(resolve=>{releaseGrade=resolve;});
      let observeRealGrade=()=>{};
      const intercepted=new Promise<void>(resolve=>{observeRealGrade=resolve;});
      await context.route(localOrigin+requestPath,async route=>{
        if(route.request().method()==="POST"){gradeWrites++;observeRealGrade();await hold;}
        await route.continue();
      });
      const opened=page.url();
      const started=page.waitForRequest(request=>new URL(request.url()).pathname===requestPath&&request.method()==="POST");
      await save.click();
      await started;
      await intercepted;
      expect(gradeWrites).toBe(1);
      const pendingAtFirstClick=await save.isDisabled();
      await page.evaluate(()=>Reflect.set(window,"__qaExpectedGradeDocument",true));
      await rosterBack.click();
      try{
        await expect(page).toHaveURL(opened);
        await page.getByRole("link",{name:"Aufgabe ansehen",exact:true}).click();
        await expect(page).toHaveURL(opened);
        await expect(first).toHaveValue("0");
        expect(await page.evaluate(()=>Reflect.get(window,"__qaExpectedGradeDocument"))).toBe(true);
      }catch(error){
        console.error("GRADE_BUSY_EXIT",{
          initialSaveAlreadyDisabled:pendingAtFirstClick,
          stayedOnOriginalRoute:page.url()===opened,
          sameDocument:await page.evaluate(()=>Reflect.get(window,"__qaExpectedGradeDocument")===true).catch(()=>false),
          interceptedWrites:gradeWrites,
        });
        throw error;
      }
      expect(await read()).toEqual(before);
      expect(gradeWrites).toBe(1);
      mkdirSync("qa-artifacts/ui-after",{recursive:true});
      await page.screenshot({path:`qa-artifacts/ui-after/grade-save-held-${editorPlatform==="web"?"desktop":editorPlatform}.png`,animations:"disabled"});
      const completed=page.waitForResponse(response=>new URL(response.url()).pathname===requestPath&&response.request().method()==="POST");
      releaseGrade();
      expect((await completed).ok()).toBe(true);
    }else await save.click();
    await expect(page.getByRole("status").filter({ hasText: "Bewertung gespeichert." })).toBeVisible({ timeout: 20_000 });
    const roster = (await fixtureApi(school,rosterPath,{token})).payload.data;
    expect(roster.find((row: { studentId: string }) => row.studentId === ids.ahmed)?.score).toBe(0);
    expect(roster.find((row: { studentId: string }) => row.studentId === ids.omar)?.score).toBeNull();
    const family={token:await school.bearer("guardian-ar","guardian"),persona:"guardian" as const};
    for(const [child,score] of [[ids.ahmed,0],[ids.omar,null]] as const)expect((await fixtureApi(school,`/academics/homework/${work.id}?childId=${child}`,family)).payload.data.score).toBe(score);
    if (stage === "before" || stage === "after") {
      await page.getByRole("status").filter({ hasText: "Bewertung gespeichert." }).scrollIntoViewIfNeeded();
      await page.screenshot({ path: `qa-artifacts/parent-teacher-polish/teacher/ios-${browserName}/de/light/grading-saved-${stage}.png`, animations: "disabled" });
    }
    await rosterBack.click();
    await expect(exactRoster()).toBeVisible();
    if(holdGrade)expect(gradeWrites).toBe(1);
  } finally {
    releaseGrade();
    await school.close();
  }
});

test("Teacher iPhone homework and grading show one operable class picker", async ({ context }) => {
  test.setTimeout(120_000);
  const school = schoolFixtures();
  try {
    await school.seed();
    await setUpCalendar(school, await school.bearer("admin", "admin"));
    await context.addCookies([{ name: performanceProduction?"__Host-madrasty-session":"madrasty-session", value: await school.bearer("teacher", "teacher"), url: localOrigin,secure:performanceProduction, httpOnly: true, sameSite: "Lax" }]);
    for (const [locale, route, label] of [
      ["ar", "homework?mode=corrections", "الفصل"], ["ar", "homework", "المادة والفصل والسنة"],
      ["de", "homework?mode=corrections", "Klasse"], ["de", "homework", "Fach, Klasse und Schuljahr"],
    ]) {
      const page = await context.newPage();
      try {
        await page.setViewportSize({ width: 320, height: 700 });
        await page.goto(`/${locale}/school/more/${route}`);
        const select = page.getByRole("combobox", { name: label, exact: true });
        await expect(select).toBeVisible({ timeout: 25_000 });
        await expect(select).toHaveCSS("opacity", "0");
        const value = select.locator("xpath=following-sibling::*");
        await expect(value).toBeVisible();
        expect((await select.boundingBox())!.height).toBeGreaterThanOrEqual(44);
        await select.click({ trial: true });
        if (route.includes("mode=corrections")) {
          const classroom = await select.locator("option").nth(1).getAttribute("value");
          expect(classroom).toBeTruthy();
          await select.selectOption(classroom!);
          await expect(page).toHaveURL(new RegExp(`class=${classroom}`));
          await expect(value).toContainText("QA_A");
        }
      } finally {
        await page.close();
      }
    }
  } finally {
    await school.close();
  }
});

test("Teacher offering selectors show the selected context at 320px", async ({ browser,context }) => {
  test.setTimeout(120_000);
  const school = schoolFixtures();
  try {
    await school.seed();
    const admin=await school.bearer("admin","admin");
    const {apple,berry,offering,ids,command}=await setUpCalendar(school,admin);
    const staff=(await fixtureApi(school,"/school/staff",{token:admin,persona:"admin"})).payload.data as {id:string;accountId:string}[];
    const teacher=staff.find(member=>member.accountId===ids.teacher);
    const foreignTeacher=staff.find(member=>member.accountId===ids["teacher-other"]);
    expect(teacher).toBeDefined();
    expect(foreignTeacher).toBeDefined();
    const subjects=(await fixtureApi(school,"/school/subjects",{token:admin,persona:"admin"})).payload.data as {id:string;code:string;archived?:boolean}[];
    const alternateSubject=subjects.find(subject=>subject.code!=="FIQH"&&!subject.archived);
    expect(alternateSubject).toBeDefined();
    const capabilities=["academics.plan","academics.log","academics.grade","academics.publish"];
    const assign=(classId:string,staffId:string,key:string)=>command(`/school/classes/${classId}/assignments`,key,{
      staffId,kind:"subject",subjectId:alternateSubject!.id,from:clock.startsOn,untilExclusive:clock.endsExclusive,capabilities,
    });
    const allowed=await assign(apple.id,teacher!.id,"scope-allowed");
    const denied=await assign(berry.id,foreignTeacher!.id,"scope-denied");
    expect(typeof offering.offeringId).toBe("string");
    expect(typeof allowed.offeringId).toBe("string");
    expect(typeof denied.offeringId).toBe("string");
    const token = await school.bearer("teacher", "teacher");
    const foreignToken=await school.bearer("teacher-other","teacher");
    const authorized=(await fixtureApi(school,"/academics/offerings",{token,persona:"teacher"})).payload.data as {id:string;canLog:boolean}[];
    const foreign=(await fixtureApi(school,"/academics/offerings",{token:foreignToken,persona:"teacher"})).payload.data as {id:string;canLog:boolean}[];
    expect(authorized.filter(option=>option.canLog).map(option=>option.id).sort()).toEqual([offering.offeringId,allowed.offeringId].sort());
    expect(foreign.some(option=>option.id===denied.offeringId&&option.canLog)).toBe(true);
    const variants=process.env.QA_V3_TEACHER_SCOPE_PROFILES==="1"?[
      {adapter:"android",width:320,height:700,userAgent:"Mozilla/5.0 (Linux; Android 15; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Mobile Safari/537.36"},
      {adapter:"web",width:1280,height:900,userAgent:undefined},
    ]:[{adapter:"ios",width:320,height:700,userAgent:undefined}];
    for(const device of variants){
      const ctx=device.adapter==="ios"?context:await browser.newContext({
        baseURL:localOrigin,viewport:{width:device.width,height:device.height},userAgent:device.userAgent,
        isMobile:device.adapter==="android",hasTouch:device.adapter==="android",locale:"de-DE",colorScheme:"light",
      });
      try{
        await ctx.addCookies([{ name:performanceProduction?"__Host-madrasty-session":"madrasty-session",value:token,url:localOrigin,secure:performanceProduction,httpOnly:true,sameSite:"Lax" }]);
        for (const [route, label] of [["academics", "Fach, Klasse und Schuljahr"], ["curriculum", "Klasse und Schuljahr"]]) {
          const page = await ctx.newPage();
          await page.setViewportSize({width:device.width,height:device.height});
          try {
            await page.goto(`/de/school/more/${route}?legacy=1`);
            await expect(page.locator(".school-shell")).toHaveAttribute("data-platform",device.adapter);
            const select = page.getByRole("combobox", { name: label, exact: true });
            await expect(select).toBeVisible({ timeout: 25_000 });
            async function expectRenderedSelection(){
              const selected=await select.locator("option:checked").textContent();
              expect(selected?.trim(),"selected scope label is not empty").toBeTruthy();
              const fullValue=select.locator("xpath=following-sibling::*").filter({hasText:selected??""});
              if(device.adapter==="web"){
                // At desktop the product deliberately exposes the browser-native
                // select and hides the compact mobile mirror. Keep this fallback.
                await expect(select).toHaveCSS("opacity","1");
                await expect(fullValue).toBeHidden();
                const fits=await select.evaluate(element=>{
                  const field=element as HTMLSelectElement, style=getComputedStyle(field);
                  const text=field.selectedOptions[0].textContent??"";
                  const context=document.createElement("canvas").getContext("2d")!;
                  context.font=style.fontWeight+" "+style.fontSize+" "+style.fontFamily;
                  return context.measureText(text).width<=field.clientWidth-parseFloat(style.paddingInlineStart)-parseFloat(style.paddingInlineEnd)-18;
                });
                expect(fits,"native desktop scope label stays visible inside its control").toBe(true);
              }else{
                await expect(fullValue).toBeVisible();
                expect(await fullValue.evaluate(el=>el.scrollWidth-el.clientWidth)).toBeLessThanOrEqual(1);
              }
              expect((await select.boundingBox())!.height).toBeGreaterThanOrEqual(device.adapter==="web"?52:44);
            }
            await expectRenderedSelection();
            if(route==="academics"){
              const optionIds=await select.locator("option").evaluateAll(options=>options.map(option=>(option as HTMLOptionElement).value));
              expect([...optionIds].sort()).toEqual([offering.offeringId,allowed.offeringId].sort());
              expect(optionIds).not.toContain(denied.offeringId);
              const initial=await select.inputValue();
              const replacement=optionIds.find(id=>id!==initial)!;
              expect(replacement).toBeTruthy();
              const existing=await select.locator("option:checked").textContent();
              if(device.adapter!=="ios"){
                mkdirSync("qa-artifacts/ui-after",{recursive:true});
                await page.screenshot({path:`qa-artifacts/ui-after/teacher-scope-${device.adapter}-initial.png`,animations:"disabled"});
              }
              await select.evaluate(field=>{
                field.setAttribute("data-qa-scope-changes","0");
                field.addEventListener("change",()=>field.setAttribute("data-qa-scope-changes",String(Number(field.getAttribute("data-qa-scope-changes"))+1)));
              });
              const nextResponse=page.waitForResponse(response=>{
                const url=new URL(response.url());
                return url.origin===localOrigin&&url.pathname==="/api/v1/academics/teaching-log"&&url.searchParams.get("offeringId")===replacement&&response.request().method()==="GET";
              });
              await select.selectOption(replacement);
              const response=await nextResponse;
              expect(response.status()).toBe(200);
              await expect(select).toHaveValue(replacement);
              await expect(select).toHaveAttribute("data-qa-scope-changes","1");
              const changed=await select.locator("option:checked").textContent();
              expect(changed).not.toBe(existing);
              await expectRenderedSelection();
              if(device.adapter!=="ios")await page.screenshot({path:`qa-artifacts/ui-after/teacher-scope-${device.adapter}-switched.png`,animations:"disabled"});
            }
            const layout = await page.getByRole("main").evaluate(element => {
              const box = element.getBoundingClientRect();
              return { overflow: element.scrollWidth - element.clientWidth, offenders: Array.from(element.querySelectorAll("*")).filter(node => { const r = node.getBoundingClientRect(); return r.width > 0 && (r.right > box.right + 1 || r.left < box.left - 1); }).slice(0, 12).map(node => ({ tag: node.tagName, className: node.getAttribute("class"), text: node.textContent?.slice(0, 80) })) };
            });
            expect(layout.overflow, `${route} overflows at ${device.width}px: ${JSON.stringify(layout.offenders)}`).toBeLessThanOrEqual(1);
          } finally {
            await page.close();
          }
        }
      }finally{if(device.adapter!=="ios")await ctx.close();}
    }
  } finally {
    await school.close();
  }
});


// Current-head authenticated visual evidence, using only the isolated school fixture.
// Capture a visible, settled target rather than counting a loading screen as evidence.
async function expectReadablePublishAction(button:Locator) {
  await expect(button).toBeEnabled();
  const palette=await button.evaluate(el=>{
    const token=document.createElement("span");
    token.style.backgroundColor="var(--primary)";
    token.style.color="var(--on-primary)";
    el.appendChild(token);
    const expected=getComputedStyle(token);
    const actual=getComputedStyle(el);
    const result={actual:[actual.backgroundColor,actual.color],expected:[expected.backgroundColor,expected.color]};
    token.remove();
    return result;
  });
  expect(palette.actual,"publication confirmation must retain its primary foreground and background").toEqual(palette.expected);
  expect(palette.actual[0],"foreground and background cannot be identical").not.toBe(palette.actual[1]);
  expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(44);
}

async function warmGuardianAcademicRoute(context:import("@playwright/test").BrowserContext,path:string,apiPath:string){
  for(const target of [path,apiPath]){
    const response=await context.request.get(localOrigin+target,{maxRedirects:0});
    try{expect(response.status(),target).toBe(200);}finally{await response.dispose();}
  }
}
async function captureAcademicState(page:Page, browserName:string, role:"teacher"|"guardian", locale:"de"|"ar", theme:"light"|"dark", state:string, target:Locator) {
  await expect(target).toBeVisible({timeout:25_000});
  await expect(page.getByRole("main").locator("[data-async-state=loading]")).toHaveCount(0,{timeout:25_000});
  await target.scrollIntoViewIfNeeded();
  expect(await page.getByRole("main").evaluate(el=>el.scrollWidth-el.clientWidth),state).toBeLessThanOrEqual(1);
  if(process.env.POLISH_CAPTURE_STAGE!=="after")return;
  const directory=`qa-artifacts/parent-teacher-polish/${role}/ios-${browserName}/${locale}/${theme}`;
  mkdirSync(directory,{recursive:true});
  await page.screenshot({path:`${directory}/${state}-after.png`,animations:"disabled"});
}

test("Teacher exam editing and reviewed publication remain separate from Parent result visibility",async({page,context,browserName})=>{
  test.setTimeout(180_000);
  const school=schoolFixtures();
  try{
    await school.seed();
    const admin=await school.bearer("admin","admin");
    const {offering,ids,year,room,command}=await setUpCalendar(school,admin);
    const teacher=await school.bearer("teacher","teacher"),parent=await school.bearer("guardian-ar","guardian");
    const title="QA oral exam "+randomUUID().slice(0,8),updatedTitle=title+" updated";
    const created=(await fixtureApi(school,"/academics/exams",{token:teacher,persona:"teacher",method:"POST",key:randomUUID(),status:201,body:{offeringId:offering.offeringId,date:clock.day,time:"11:00",kind:"oral",title,maxScore:25}})).payload.data;
    const root=`/academics/exams/${created.id}`,family=`${root}?childId=${ids.ahmed}`;
    await context.addCookies([{name:performanceProduction?"__Host-madrasty-session":"madrasty-session",value:teacher,url:localOrigin,secure:performanceProduction,httpOnly:true,sameSite:"Lax"},{name:performanceProduction?"__Host-madrasty-csrf":"madrasty-csrf",value:randomUUID().replaceAll("-","")+randomUUID().replaceAll("-",""),url:localOrigin,secure:performanceProduction,sameSite:"Lax"}]);
    // Atomic new exam flow: exact eligible occurrence, auto-selected real room/time,
    // no server-side exam until the explicit final confirmation.
    const date=clock.holiday,weekday=new Date(date+"T12:00:00Z").getUTCDay()||7;
    const slot={assignmentId:offering.id,roomId:room.id,weekday,start:600,end:660,from:clock.startsOn,untilExclusive:clock.endsExclusive};
    const preview=(await fixtureApi(school,"/school/timetable/preview",{token:admin,persona:"admin",method:"POST",body:{yearId:year.id,slots:[slot]}})).payload.data;
    expect(preview.canSave).toBe(true);
    const savedSlot=await command("/school/timetable","teacher-exam-ui-slot",{yearId:year.id,yearRevision:preview.yearRevision,slots:preview.entries.map((entry:{slot:unknown})=>entry.slot)});
    const options=(await fixtureApi(school,`/academics/exams/schedule-options?offeringId=${offering.offeringId}`,{token:teacher,persona:"teacher"})).payload.data;
    expect(options.occurrences).toContainEqual({slotId:savedSlot.ids[0],date,time:"10:00",room:{id:room.id,code:"QA_ROOM",nameAr:"قاعة اختبار",nameDe:"QA-Raum"}});
    const atomicTitle="QA atomic exam "+randomUUID().slice(0,8);
    await page.goto("/de/school/more/exams");
    await page.getByRole("button",{name:"+ Prüfung",exact:true}).click();
    const createForm=page.locator("[data-teacher-exam-create]");
    await createForm.getByLabel("Prüfungstitel",{exact:true}).fill(atomicTitle);
    await createForm.getByLabel("Unterrichtstag",{exact:true}).selectOption(date);
    await expect(createForm.getByLabel("Unterrichtsstunde",{exact:true})).toHaveValue(`${savedSlot.ids[0]}/${date}`);
    await createForm.getByLabel("Höchstpunktzahl",{exact:true}).fill("25");
    await createForm.getByRole("button",{name:"Termin veröffentlichen",exact:true}).click();
    await expect(createForm.locator("[data-exam-create-review]")).toContainText("QA_ROOM");
    const before=(await fixtureApi(school,`/academics/exams?offeringId=${offering.offeringId}&limit=25`,{token:teacher,persona:"teacher"})).payload.data;
    expect(before.some((row:{title:string})=>row.title===atomicTitle)).toBe(false);
    const publishRequest=page.waitForResponse(r=>r.request().method()==="POST"&&new URL(r.url()).pathname==="/api/v1/academics/exams/publish");
    await createForm.getByRole("button",{name:"Veröffentlichung bestätigen",exact:true}).click();
    const response=await publishRequest;
    expect(response.status()).toBe(201);
    const published=(await response.json()).data;
    expect(response.request().postDataJSON()).toMatchObject({offeringId:offering.offeringId,slotId:savedSlot.ids[0],date,time:"10:00",roomId:room.id,title:atomicTitle,maxScore:25});
    await expect(page.getByRole("heading",{name:atomicTitle,exact:true})).toBeVisible({timeout:25_000});
    const visible=(await fixtureApi(school,`/academics/exams/${published.id}?childId=${ids.ahmed}`,{token:parent,persona:"guardian"})).payload.data;
    expect(visible.announcementId).toBe(published.announcementId);
    expect(visible.announcedRoom.id).toBe(room.id);
    await page.goto(`/de/school/more/exams?exam=${created.id}`);
    await expect(page.getByRole("heading",{name:title,exact:true})).toBeVisible({timeout:25_000});
    await page.getByRole("button",{name:"Termin veröffentlichen",exact:true}).click();
    const editor=page.getByRole("textbox",{name:"Prüfungstitel",exact:true});
    await editor.fill(updatedTitle);
    await captureAcademicState(page,browserName,"teacher","de","light","exam-edit",editor);
    const legacyEditor=page.locator("[data-teacher-exam-create]");
    await legacyEditor.getByRole("button",{name:"Termin veröffentlichen",exact:true}).click();
    const announce=legacyEditor.getByRole("button",{name:"Veröffentlichung bestätigen",exact:true});
    await expectReadablePublishAction(announce);
    await captureAcademicState(page,browserName,"teacher","de","light","exam-announcement-review",announce);
    await fixtureApi(school,family,{token:parent,status:404});
    const beforeLegacy=(await fixtureApi(school,root,{token:teacher,persona:"teacher"})).payload.data;
    expect(beforeLegacy.title).toBe(title);
    const editPublish=page.waitForResponse(r=>r.request().method()==="PATCH"&&new URL(r.url()).pathname===`/api/v1${root}/publish`);
    await announce.click();
    expect((await editPublish).status()).toBe(200);
    await expect(page.getByRole("heading",{name:updatedTitle,exact:true})).toBeVisible({timeout:25_000});
    await expect(page.getByRole("status").filter({hasText:"Termin veröffentlicht."})).toBeVisible({timeout:25_000});
    await page.getByRole("button",{name:"Prüfungspunkte",exact:true}).click();
    const pupil=page.locator(".teacher-academic-work .group-list > li").filter({hasText:"MA-000001"});
    const mark=pupil.getByRole("button",{name:"Punktzahl erfassen",exact:true});
    await expect(mark).toBeVisible({timeout:25_000});
    const pupilName=(await pupil.locator("strong bdi").first().innerText()).trim();
    expect(pupilName).not.toBe("");
    await mark.click();
    const markEditor=page.locator("form").filter({has:page.getByRole("heading",{level:4,name:"Punktzahl erfassen · "+pupilName,exact:true})});
    const input=markEditor.locator('input[inputmode=decimal]');
    await expect(input).toBeEditable();
    await input.fill("0");
    await captureAcademicState(page,browserName,"teacher","de","light","exam-mark-editor",input);
    await markEditor.getByRole("button",{name:"Speichern",exact:true}).click();
    await expect(page.getByRole("status").filter({hasText:"Punktzahl gespeichert."})).toBeVisible({timeout:25_000});
    expect((await fixtureApi(school,family,{token:parent})).payload.data.resultScore).toBeNull();
    await pupil.getByRole("checkbox",{name:"Für Veröffentlichung auswählen · "+pupilName,exact:true}).check();
    await page.getByRole("button",{name:/Ausgewählte Ergebnisse prüfen/}).click();
    const publish=page.getByRole("button",{name:"Ergebnisse veröffentlichen",exact:true});
    await expectReadablePublishAction(publish);
    await captureAcademicState(page,browserName,"teacher","de","light","exam-result-review",publish);
    expect((await fixtureApi(school,family,{token:parent})).payload.data.resultScore).toBeNull();
    await publish.click();
    await expect(page.getByRole("status").filter({hasText:"Ausgewählte Ergebnisse veröffentlicht."})).toBeVisible({timeout:25_000});
    expect((await fixtureApi(school,family,{token:parent})).payload.data.resultScore).toBe(0);
    const marks=(await fixtureApi(school,`${root}/marks`,{token:teacher})).payload.data;
    expect(marks.find((entry:{studentId:string})=>entry.studentId===ids.omar)?.score).toBeNull();
    await page.close();
    await context.addCookies([{name:performanceProduction?"__Host-madrasty-session":"madrasty-session",value:parent,url:localOrigin,secure:performanceProduction,httpOnly:true,sameSite:"Lax"},{name:"madrasty-ui-locale",value:"ar",url:localOrigin,sameSite:"Lax"}]);
    const familyPage=await context.newPage();
    try{
      await familyPage.emulateMedia({colorScheme:"dark"});
      const path=`/ar/school/more/exams?child=${ids.ahmed}&exam=${created.id}`;
      if(!performanceProduction)await warmGuardianAcademicRoute(context,path,`/api/v1/academics/exams/${created.id}?childId=${ids.ahmed}`);
      await familyPage.goto(path);
      await expect(familyPage.locator("html")).toHaveAttribute("dir","rtl");
      const result=familyPage.getByRole("heading",{name:"النتيجة المنشورة",exact:true});
      await captureAcademicState(familyPage,browserName,"guardian","ar","dark","exam-published-result",result);
      const expectedPoints=await familyPage.evaluate(()=>{
        const points=new Intl.NumberFormat("ar");
        return `${points.format(0)} / ${points.format(25)}`;
      });
      await expect(familyPage.locator(".guardian-academic-detail")).toContainText(expectedPoints);
      await expect(familyPage.getByRole("heading",{name:updatedTitle,exact:true})).toBeVisible();
    }finally{await familyPage.close();}
  }finally{await school.close();}
});

test("Teacher homework and evaluation editors keep saved content and explicit publish confirmation",async({page,context,browserName})=>{
  test.setTimeout(180_000);
  const school=schoolFixtures();
  try{
    await school.seed();
    const {offering,ids}=await setUpCalendar(school,await school.bearer("admin","admin"));
    const teacher=await school.bearer("teacher","teacher"),parent=await school.bearer("guardian-ar","guardian");
    const workTitle="QA homework "+randomUUID().slice(0,8),evaluationTitle="QA evaluation "+randomUUID().slice(0,8);
    const write=(body:unknown)=>({token:teacher,persona:"teacher" as const,method:"POST" as const,key:randomUUID(),status:201,body});
    const work=(await fixtureApi(school,"/academics/homework",write({offeringId:offering.offeringId,title:workTitle,instructions:"QA synthetic assignment",lessonId:null,issuedOn:clock.day,dueOn:clock.homeworkDue}))).payload.data;
    const evaluation=(await fixtureApi(school,"/academics/evaluations",write({offeringId:offering.offeringId,studentId:ids.ahmed,title:evaluationTitle,strengths:"QA original strengths",improvements:"",participation:4,understanding:5,preparation:3,periodStart:clock.startsOn,periodEnd:clock.day}))).payload.data;
    await context.addCookies([{name:performanceProduction?"__Host-madrasty-session":"madrasty-session",value:teacher,url:localOrigin,secure:performanceProduction,httpOnly:true,sameSite:"Lax"},{name:performanceProduction?"__Host-madrasty-csrf":"madrasty-csrf",value:randomUUID().replaceAll("-","")+randomUUID().replaceAll("-",""),url:localOrigin,secure:performanceProduction,sameSite:"Lax"}]);
    await page.goto(`/de/school/more/homework?work=${work.id}`);
    await expect(page.getByRole("heading",{name:workTitle,exact:true})).toBeVisible({timeout:25_000});
    await page.getByRole("button",{name:"Hausaufgabe bearbeiten",exact:true}).click();
    const instructions=page.getByRole("textbox",{name:"Aufgabenstellung",exact:true});
    await instructions.fill("QA updated synthetic assignment");
    await captureAcademicState(page,browserName,"teacher","de","light","homework-edit",instructions);
    await page.getByRole("button",{name:"Hausaufgabe speichern",exact:true}).click();
    await expect(page.getByRole("status").filter({hasText:"Hausaufgabe gespeichert."})).toBeVisible({timeout:25_000});
    expect((await fixtureApi(school,`/academics/homework/${work.id}?childId=${ids.ahmed}`,{token:parent})).payload.data.instructions).toBe("QA updated synthetic assignment");
    // These are independent editor workflows. Keep their documents separate so a
    // WebKit development-server reload of the completed homework page cannot
    // supersede the evaluation navigation. Verify the saved UI before closing it.
    await expect(page.getByText("QA updated synthetic assignment",{exact:true})).toBeVisible({timeout:25_000});
    const evaluationPage=await context.newPage();
    type HeldEvaluationWrite={armed:boolean;held:number;delivered:number;status:number;release:()=>void};
    type EvaluationTestWindow=Window & {__qaEvaluationWrite:HeldEvaluationWrite};
    try{
      // Hold delivery of the actual atomic POST result, with no synthetic
      // payload or authorization. The server may commit before UI receives it.
      await evaluationPage.addInitScript(()=>{
        const state:HeldEvaluationWrite={armed:false,held:0,delivered:0,status:0,release:()=>{}};
        const gate=new Promise<void>(resolve=>{state.release=resolve;});
        (window as EvaluationTestWindow).__qaEvaluationWrite=state;
        const realFetch=window.fetch.bind(window);
        window.fetch=async(input,init)=>{
          const url=new URL(typeof input==="string"?input:input instanceof URL?input.href:input.url,location.href);
          const method=(init?.method??(input instanceof Request?input.method:"GET")).toUpperCase();
          const response=await realFetch(input,init);
          if(state.armed&&method==="POST"&&url.origin===location.origin&&url.pathname==="/api/v1/academics/evaluations/period"){
            state.status=response.status;state.held++;await gate;state.delivered++;
          }
          return response;
        };
      });
      const before=(await fixtureApi(school,`/academics/evaluations/${evaluation.id}`,{token:teacher})).payload.data;
      await evaluationPage.goto(`/de/school/more/evaluations?evaluation=${evaluation.id}`);
      await expect(evaluationPage.getByRole("heading",{name:before.studentName,exact:true})).toBeVisible({timeout:25_000});
      await expect(evaluationPage.getByText("Entwurf speichern",{exact:true})).toHaveCount(0);
      const participation=evaluationPage.locator("fieldset").filter({has:evaluationPage.getByText("Mitarbeit",{exact:true})}).getByRole("button",{name:"5",exact:true});
      await participation.click();await expect(participation).toHaveAttribute("aria-pressed","true");
      await evaluationPage.locator("fieldset").filter({has:evaluationPage.getByText("Vorbereitung",{exact:true})}).getByRole("button",{name:"Nicht bewertet",exact:true}).click();
      await evaluationPage.getByRole("textbox",{name:"Stärken (optional)",exact:true}).fill("QA reviewed strengths");
      await captureAcademicState(evaluationPage,browserName,"teacher","de","light","evaluation-rating-selected",participation);
      await evaluationPage.getByRole("button",{name:"Beurteilung veröffentlichen",exact:true}).click();
      const reviewPanel=evaluationPage.locator(".teacher-evaluation-editor");
      await expect(reviewPanel.getByRole("heading",{name:"Veröffentlichung prüfen",exact:true})).toBeVisible();
      await expect(reviewPanel.getByText("QA reviewed strengths",{exact:true})).toBeVisible();
      await expect(reviewPanel.getByText("5 / 5",{exact:true})).toHaveCount(2);
      await expect(reviewPanel.getByText("Nicht bewertet",{exact:true})).toHaveCount(1);
      const publish=reviewPanel.getByRole("button",{name:"Veröffentlichung bestätigen",exact:true});
      await expectReadablePublishAction(publish);
      await captureAcademicState(evaluationPage,browserName,"teacher","de","light","evaluation-publication-review",publish);
      // Review itself did not save any mutated draft or publish anything.
      expect((await fixtureApi(school,`/academics/evaluations/${evaluation.id}`,{token:teacher})).payload.data).toEqual(before);
      const report=`/academics/reports/students/${ids.ahmed}?from=${clock.startsOn}&to=${clock.day}`;
      expect((await fixtureApi(school,report,{token:parent})).payload.data.sources.some((entry:{resourceId:string})=>entry.resourceId===evaluation.id)).toBe(false);
      await evaluationPage.evaluate(()=>{(window as EvaluationTestWindow).__qaEvaluationWrite.armed=true;});
      try{
        await publish.click();
        await expect.poll(()=>evaluationPage.evaluate(()=>{const state=(window as EvaluationTestWindow).__qaEvaluationWrite;
          return state.held===1&&state.status===201&&state.delivered===0;}),{timeout:25_000}).toBe(true);
        await expect(publish).toBeDisabled();
        const actual=(await fixtureApi(school,`/academics/evaluations/${evaluation.id}?childId=${ids.ahmed}`,{token:parent})).payload.data;
        expect(actual.revision).toBe(before.revision+1);expect(actual.preparation).toBeNull();expect(actual.strengths).toBe("QA reviewed strengths");
      }finally{await evaluationPage.evaluate(()=>{(window as EvaluationTestWindow).__qaEvaluationWrite.release();});}
      await expect(evaluationPage.getByRole("status").filter({hasText:"Beurteilung veröffentlicht."})).toBeVisible({timeout:25_000});
      await expect(evaluationPage.getByRole("button").filter({hasText:before.studentName}).filter({hasText:"Veröffentlicht"})).toBeVisible();
      const result=(await fixtureApi(school,`/academics/evaluations/${evaluation.id}?childId=${ids.ahmed}`,{token:parent})).payload.data;
      expect(result.participation).toBe(5);expect(result.preparation).toBeNull();expect(result.strengths).toBe("QA reviewed strengths");
    }finally{await evaluationPage.close();}
    await page.close();
    await context.addCookies([{name:performanceProduction?"__Host-madrasty-session":"madrasty-session",value:parent,url:localOrigin,secure:performanceProduction,httpOnly:true,sameSite:"Lax"},{name:"madrasty-ui-locale",value:"ar",url:localOrigin,sameSite:"Lax"}]);
    const familyPage=await context.newPage();
    try{
      await familyPage.emulateMedia({colorScheme:"dark"});
      const path=`/ar/school/more/evaluations?child=${ids.ahmed}&evaluation=${evaluation.id}`;
      if(!performanceProduction)await warmGuardianAcademicRoute(context,path,`/api/v1/academics/evaluations/${evaluation.id}?childId=${ids.ahmed}`);
      await familyPage.goto(path);
      await expect(familyPage.locator("html")).toHaveAttribute("dir","rtl");
      await captureAcademicState(familyPage,browserName,"guardian","ar","dark","evaluation-published",familyPage.getByText("QA reviewed strengths",{exact:true}));
      await expect(familyPage.locator("html")).toHaveAttribute("dir","rtl");
      await expect(familyPage.getByRole("heading",{name:evaluationTitle,exact:true})).toBeVisible();
    }finally{await familyPage.close();}
    const familyHomework=await context.newPage();
    try{
      await familyHomework.emulateMedia({colorScheme:"dark"});
      const path=`/ar/school/more/homework?child=${ids.ahmed}&work=${work.id}`;
      if(!performanceProduction)await warmGuardianAcademicRoute(context,path,`/api/v1/academics/homework/${work.id}?childId=${ids.ahmed}`);
      await familyHomework.goto(path);
      await captureAcademicState(familyHomework,browserName,"guardian","ar","dark","homework-populated-detail",familyHomework.getByText("QA updated synthetic assignment",{exact:true}));
    }finally{await familyHomework.close();}
  }finally{await school.close();}
});

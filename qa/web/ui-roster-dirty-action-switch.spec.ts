import {createHash} from "node:crypto";
import {mkdir,writeFile} from "node:fs/promises";
import {expect,test} from "@playwright/test";
import {enrollmentSchema} from "../../packages/contracts/src/school/enrollments";
import {schoolFixtures} from "../fixtures/school";
import {setUpCalendar} from "../fixtures/calendar";
import {schoolClock} from "../fixtures/clock";
import {fixtureApi} from "../support/api";
import {browserOptionsFor} from "../support/editor-platform";
import {localOrigin,performanceProduction} from "../support/target";

const adapter=process.env.QA_V3_ROSTER_DIRTY_SWITCH_ADAPTER??"web";
test.use({...browserOptionsFor(adapter),serviceWorkers:"block"});

test("UI-T04-04 actual class roster guards dirty Transfer before opening Withdrawal without changing enrollment",async({page,context,browserName})=>{
  test.setTimeout(90_000);
  expect(browserName).toBe(adapter==="ios"?"webkit":"chromium");
  const school=schoolFixtures();
  try{
    await school.seed();
    const token=await school.bearer("admin","admin");
    const {apple,berry,ids,year}=await setUpCalendar(school,token);
    const auth={token,persona:"admin" as const};
    const rosterDate=schoolClock.day;
    const rosterPath="/school/classes/"+berry.id+"/roster?date="+rosterDate;
    const historyPath="/school/students/"+ids.other+"/enrollments";
    const readHistory=async()=>enrollmentSchema.array().parse((await fixtureApi(school,historyPath,auth)).payload.data);
    const readRoster=async()=>(await fixtureApi(school,rosterPath,auth)).payload.data as {rows:{studentNumber:string;enrollment:{id:string}}[]};
    const history=await readHistory();
    const original=history.find(item=>item.classId===berry.id&&item.effectiveFrom<=rosterDate&&rosterDate<item.effectiveUntil);
    expect(original,"synthetic pupil must be enrolled in the selected dated roster").toBeTruthy();
    const priorRoster=await readRoster();
    const pupil=priorRoster.rows.find(item=>item.enrollment.id===original!.id);
    expect(pupil,"requested roster must contain that exact enrollment").toBeTruthy();
    const dayBeforeEnd=new Date(original!.effectiveUntil+"T12:00:00Z");
    dayBeforeEnd.setUTCDate(dayBeforeEnd.getUTCDate()-1);
    const transferDate=dayBeforeEnd.toISOString().slice(0,10);
    expect(transferDate>original!.effectiveFrom&&transferDate<original!.effectiveUntil).toBe(true);

    await context.addCookies([{
      name:performanceProduction?"__Host-madrasty-session":"madrasty-session",
      value:token,url:localOrigin,httpOnly:true,secure:performanceProduction,sameSite:"Lax",
    }]);
    const mutations:string[]=[];
    await context.route(url=>url.origin===localOrigin&&url.pathname.startsWith("/api/v1/school/"),async route=>{
      const request=route.request(),method=request.method();
      if(!["GET","HEAD","OPTIONS"].includes(method)){
        mutations.push(method+" "+new URL(request.url()).pathname);
        await route.abort();
      }else await route.continue();
    });

    const response=await page.goto("/de/school/more/classes?year="+year.id+"&class="+berry.id);
    expect(response?.status()).toBe(200);
    const shell=page.locator(".school-shell");
    await expect(shell).toHaveAttribute("data-platform",adapter);
    const caller=page.url();
    const roster=page.locator("section").filter({has:page.getByRole("heading",{name:"Klassenliste",level:2,exact:true})});
    const date=roster.locator('input[type="date"]').first();
    const row=roster.getByRole("listitem").filter({has:page.getByText(pupil!.studentNumber,{exact:true})});
    const transfer=row.getByRole("button",{name:"Versetzen",exact:true});
    const form=roster.locator("form").filter({has:page.getByRole("heading",{name:"Versetzen",level:3,exact:true})});
    const withdraw=row.getByRole("button",{name:"Einschreibung beenden",exact:true});
    const withdrawal=roster.locator("form").filter({has:page.getByRole("heading",{name:"Einschreibung beenden",level:3,exact:true})});
    const effective=form.getByLabel("Gültig ab",{exact:true});
    const destination=form.getByRole("combobox",{name:"Zielklasse",exact:true});
    const reason=form.getByRole("textbox",{name:"Grund",exact:true});
    const dialog=page.getByRole("dialog",{name:"Nicht gespeicherte Änderungen verwerfen?",exact:true});
    const cancel=dialog.getByRole("button",{name:"Abbrechen",exact:true});
    const discard=dialog.getByRole("button",{name:"Änderungen verwerfen",exact:true});
    async function assertRoster(){
      await expect(page).toHaveURL(caller);
      await expect(date).toHaveValue(rosterDate);
      await expect(row.getByText(pupil!.studentNumber,{exact:true})).toBeVisible();
      await expect(transfer).toBeVisible();
      await expect(withdraw).toBeVisible();
      await expect(shell).toHaveAttribute("data-persona","admin");
    }
    const switchAction=async()=>{
      await expect(withdraw).toBeEnabled();
      if(adapter==="web"){
        await withdraw.focus();
        await withdraw.press("Enter");
      }else await withdraw.tap();
    };
    const activate=async(control:typeof transfer)=>adapter==="web"?await control.click():await control.tap();
    const draft="Synthetischer QA-Transfergrund, nicht speichern";
    async function assertDraft(){
      await expect(form).toBeVisible();
      await expect(withdrawal).toHaveCount(0);
      await expect(effective).toHaveValue(transferDate);
      await expect(destination).toHaveValue(apple.id);
      await expect(reason).toHaveValue(draft);
      await expect(shell).toHaveAttribute("data-screen-mode","task");
      await assertRoster();
    }
    await date.fill(rosterDate);
    await roster.getByRole("button",{name:"Liste öffnen",exact:true}).click();
    await assertRoster();
    await activate(transfer);
    await expect(form).toBeVisible();
    await expect(effective).toHaveValue("");
    await expect(destination).toHaveValue("");
    await expect(reason).toHaveValue("");
    await effective.fill(transferDate);
    await destination.selectOption(apple.id);
    await reason.fill(draft);
    await expect(reason).toBeFocused();
    await assertDraft();
    const screenshots:{path:string;sha256:string}[]=[];
    const capture=async(tag:string,locator:typeof form)=>{
      await mkdir("qa-artifacts/ui-after",{recursive:true});
      const path=`qa-artifacts/ui-after/roster-dirty-action-switch-${adapter}-${tag}.png`;
      const png=await locator.screenshot({path,animations:"disabled",timeout:8000});
      screenshots.push({path,sha256:createHash("sha256").update(png).digest("hex")});
    };
    await capture("staged",form);
    try{
      await switchAction();
      await expect(dialog,"actual same-row Withdrawal may not replace a dirty Transfer without confirmation").toBeVisible();
      await expect(cancel).toBeFocused();
      await assertDraft();
      await capture("guard",dialog);
      await activate(cancel);
      await expect(dialog).toHaveCount(0);
      await expect(withdraw).toBeFocused();
      await assertDraft();
      await capture("kept",form);
      // The exact same pending action is requested again independently.
      await switchAction();
      await expect(dialog).toBeVisible();
      await assertDraft();
      await activate(discard);
      await expect(dialog).toHaveCount(0);
      await expect(form).toHaveCount(0);
      await expect(withdrawal).toBeVisible();
      await expect(withdrawal.getByLabel("Gültig ab",{exact:true})).toHaveValue("");
      await expect(withdrawal.getByRole("textbox",{name:"Grund",exact:true})).toHaveValue("");
      await expect(withdrawal.getByRole("combobox",{name:"Zielklasse",exact:true})).toHaveCount(0);
      await expect(shell).toHaveAttribute("data-screen-mode","task");
      await assertRoster();
      await capture("withdrawal",withdrawal);
    }finally{
      expect(mutations).toEqual([]);
      expect(await readHistory()).toEqual(history);
      expect(await readRoster()).toEqual(priorRoster);
    }
    await mkdir("qa-artifacts/ui-manifests",{recursive:true});
    await writeFile(`qa-artifacts/ui-manifests/roster-dirty-action-switch-${adapter}.json`,JSON.stringify({
      candidate:process.env.GITHUB_SHA??null,caseId:"UI-T04-04",adapter,fixture:school.run,
      trigger:"same-authorized-roster-row-withdrawal",keptDateReasonAndDestination:true,
      restoredTriggerFocus:true,enteredFreshWithdrawalOnlyAfterDiscard:true,retainedCaller:true,schoolMutations:0,screenshots,
    }));
  }finally{await school.close();}
});

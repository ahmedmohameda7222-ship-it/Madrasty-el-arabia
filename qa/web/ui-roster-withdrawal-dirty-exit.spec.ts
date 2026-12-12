import {mkdirSync} from "node:fs";
import {expect,test,type Locator} from "@playwright/test";
import {enrollmentSchema} from "../../packages/contracts/src/school/enrollments";
import {schoolFixtures} from "../fixtures/school";
import {setUpCalendar} from "../fixtures/calendar";
import {schoolClock} from "../fixtures/clock";
import {fixtureApi} from "../support/api";
import {browserOptionsFor} from "../support/editor-platform";
import {localOrigin,performanceProduction} from "../support/target";

const adapter=process.env.QA_V3_ROSTER_WITHDRAWAL_DIRTY_ADAPTER??"android";
test.use({...browserOptionsFor(adapter),serviceWorkers:"block"});

test("UI-T04-04 class roster withdrawal guards Close without ending the authorized enrollment",async({page,context,browserName})=>{
  test.setTimeout(90_000);
  expect(["ios","android","web"]).toContain(adapter);
  expect(browserName).toBe(adapter==="ios"?"webkit":"chromium");
  const school=schoolFixtures();
  try{
    await school.seed();
    const token=await school.bearer("admin","admin");
    const {berry,ids,year}=await setUpCalendar(school,token);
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
    const withdrawalDate=dayBeforeEnd.toISOString().slice(0,10);
    expect(withdrawalDate>original!.effectiveFrom&&withdrawalDate<original!.effectiveUntil).toBe(true);

    await context.addCookies([{
      name:performanceProduction?"__Host-madrasty-session":"madrasty-session",
      value:token,url:localOrigin,httpOnly:true,secure:performanceProduction,sameSite:"Lax",
    }]);
    const mutations:string[]=[];
    await context.route(url=>url.origin===localOrigin&&url.pathname.startsWith("/api/v1/school/"),async route=>{
      const request=route.request(),method=request.method();
      if(method!=="GET"&&method!=="HEAD"){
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
    const withdraw=row.getByRole("button",{name:"Einschreibung beenden",exact:true});
    const form=roster.locator("form").filter({has:page.getByRole("heading",{name:"Einschreibung beenden",level:3,exact:true})});
    const close=form.getByRole("button",{name:"Schließen",exact:true});
    const effective=form.getByLabel("Gültig ab",{exact:true});
    const destination=form.getByRole("combobox",{name:"Zielklasse",exact:true});
    const reason=form.getByRole("textbox",{name:"Grund",exact:true});
    const dialog=page.getByRole("dialog",{name:"Nicht gespeicherte Änderungen verwerfen?",exact:true});
    const activate=async(control:Locator)=>adapter==="web"?await control.click():await control.tap();
    async function assertRoster(){
      await expect(page).toHaveURL(caller);
      await expect(date).toHaveValue(rosterDate);
      await expect(withdraw).toBeVisible();
    }
    async function openWithdrawal(){
      await activate(withdraw);
      await expect(form).toBeVisible();
      await expect(shell).toHaveAttribute("data-screen-mode","task");
      await expect(effective).toHaveValue("");
      await expect(destination).toHaveCount(0);
      await expect(reason).toHaveValue("");
    }

    await date.fill(rosterDate);
    await roster.getByRole("button",{name:"Liste öffnen",exact:true}).click();
    await assertRoster();
    await openWithdrawal();
    await activate(close);
    await expect(form).toHaveCount(0);
    await expect(dialog).toHaveCount(0);
    await assertRoster();
    await openWithdrawal();
    const draft="Synthetischer QA-Abmeldegrund, nicht speichern";
    await effective.fill(withdrawalDate);
    await reason.fill(draft);
    await expect(reason).toBeFocused();
    mkdirSync("qa-artifacts/ui-after",{recursive:true});
    const capture=(state:string)=>form.screenshot({
      path:"qa-artifacts/ui-after/roster-withdrawal-dirty-"+adapter+"-"+state+".png",
      animations:"disabled",
    });
    await capture("staged");
    try{
      await close.focus();
      await close.press("Enter");
      await expect(dialog).toBeVisible();
      await expect(page).toHaveURL(caller);
      await activate(dialog.getByRole("button",{name:"Abbrechen",exact:true}));
      await expect(close).toBeFocused();
      await expect(effective).toHaveValue(withdrawalDate);
      await expect(destination).toHaveCount(0);
      await expect(reason).toHaveValue(draft);
      await capture("kept");
      await close.press("Enter");
      await activate(dialog.getByRole("button",{name:"Änderungen verwerfen",exact:true}));
      await expect(form).toHaveCount(0);
      await assertRoster();
      await openWithdrawal();
    }finally{
      expect(mutations).toEqual([]);
      expect(await readHistory()).toEqual(history);
      expect(await readRoster()).toEqual(priorRoster);
    }
  }finally{await school.close();}
});

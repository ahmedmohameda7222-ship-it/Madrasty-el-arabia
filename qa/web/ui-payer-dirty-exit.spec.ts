import {mkdirSync} from "node:fs";
import {expect,test} from "@playwright/test";
import {schoolFixtures} from "../fixtures/school";
import {setUpCalendar} from "../fixtures/calendar";
import {schoolClock} from "../fixtures/clock";
import {fixtureApi} from "../support/api";
import {browserOptionsFor} from "../support/editor-platform";
import {localOrigin,performanceProduction} from "../support/target";
import {payerProfile} from "../../packages/contracts/src/finance/invoices";

const adapter=process.env.QA_V3_PAYER_DIRTY_ADAPTER??"android";
test.use({...browserOptionsFor(adapter),serviceWorkers:"block"});

test("UI-T04-04 payer effective month guards Select Pupil without writing a designation",async({page,context,browserName})=>{
  test.setTimeout(90_000);
  expect(browserName).toBe(adapter==="ios"?"webkit":"chromium");
  const school=schoolFixtures();
  try{
    await school.seed();
    const token=await school.bearer("admin","admin");
    const {ids}=await setUpCalendar(school,token);
    const path="/finance/children/"+ids.ahmed+"/payer";
    const auth={token,persona:"admin" as const};
    const read=async()=>payerProfile.parse((await fixtureApi(school,path,auth)).payload.data);
    const active=(profile:Awaited<ReturnType<typeof read>>)=>[...profile.designations]
      .filter(item=>item.effectiveFromMonth<=schoolClock.month)
      .sort((a,b)=>b.effectiveFromMonth.localeCompare(a.effectiveFromMonth)||b.revision-a.revision)[0];
    let before=await read();
    const allowed=before.choices.find(choice=>choice.id===active(before)?.guardianId)??before.choices[0];
    expect(allowed,"synthetic pupil must have a permitted payer").toBeTruthy();
    if(active(before)?.guardianId!==allowed.id){
      // Establish only the original authorized designation in the isolated
      // fixture, before the browser and the immutable authority snapshot.
      await fixtureApi(school,path,{...auth,method:"PUT",key:school.run+".payer-dirty-baseline",status:[200,201],
        body:{guardianId:allowed.id,effectiveFromMonth:schoolClock.month,revision:before.revision}});
      before=await read();
    }
    expect(active(before)?.guardianId).toBe(allowed.id);

    await context.addCookies([{
      name:performanceProduction?"__Host-madrasty-session":"madrasty-session",
      value:token,url:localOrigin,httpOnly:true,secure:performanceProduction,sameSite:"Lax",
    }]);
    const mutations:string[]=[];
    await context.route(url=>url.origin===localOrigin&&url.pathname.startsWith("/api/v1/finance/"),async route=>{
      const request=route.request(),method=request.method();
      if(method!=="GET"&&method!=="HEAD"){
        mutations.push(method+" "+new URL(request.url()).pathname);
        await route.abort();
      }else await route.continue();
    });

    const response=await page.goto("/de/school/more/fee-settings?student="+before.studentId);
    expect(response?.status()).toBe(200);
    await expect(page.locator(".school-shell")).toHaveAttribute("data-platform",adapter);
    const caller=page.url();
    const selectPupil=page.getByRole("button",{name:"Schülerprofil auswählen",exact:true});
    const pupilName=before.studentName+" · "+before.studentNumber;
    const pupil=page.getByRole("heading",{level:1,name:"Zahlungspflichtige Person · "+pupilName,exact:true});
    const pupilRow=page.locator(`button[id$="-payer-${before.studentId}"]`);
    const search=page.getByRole("searchbox",{name:"Nach Name oder Schülernummer suchen",exact:true});
    const payer=page.getByRole("combobox",{name:"Sorgeberechtigte Person",exact:true});
    const month=page.locator('input[aria-label="Gültig ab"]');
    const editor=page.locator("form").filter({has:month});
    const dialog=page.getByRole("alertdialog",{name:"Ungespeicherte Änderungen verwerfen?",exact:true});
    await expect(pupil).toBeVisible();
    await expect(payer).toHaveValue(allowed.id);
    await expect(month).toHaveValue(schoolClock.month);
    await expect(search).toHaveCount(0);
    await month.fill(schoolClock.nextMonth);
    await expect(month).toHaveValue(schoolClock.nextMonth);
    await expect(month).toBeFocused();
    mkdirSync("qa-artifacts/ui-after",{recursive:true});
    const capture=(state:string)=>editor.screenshot({
      path:"qa-artifacts/ui-after/payer-dirty-"+adapter+"-"+state+".png",
      animations:"disabled",
    });
    await capture("staged");
    try{
      await selectPupil.focus();
      await selectPupil.press("Enter");
      await expect(dialog).toBeVisible();
      await expect(page).toHaveURL(caller);
      await expect(search).toHaveCount(0);
      await dialog.getByRole("button",{name:"Weiter bearbeiten",exact:true}).click();
      await expect(selectPupil).toBeFocused();
      await expect(pupil).toBeVisible();
      await expect(payer).toHaveValue(allowed.id);
      await expect(month).toHaveValue(schoolClock.nextMonth);
      await capture("kept");
      await selectPupil.press("Enter");
      await dialog.getByRole("button",{name:"Änderungen verwerfen",exact:true}).click();
      await expect(search).toBeEditable();
      await expect(pupil).toHaveCount(0);
      await search.fill(before.studentNumber);
      await page.getByRole("button",{name:"Suchen",exact:true}).click();
      await expect(pupilRow.getByText(before.studentName,{exact:true})).toBeVisible();
      await expect(pupilRow.getByText(before.studentNumber,{exact:true})).toBeVisible();
      await pupilRow.click();
      await expect(pupil).toBeVisible();
      await expect(payer).toHaveValue(allowed.id);
      await expect(month).toHaveValue(schoolClock.month);
    }finally{
      expect(mutations).toEqual([]);
      expect(await read()).toEqual(before);
    }
  }finally{await school.close();}
});

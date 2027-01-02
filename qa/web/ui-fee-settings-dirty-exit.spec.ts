import {mkdirSync} from "node:fs";
import {expect,test} from "@playwright/test";
import {schoolFixtures} from "../fixtures/school";
import {setUpCalendar} from "../fixtures/calendar";
import {fixtureApi} from "../support/api";
import {browserOptionsFor} from "../support/editor-platform";
import {localOrigin,performanceProduction} from "../support/target";

const adapter=process.env.QA_V3_FEE_SETTINGS_DIRTY_ADAPTER??"android";
test.use({...browserOptionsFor(adapter),serviceWorkers:"block"});

test("UI-T04-04 monthly fee draft guards contextual Back before the real Bank link without writes",async({page,context,browserName})=>{
  test.setTimeout(90_000);
  expect(browserName).toBe(adapter==="ios"?"webkit":"chromium");
  const school=schoolFixtures();
  try{
    await school.seed();
    const token=await school.bearer("admin","admin");
    await setUpCalendar(school,token);
    await context.addCookies([{
      name:performanceProduction?"__Host-madrasty-session":"madrasty-session",
      value:token,url:localOrigin,httpOnly:true,secure:performanceProduction,sameSite:"Lax",
    }]);
    const read=async()=>(await fixtureApi(school,"/finance/tariffs?limit=25",{token,persona:"admin"})).payload.data;
    const before=await read();
    const mutations:string[]=[];
    await context.route(url=>url.origin===localOrigin&&url.pathname.startsWith("/api/v1/finance/"),async route=>{
      const request=route.request(),method=request.method();
      if(method!=="GET"&&method!=="HEAD"){
        mutations.push(method+" "+new URL(request.url()).pathname);
        await route.abort();
      }else await route.continue();
    });

    const response=await page.goto("/de/school/more/fee-settings");
    expect(response?.status()).toBe(200);
    await expect(page.locator(".school-shell")).toHaveAttribute("data-platform",adapter);
    const caller=page.url();
    const settings=page.getByRole("heading",{name:"Buchhaltung – Einstellungen",exact:true});
    const bank=page.getByRole("link",{name:"Zahlungskonto",exact:true});
    const amount=page.getByRole("textbox",{name:/^Monatsbeitrag pro Schüler/});
    const tariff=page.locator("form").filter({has:amount});
    const editTariff=page.getByRole("button",{name:"Monatsbeitrag bearbeiten",exact:true});
    async function openEmptyTariff(){
      await expect(editTariff).toBeEnabled();
      await editTariff.click();
      await expect(amount).toBeEditable();
      await expect(amount).toHaveValue("");
    }
    const bankUrl=new URL("/de/school/more/bank",localOrigin).href;
    const taskBack=tariff.getByRole("button",{name:"Zurück",exact:true});
    const dialog=page.getByRole("alertdialog",{name:"Ungespeicherte Änderungen verwerfen?",exact:true});
    const staged="12,34";
    await expect(settings).toBeVisible();
    await expect(bank).toHaveAttribute("href","/de/school/more/bank");
    await expect(editTariff).toBeEnabled();
    await expect(amount).toHaveCount(0);
    await bank.click();
    await expect(page).toHaveURL(bankUrl);
    await expect(page.getByRole("heading",{name:"Bankverbindung & Zahlungsarten",level:1,exact:true})).toBeVisible();
    await expect(dialog).toHaveCount(0);
    await page.goBack();
    await expect(page).toHaveURL(caller);
    await expect(settings).toBeVisible();
    await openEmptyTariff();
    await amount.fill(staged);
    await expect(amount).toBeFocused();
    mkdirSync("qa-artifacts/ui-after",{recursive:true});
    const capture=(state:string)=>tariff.screenshot({
      path:"qa-artifacts/ui-after/fee-settings-dirty-"+adapter+"-"+state+".png",
      animations:"disabled",
    });
    await capture("staged");
    try{
      // The toolbar's Bank link belongs to browse, not the tariff task.
      // Keep/Discard must protect the actual available contextual Back.
      await expect(bank).toHaveCount(0);
      await taskBack.focus();
      await taskBack.press("Enter");
      await expect(dialog).toBeVisible();
      await expect(page).toHaveURL(caller);
      await dialog.getByRole("button",{name:"Weiter bearbeiten",exact:true}).click();
      await expect(taskBack).toBeFocused();
      await expect(amount).toHaveValue(staged);
      await capture("kept");
      await taskBack.press("Enter");
      await expect(dialog).toBeVisible();
      await dialog.getByRole("button",{name:"Änderungen verwerfen",exact:true}).click();
      await expect(amount).toHaveCount(0);
      await expect(page).toHaveURL(caller);
      await bank.click();
      await expect(page).toHaveURL(bankUrl);
      await expect(page.getByRole("heading",{name:"Bankverbindung & Zahlungsarten",level:1,exact:true})).toBeVisible();
      await page.goBack();
      await expect(page).toHaveURL(caller);
      await expect(settings).toBeVisible();
      await openEmptyTariff();
    }finally{
      expect(mutations).toEqual([]);
      expect(await read()).toEqual(before);
    }
  }finally{await school.close();}
});

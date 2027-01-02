import {mkdirSync} from "node:fs";
import {expect,test} from "@playwright/test";
import {schoolFixtures} from "../fixtures/school";
import {setUpCalendar} from "../fixtures/calendar";
import {fixtureApi} from "../support/api";
import {browserOptionsFor} from "../support/editor-platform";
import {localOrigin,performanceProduction} from "../support/target";

const adapter=process.env.QA_V3_BANK_DIRTY_ADAPTER??"android";
test.use({...browserOptionsFor(adapter),serviceWorkers:"block"});

test(adapter==="ios"?"UI-T04-04 Bank beneficiary keeps its draft on the supported ordinary WebKit exit":"UI-T04-04 Bank beneficiary dirty Back protects the original Finance settings caller",async({page,context,browserName})=>{
  test.setTimeout(90_000);
  if(adapter==="ios")expect(browserName).toBe("webkit");
  if(adapter!=="ios")expect(browserName).toBe("chromium");
  const school=schoolFixtures();
  try{
    await school.seed();
    const token=await school.bearer("admin","admin");
    await setUpCalendar(school,token);
    const prefix=performanceProduction?"__Host-madrasty-":"madrasty-";
    await context.addCookies([{name:prefix+"session",value:token,url:localOrigin,httpOnly:true,secure:performanceProduction,sameSite:"Lax"}]);
    const read=async()=>(await fixtureApi(school,"/finance/bank",{token,persona:"admin"})).payload.data;
    const before=await read();
    const unsafeRequests:string[]=[];
    await context.route(url=>url.origin===localOrigin&&/^\/api\/v1\/finance\/bank(?:\/|$)/.test(url.pathname),async route=>{
      const {pathname}=new URL(route.request().url()),method=route.request().method();
      if(method!=="GET"&&method!=="HEAD"){
        unsafeRequests.push(method+" "+pathname);
        await route.abort();
      }else await route.continue();
    });

    const response=await page.goto("/de/school/more/fee-settings");
    expect(response?.status()).toBe(200);
    const shell=page.locator(".school-shell");
    await expect(shell).toHaveAttribute("data-platform",adapter);
    const caller=page.url();
    const bankLink=page.getByRole("link",{name:"Zahlungskonto",exact:true})
      .and(page.locator('a[href="/de/school/more/bank"]'));
    const feeEditorAction=page.getByRole("button",{name:"Monatsbeitrag bearbeiten",exact:true});
    const heading=page.getByRole("heading",{name:"Bankverbindung & Zahlungsarten",exact:true,level:1});
    const beneficiary=page.getByRole("textbox",{name:"Name des Zahlungsempfängers",exact:true});
    const proposal=page.locator("form").filter({has:beneficiary});
    const dialog=page.getByRole("dialog",{name:"Nicht gespeicherte Änderungen verwerfen?",exact:true});
    async function enter(){
      // The server-rendered link can appear before client navigation has
      // hydrated. The actual billing-options-backed action becomes enabled
      // before the separate tariff task opens; stay on the original caller.
      await expect(feeEditorAction).toBeEnabled({timeout:25_000});
      await bankLink.click();
      await expect(page).toHaveURL(/\/de\/school\/more\/bank$/,{timeout:15_000});
      await expect(heading).toBeVisible();
      await expect(beneficiary).toHaveCount(0);
      await page.getByRole("button",{name:"Bearbeiten",exact:true}).click();
      await expect(beneficiary).toBeVisible();
      await expect(shell).toHaveAttribute("data-screen-mode","task");
    }

    await enter();
    const original=await beneficiary.inputValue();
    await page.goBack();
    await expect(page).toHaveURL(caller);
    await expect(bankLink).toBeVisible();
    await expect(dialog).toHaveCount(0);

    await enter();
    const bankUrl=page.url(),staged="QA Unsaved Bank Beneficiary";
    const ordinaryBack=page.locator(".school-header a.more-back-link:visible, #school-content a.more-back-link:visible").first();
    const useOrdinaryBack=adapter==="ios";
    const rawExit=useOrdinaryBack?await ordinaryBack.getAttribute("href"):undefined;
    if(useOrdinaryBack)expect(rawExit).toBe("/de/school/more");
    const discardTo=rawExit?new URL(rawExit,bankUrl).href:caller;
    async function leave(){
      if(useOrdinaryBack){await ordinaryBack.focus();await ordinaryBack.press("Enter");}
      // The exact traversal still occurs, but the app cancels it to expose
      // the guard. Playwright goBack waits for a load that should not happen.
      else await page.evaluate(()=>{window.setTimeout(()=>window.history.back(),0);});
    }
    expect(original).not.toBe(staged);
    await beneficiary.fill(staged);
    await expect(beneficiary).toBeFocused();
    const artifactDir="qa-artifacts/ui-after";
    mkdirSync(artifactDir,{recursive:true});
    const capture=async (state:string)=>{
      // Capture only the pre-preview proposal form, and mask its IBAN control;
      // the active-account summary and step-up password form are not included.
      await proposal.screenshot({path:artifactDir+"/bank-dirty-"+adapter+"-"+state+".png",animations:"disabled",mask:[proposal.getByRole("textbox",{name:"IBAN",exact:true})]});
    };
    await capture("staged");
    try{
      // History Back is the real action that leads to the exact settings
      // caller. The existing generic shell More link has a different owner.
      await leave();
      expect(unsafeRequests).toEqual([]);
      expect(await read()).toEqual(before);
      await expect(dialog).toBeVisible();
      await expect(page).toHaveURL(bankUrl);
      await dialog.getByRole("button",{name:"Abbrechen",exact:true}).click();
      await expect(useOrdinaryBack?ordinaryBack:beneficiary).toBeFocused();
      await expect(beneficiary).toHaveValue(staged);
      await expect(page).toHaveURL(bankUrl);
      await capture("kept");
      await leave();
      await expect(dialog).toBeVisible();
      await dialog.getByRole("button",{name:"Änderungen verwerfen",exact:true}).click();
      await expect(page).toHaveURL(discardTo);
      if(useOrdinaryBack){
        await page.locator('a.more-row[href="/de/school/more/fee-settings"]').click();
        await expect(page).toHaveURL(caller);
      }
      await expect(bankLink).toBeVisible();
      await enter();
      await expect(beneficiary).toHaveValue(original);
      await expect(page.getByLabel("Aktuelles Passwort",{exact:true})).toHaveCount(0);
    }finally{
      expect(unsafeRequests).toEqual([]);
      expect(await read()).toEqual(before);
    }
  }finally{await school.close();}
});

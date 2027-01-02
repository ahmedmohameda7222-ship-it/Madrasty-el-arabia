import { mkdirSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { schoolFixtures } from "../fixtures/school";
import { setUpCalendar } from "../fixtures/calendar";
import { fixtureApi } from "../support/api";
import { localOrigin } from "../support/target";

const scenarios = [
  { actor: "admin", persona: "admin", locale: "de" },
  { actor: "admin", persona: "admin", locale: "ar" },
  { actor: "guardian-de", persona: "guardian", locale: "de" },
  { actor: "guardian-ar", persona: "guardian", locale: "ar" },
] as const;
const selectedScenario=process.env.QA_FINANCE_SCENARIO;
const selectedWidth=process.env.QA_FINANCE_WIDTH;
if(selectedScenario&&!scenarios.some(s=>s.actor+"-"+s.locale===selectedScenario))throw new Error("Unknown finance scenario: "+selectedScenario);
if(selectedWidth&&!["320","390","430","1280"].includes(selectedWidth))throw new Error("Unknown finance width: "+selectedWidth);
for (const scenario of scenarios.filter(s=>!selectedScenario||s.actor+"-"+s.locale===selectedScenario)) {
  test.describe("finance locale "+scenario.actor+" "+scenario.locale,()=>{
  test.use({locale:scenario.locale==="ar"?"ar-EG":"de-DE"});
  test("Finance mobile screenshot matrix " + scenario.actor + " " + scenario.locale, async ({context,browserName}) => {
    test.setTimeout(360_000);
    const school = schoolFixtures();
    try {
      await school.seed();
      const token = await school.bearer(scenario.actor, scenario.persona);
      // For each independently seeded screenshot lane, configure the school's
      // timezone and currency before a real guardian or staff report read.
      // Do not seed an invoice: the expected guardian overview remains empty.
      if(browserName==="webkit"||selectedScenario){
        const admin=scenario.persona==="admin"?token:await school.bearer("admin","admin");
        await setUpCalendar(school,admin);
        if(scenario.persona==="admin")await fixtureApi(school,"/finance/cashbook",{token:admin,persona:"admin"});
      }
      await context.addCookies([{name:"madrasty-session",value:token,url:localOrigin,httpOnly:true,sameSite:"Lax"}]);
      mkdirSync("qa-artifacts/ui-after", {recursive:true});
      const routes = scenario.persona === "admin"
        ? ["finance-reports","invoices","receipts","receipts?view=cashbook","record-payment?advanced=1","issue-invoices","fee-settings"]
        : ["finance-reports","invoices"];
      for (const route of routes) {
        for (const [width,theme] of ([[390,"light"],[320,"dark"],[430,"light"],[1280,"light"]] as const).filter(([w])=>!selectedWidth||String(w)===selectedWidth)) {
          const page=await context.newPage();
          try {
          await page.setViewportSize({width,height:844});
          await page.emulateMedia({colorScheme:theme,reducedMotion:"reduce"});
          const isGuardianFinanceOverview=route==="finance-reports"&&scenario.persona==="guardian"&&(browserName==="webkit"||Boolean(selectedScenario));
          const path="/"+scenario.locale+"/school/more/"+route;
          if(isGuardianFinanceOverview){
            const [summary,response]=await Promise.all([
              page.waitForResponse(result=>new URL(result.url()).pathname==="/api/v1/finance/reports/summary"&&result.request().method()==="GET",{timeout:35_000}),
              page.goto(path),
            ]);
            expect(response?.status()).toBe(200);
            expect(summary.status(),"real configured guardian report response").toBe(200);
            const emptyCopy=scenario.locale==="ar"?"لا توجد فواتير مستحقة.":"Keine offenen Rechnungen.";
            await expect(page.locator("[data-parent-open-invoices]").getByText(emptyCopy,{exact:true})).toBeVisible();
            await expect(page.locator('.school-content :is([data-async-state="error"],[data-async-state="forbidden"]):visible')).toHaveCount(0);
            if(browserName==="webkit"&&scenario.locale==="de"&&width===320){
              const back=page.getByRole("link",{name:"Zurück zu den Kindern",exact:true});
              await expect(back).toBeVisible();
              await expect.poll(()=>back.evaluate(link=>{
                const label=[...link.childNodes].find(node=>node.nodeType===3&&node.textContent?.trim()==="Kinder");
                if(!label)return 0;
                const range=document.createRange();
                range.selectNodeContents(label);
                return new Set([...range.getClientRects()].filter(rect=>rect.width>0&&rect.height>0).map(rect=>Math.round(rect.top))).size;
              }),{message:"German compact family back label stays on one line at 320px"}).toBe(1);
              expect((await back.boundingBox())!.height).toBeGreaterThanOrEqual(44);
            }
          }else{
            const response=await page.goto(path);
            expect(response?.status()).toBe(200);
          }
          await expect(page.locator(".school-content h1").first()).toBeVisible();
          await expect(page.locator('.school-content [data-async-state="loading"]')).toHaveCount(0);
          expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width+1);
          if(route==="receipts"||route==="receipts?view=cashbook")await expect(page).toHaveURL(url=>url.pathname.endsWith("/school/more/receipts")&&url.searchParams.get("view")==="cashbook");
          if(route==="receipts"||route==="receipts?view=cashbook")await expect(page.locator('.school-content [data-async-state="error"],.school-content [data-async-state="forbidden"]')).toHaveCount(0);
          const billingHeading=scenario.locale==="ar"?"الفواتير الشهرية التلقائية":"Automatische Monatsrechnungen";
          const billingTask=page.locator("#automatic-invoices form");
          const billingSwitch=billingTask.getByRole("switch",{name:scenario.locale==="ar"?"إصدار تلقائي":"Automatisch ausstellen",exact:true});
          if(route==="fee-settings"){
            await expect(page.locator(".school-content h1")).toHaveCount(1);
            await expect(page.getByRole("heading",{name:billingHeading,exact:true})).toHaveCount(1);
            await expect(billingSwitch).toHaveCount(0);
            const editBilling=page.getByRole("button",{name:scenario.locale==="ar"?"تعديل الإصدار التلقائي":"Automatische Ausstellung bearbeiten",exact:true});
            await expect(editBilling).toBeEnabled();
            await editBilling.click();
            await expect(billingSwitch).toBeVisible();
            await expect(page.locator(".school-content h1")).toHaveCount(1);
          }
          if(route==="invoices"&&scenario.persona==="guardian")await expect(page.locator(".school-content input[type=search]")).toHaveCount(0);
          if(route==="issue-invoices")await expect(page.getByRole("combobox",{name:scenario.locale==="ar"?"نوع الفاتورة":"Rechnungsart",exact:true})).toBeVisible();
          const reportFilter=route==="finance-reports"&&scenario.persona==="admin";
          const filterLabel=scenario.locale==="ar"?"تصفية التقرير":"Bericht filtern";
          const filterSheet=page.getByRole("dialog",{name:filterLabel,exact:true});
          if(reportFilter){
            await page.getByRole("button",{name:scenario.locale==="ar"?"خيارات إضافية":"Weitere Optionen",exact:true}).click();
            await page.getByRole("button",{name:filterLabel,exact:true}).click();
            await expect(filterSheet).toBeVisible();
          }
          if(["issue-invoices","record-payment?advanced=1","fee-settings","receipts?view=cashbook"].includes(route)||reportFilter){
            const fieldOwner=reportFilter?filterSheet:page.locator(".school-content");
            const fields=fieldOwner.locator('input:is([type=date],[type=month]):visible');
            await expect(fields.first(),route+" must render a date field").toBeVisible();
            expect(await fields.count()).toBeGreaterThan(0);
            for(const field of await fields.all()){
              const hintId=await field.getAttribute("aria-describedby");
              expect(hintId).toMatch(/^finance-date-/);
              await expect(page.locator('[id="'+hintId+'"]')).toBeVisible();
              await expect(field).toHaveAttribute("lang",scenario.locale==="ar"?"ar-EG":"de-DE");
              const fit=await field.evaluate(el=>{
                const box=el.getBoundingClientRect(),label=el.closest("label")!.getBoundingClientRect();
                const container=el.closest(".school-content")!.getBoundingClientRect();
                return box.left>=label.left-1&&box.right<=label.right+1&&box.left>=container.left-1&&box.right<=container.right+1;
              });
              expect(fit,"native field must fit its label, not just the viewport").toBe(true);
              const visual=page.locator('[id="'+hintId+'"]');
              await expect(visual).not.toBeEmpty();
              if(await field.inputValue()==="")await expect(visual).toContainText(scenario.locale==="ar"?/اختر/:/wählen/);
              else if(scenario.locale==="de")await expect(visual).not.toContainText(/December|October|January|February/);
            }
          }
          if(route==="fee-settings"){
            await billingTask.getByRole("button",{name:scenario.locale==="ar"?"رجوع":"Zurück",exact:true}).click();
            await expect(billingSwitch).toHaveCount(0);
            await expect(page.getByRole("heading",{name:billingHeading,exact:true})).toBeVisible();
          }
          const file=route.replace(/[^a-z0-9-]/g,"-");
          await page.screenshot({path:"qa-artifacts/ui-after/finance-"+scenario.actor+"-"+scenario.locale+"-"+file+"-"+width+"-"+theme+".png",animations:"disabled",fullPage:true});
          if(route==="fee-settings"){
            const tariff=page.getByRole("button",{name:scenario.locale==="ar"?"التعريفات":"Gebührentarife",exact:true});
            const payer=page.getByRole("button",{name:scenario.locale==="ar"?"مسؤول السداد":"Zahlungspflichtige Person",exact:true});
            for(const button of [tariff,payer]){
              await expect(button).toBeVisible();
              const fits=await button.evaluate(el=>{
                const box=el.getBoundingClientRect(),range=document.createRange();
                range.selectNodeContents(el);
                return box.height>=44&&[...range.getClientRects()].every(r=>r.left>=box.left-1&&r.right<=box.right+1&&r.top>=box.top-1&&r.bottom<=box.bottom+1);
              });
              expect(fits,"fee settings label stays inside its own touch target").toBe(true);
            }
            if(width>=320&&width<=430){
              const a=await tariff.boundingBox(),b=await payer.boundingBox();
              expect(Math.abs(a!.y-b!.y),"compact fee tabs share one row").toBeLessThanOrEqual(1);
            }
            await payer.scrollIntoViewIfNeeded();
            await expect(payer).toBeInViewport();
            await page.screenshot({path:"qa-artifacts/ui-after/finance-action-"+scenario.actor+"-"+scenario.locale+"-fee-settings-"+width+"-"+theme+".png",animations:"disabled"});
          }
          if(route==="issue-invoices"||route==="record-payment?advanced=1"){
            const action=page.locator(".school-content button[type=submit].primary-button").last();
            await action.scrollIntoViewIfNeeded();
            await expect(action).toBeInViewport();
            const visible=await action.evaluate(el=>{const a=el.getBoundingClientRect(),c=document.querySelector(".school-content")!.getBoundingClientRect();return a.top>=c.top-1&&a.bottom<=c.bottom+1;});
            expect(visible).toBe(true);
            await page.screenshot({path:"qa-artifacts/ui-after/finance-action-"+scenario.actor+"-"+scenario.locale+"-"+file+"-"+width+"-"+theme+".png",animations:"disabled"});
          }
          } finally { await page.close(); }
        }
      }
    } finally { await school.close(); }
  });
  });
}

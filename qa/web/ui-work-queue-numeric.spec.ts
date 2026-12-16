import {mkdir,writeFile} from "node:fs/promises";
import {expect,test} from "@playwright/test";
import {queuePageSchema,workQueuesSchema} from "../../packages/contracts/src/school/work-queues";
import {setUpCalendar} from "../fixtures/calendar";
import {schoolClock} from "../fixtures/clock";
import {schoolFixtures} from "../fixtures/school";
import {fixtureApi} from "../support/api";
import {browserOptionsFor} from "../support/editor-platform";
import {localOrigin,performanceProduction} from "../support/target";

const profile=process.env.QA_V3_WORK_QUEUE_NUMERIC_PROFILE??"ios";
const adapter=profile==="firefox"?"web":profile;
const queue="family_imports";
const summaryPath="/api/v1/school/work-queues";
const itemPath=summaryPath+"/"+queue;
const asOf=schoolClock.day;
const text={
  de:{label:"Offene Familienimporte",disclosure:"Alle Aufgaben",empty:"Für dieses Datum liegen keine offenen Aufgaben vor.",dir:"ltr"},
  ar:{label:"دفعات استيراد مفتوحة",disclosure:"كل المهام",empty:"لا توجد مهام مفتوحة في هذا التاريخ.",dir:"rtl"},
} as const;

test("UI-T12-13 actual Admin Tasks distinguishes a held provider count and a confirmed zero for Family Imports",async({browser,browserName})=>{
  test.setTimeout(115_000);
  expect(browserName).toBe(profile==="firefox"?"firefox":profile==="ios"?"webkit":"chromium");
  const school=schoolFixtures();
  const observations:Array<{
    locale:string;providerSummaryHeld:number;pendingNumericOutputs:number;confirmedFamilyImportCount:number;
    localizedZero:true;initiallyDisclosed:false;detailItems:number;scopeRetained:true;writeAttempts:number;
  }>=[];
  try{
    await school.seed();
    const token=await school.bearer("admin","admin");
    await setUpCalendar(school,token);
    // This disposable fixture creates no import batch. Require the exact signed
    // provider key to return ready:0; never choose whichever queue happens to be empty.
    const options={token,persona:"admin" as const};
    const readSummary=async()=>workQueuesSchema.parse((await fixtureApi(school,`/school/work-queues?asOf=${asOf}`,options)).payload.data);
    const readDetail=async()=>queuePageSchema.parse((await fixtureApi(school,`/school/work-queues/${queue}?asOf=${asOf}`,options)).payload.data);
    const before=await readSummary();
    const detailBefore=await readDetail();
    const expected=before.queues.find(row=>row.key===queue);
    expect(before.asOf).toBe(asOf);
    expect(expected).toEqual({key:queue,route:"/school/home/queues/family_imports",filters:{asOf},state:"ready",count:0});
    expect(detailBefore).toEqual({asOf,items:[]});

    await mkdir("qa-artifacts/ui-after",{recursive:true});
    await mkdir("qa-artifacts/ui-manifests",{recursive:true});
    for(const locale of ["de","ar"] as const){
      const presentation=text[locale];
      const context=await browser.newContext({...browserOptionsFor(adapter),baseURL:localOrigin,serviceWorkers:"block"});
      let release!:()=>void;
      const held=new Promise<void>(resolve=>{release=resolve;});
      let heldResponses=0;
      let open=false;
      let invalidHeldProvider=false;
      let writeAttempts=0;
      try{
        await context.addCookies([{name:performanceProduction?"__Host-madrasty-session":"madrasty-session",value:token,
          url:localOrigin,httpOnly:true,secure:performanceProduction,sameSite:"Lax"},
          {name:"madrasty-ui-locale",value:locale,url:localOrigin}]);
        await context.route(url=>url.origin===localOrigin&&url.pathname.startsWith("/api/v1/"),async route=>{
          const request=route.request();
          if(!["GET","HEAD","OPTIONS"].includes(request.method())){
            writeAttempts++;
            await route.abort();
            return;
          }
          if(new URL(request.url()).pathname!==summaryPath||open){await route.continue();return;}
          try{
            const response=await route.fetch();
            const summary=workQueuesSchema.parse((await response.json()).data);
            const row=summary.queues.find(item=>item.key===queue);
            // Real signed response untouched. Fail rather than fabricate an
            // unavailable row, change the body, or force a database error.
            invalidHeldProvider ||= response.status()!==200||summary.asOf!==asOf||
              request.headers()["x-school-persona"]!=="admin"||row?.state!=="ready"||row.count!==0;
            heldResponses++;
            await held;
            await route.fulfill({response});
          }catch(error){
            if(!open)invalidHeldProvider=true;
            await route.abort().catch(()=>{});
          }
        });
        const page=await context.newPage();
        const main=page.locator("#school-content");
        const tasks=`/${locale}/school/home/tasks?asOf=${asOf}`;
        await page.goto(tasks,{waitUntil:"domcontentloaded"});
        await expect(page.locator("html")).toHaveAttribute("dir",presentation.dir);
        await expect(page.locator(".school-shell")).toHaveAttribute("data-platform",adapter);
        await expect(page.locator(".school-shell")).toHaveAttribute("data-persona","admin");
        await expect.poll(()=>heldResponses>0||invalidHeldProvider,{timeout:15_000}).toBe(true);
        expect(invalidHeldProvider,"actual signed browser provider payload must be valid").toBe(false);
        const unknown=main.locator('[data-async-state="loading"]');
        // Wait for the real visible slow-read status (not a synthetic clock or error).
        await expect(unknown).toBeVisible({timeout:10_000});
        const link=main.locator(`a.group-row[href="/${locale}${expected!.route}?asOf=${asOf}"]`);
        await expect(link).toHaveCount(0);
        const unknownCounts=main.locator(".confirmed-number");
        await expect(unknownCounts).toHaveCount(0);
        await unknown.screenshot({path:`qa-artifacts/ui-after/work-queue-numeric-${profile}-${locale}-pending.png`,animations:"disabled"});
        const pendingNumericOutputs=await unknownCounts.count();
        const providerSummaryHeld=heldResponses;
        open=true;
        release();

        await expect(unknown).toHaveCount(0);
        const disclosure=main.locator(".admin-start-zero");
        const reveal=disclosure.locator("summary");
        await expect(reveal).toHaveText(presentation.disclosure);
        await expect(link).not.toBeVisible();
        const activate=(locator:typeof link)=>adapter==="web"?locator.click():locator.tap();
        await activate(reveal);
        await expect(link).toBeVisible();
        await expect(link).toContainText(presentation.label);
        const output=link.locator("bdi.confirmed-number");
        const zero=await page.evaluate(lang=>new Intl.NumberFormat(lang,{maximumFractionDigits:0}).format(0),locale);
        await expect(output).toHaveText(zero);
        await link.screenshot({path:`qa-artifacts/ui-after/work-queue-numeric-${profile}-${locale}-zero.png`,animations:"disabled"});
        const response=page.waitForResponse(item=>new URL(item.url()).pathname===itemPath&&
          new URL(item.url()).searchParams.get("asOf")===asOf&&item.request().method()==="GET");
        await activate(link);
        const loaded=await response;
        expect(loaded.status()).toBe(200);
        expect(queuePageSchema.parse((await loaded.json()).data)).toEqual(detailBefore);
        await expect(page).toHaveURL(new URL(`/${locale}${expected!.route}?asOf=${asOf}`,localOrigin).href);
        await expect(main.getByRole("heading",{level:1,name:presentation.label,exact:true})).toBeVisible();
        const details=main.getByRole("region",{name:presentation.label,exact:true});
        await expect(details.locator('[data-async-state="empty"][role="status"]')).toHaveText(presentation.empty);
        await expect(details.locator("time")).toHaveAttribute("datetime",asOf);
        await expect(details.locator("ul.group-list a")).toHaveCount(0);
        await details.screenshot({path:`qa-artifacts/ui-after/work-queue-numeric-${profile}-${locale}-empty.png`,animations:"disabled"});

        const verified=await readSummary();
        expect(verified.asOf).toBe(before.asOf);
        expect(verified.queues.find(row=>row.key===queue)).toEqual(expected);
        expect(await readDetail()).toEqual(detailBefore);
        expect(writeAttempts).toBe(0);
        observations.push({locale,providerSummaryHeld,pendingNumericOutputs,confirmedFamilyImportCount:0,
          localizedZero:true,initiallyDisclosed:false,detailItems:0,scopeRetained:true,writeAttempts});
      }finally{
        open=true;
        release();
        await context.close();
      }
    }
    await writeFile(`qa-artifacts/ui-manifests/work-queue-numeric-${profile}.json`,JSON.stringify({
      caseId:"UI-T12-13",owner:"WF-077",profile,queue,fixture:"signed-isolated-configured-school-no-imports",observations,
    }));
  }finally{await school.close();}
});

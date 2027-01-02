import {mkdir,writeFile} from "node:fs/promises";
import {expect,test} from "@playwright/test";
import {setUpCalendar} from "../fixtures/calendar";
import {schoolFixtures} from "../fixtures/school";
import {fixtureApi} from "../support/api";
import {browserOptionsFor} from "../support/editor-platform";
import {localOrigin,performanceProduction} from "../support/target";

const adapter=process.env.QA_V3_CALENDAR_MODAL_FOCUS_ADAPTER??"android";
test.use({...browserOptionsFor(adapter),serviceWorkers:"block"});

test("UI-T07-01 actual Calendar weekdays dialog wraps keyboard focus and isolates its background",async({page,context,browserName})=>{
  test.setTimeout(90_000);
  expect(browserName).toBe(adapter==="ios"?"webkit":"chromium");
  const school=schoolFixtures();
  const writes:string[]=[];
  try{
    await school.seed();
    const admin=await school.bearer("admin","admin");
    const {year}=await setUpCalendar(school,admin);
    const readYear=async()=>{
      const {payload}=await fixtureApi(school,"/school/years",{token:admin,persona:"admin"});
      const record=(payload.data as {id:string;revision:number;teachingWeekdays:number[]}[]).find(row=>row.id===year.id);
      expect(record,"the authorized synthetic Calendar year").toBeTruthy();
      return record!;
    };
    const before=await readYear();
    await context.addCookies([{
      name:performanceProduction?"__Host-madrasty-session":"madrasty-session",value:admin,
      url:localOrigin,httpOnly:true,secure:performanceProduction,sameSite:"Lax",
    }]);
    // No browser school write is expected or allowed; the fixture setup is already complete.
    await context.route(url=>url.origin===localOrigin&&url.pathname.startsWith("/api/v1/school/"),async route=>{
      const request=route.request(),method=request.method();
      if(method!=="GET"&&method!=="HEAD"&&method!=="OPTIONS"){
        writes.push(method+" "+new URL(request.url()).pathname);
        await route.abort();
      }else await route.continue();
    });

    await mkdir("qa-artifacts/ui-after",{recursive:true});
    const locales:string[]=[];
    let modalWrapCycles=0,modalBackgroundRejected=0,enterReturns=0,escapeReturns=0;
    for(const sample of [
      {locale:"de",dir:"ltr",title:"Schuljahr und Kalender",weekdays:"Reguläre Unterrichtstage",close:"Schließen",save:"Speichern",newYear:"Neues Schuljahr"},
      {locale:"ar",dir:"rtl",title:"السنة الدراسية والتقويم",weekdays:"تعديل أيام الدراسة",close:"إغلاق",save:"حفظ",newYear:"سنة دراسية جديدة"},
    ] as const){
      const path=`/${sample.locale}/school/more/calendar`;
      expect((await page.goto(path))?.status()).toBe(200);
      await expect(page.locator("html")).toHaveAttribute("lang",sample.locale);
      await expect(page.locator("html")).toHaveAttribute("dir",sample.dir);
      await expect(page.locator(".school-shell")).toHaveAttribute("data-platform",adapter);
      await expect(page.getByRole("heading",{level:1,name:sample.title,exact:true})).toBeVisible();

      const opener=page.getByRole("button",{name:sample.weekdays,exact:true});
      const outside=page.getByRole("button",{name:sample.locale==="de"?"Schuljahr-Optionen":"خيارات السنة الدراسية",exact:true});
      await expect(outside).toBeEnabled();
      await expect(outside).toBeVisible();
      // Keep that exact real button after the modal makes it inaccessible.
      // includeHidden changes Playwright's name computation for the
      // decorative aria-hidden plus; it is not the normal accessible name.
      const backgroundButton=await outside.elementHandle();
      if(adapter==="web")await opener.click();else await opener.tap();

      const dialog=page.getByRole("dialog",{name:sample.weekdays,exact:true});
      const first=dialog.getByRole("button",{name:sample.close,exact:true});
      const last=dialog.getByRole("button",{name:sample.save,exact:true});
      await expect(page.locator("dialog:modal")).toHaveCount(1);
      await expect(dialog).toBeVisible();
      await expect(first).toBeFocused();
      await expect(last).toBeEnabled();
      for(let cycle=0;cycle<2;cycle++){
        // Use the browser keyboard, not locator focus or synthetic DOM events, at both edges.
        await page.keyboard.press("Shift+Tab");
        await expect(last).toBeFocused();
        await page.keyboard.press("Tab");
        await expect(first).toBeFocused();
        modalWrapCycles++;
      }
      await dialog.screenshot({
        path:`qa-artifacts/ui-after/calendar-modal-focus-loop-${adapter}-${sample.locale}.png`,animations:"disabled",timeout:8000,
      });

      // The background button is a real enabled school-year options action. Its direct focus attempt
      // must be rejected by top-layer inertness; a real keyboard activation still hits Close.
      const background=await backgroundButton.evaluate(button=>{
        (button as HTMLButtonElement).focus();
        return {connected:button.isConnected,focused:button===button.ownerDocument.activeElement};
      });
      expect(background).toEqual({connected:true,focused:false});
      modalBackgroundRejected++;
      await backgroundButton.dispose();
      await expect(first).toBeFocused();
      await expect(page.locator("dialog:modal")).toHaveCount(1);
      await page.keyboard.press("Enter");
      await expect(page.locator("dialog:modal")).toHaveCount(0);
      await expect(page.getByRole("dialog",{name:sample.newYear,exact:true})).toHaveCount(0);
      await expect(opener).toBeFocused();
      await expect(page).toHaveURL(new URL(path,localOrigin).href);

      enterReturns++;
      // Verify the same localized control reopens the existing clean dialog,
      // and use real Escape rather than calling its dismiss handler.
      await page.keyboard.press("Enter");
      await expect(page.locator("dialog:modal")).toHaveCount(1);
      await expect(dialog).toBeVisible();
      await expect(first).toHaveAccessibleName(sample.close);
      await expect(first).toBeFocused();
      await page.keyboard.press("Escape");
      await expect(page.locator("dialog:modal")).toHaveCount(0);
      await expect(dialog).toBeHidden();
      await expect(page.getByRole("dialog",{name:sample.newYear,exact:true})).toHaveCount(0);
      await expect(opener).toBeFocused();
      await expect(page).toHaveURL(new URL(path,localOrigin).href);
      expect(await readYear()).toEqual(before);
      escapeReturns++;
      locales.push(sample.locale);
    }
    expect(await readYear()).toEqual(before);
    expect(writes).toEqual([]);
    await mkdir("qa-artifacts/ui-manifests",{recursive:true});
    await writeFile(`qa-artifacts/ui-manifests/calendar-modal-focus-loop-${adapter}.json`,JSON.stringify({
      caseId:"UI-T07-01",profile:adapter,locales,fixture:"isolated-calendar-year-admin",
      modalWrapCycles,modalBackgroundRejected,enterReturns,escapeReturns,naturalOpenerFocus:true,sameYearRevision:true,writeCount:writes.length,
    }));
  }finally{
    try{expect(writes,"no browser Calendar/school write during the keyboard diagnostic").toEqual([]);}
    finally{await school.close();}
  }
});

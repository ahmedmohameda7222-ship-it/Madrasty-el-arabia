import { mkdir } from "node:fs/promises";
import { expect,test } from "@playwright/test";
import { schoolFixtures } from "../fixtures/school";
import { setUpCalendar } from "../fixtures/calendar";
import { localOrigin } from "../support/target";
import { fixtureApi } from "../support/api";
import { browserOptionsFor } from "../support/editor-platform";

const adapter=process.env.QA_V3_PUBLISH_DIRTY_ADAPTER??"web";
test.use({...browserOptionsFor(adapter),serviceWorkers:"block"});

test("UI-T04-04 the actual unsigned news draft is preserved on Back cancel without publishing",async({page,context})=>{
  test.setTimeout(75_000);
  const school=schoolFixtures();
  try{
    await school.seed();
    const admin=await school.bearer("admin","admin");
    await setUpCalendar(school,admin);
    await context.addCookies([{name:"madrasty-session",value:admin,url:localOrigin,httpOnly:true,sameSite:"Lax"}]);
    let writes=0;
    page.on("request",r=>{if(new URL(r.url()).pathname.startsWith("/api/v1/news")&&r.method()!=="GET")writes++;});
    const title="Synthetischer ungespeicherter QA-Entwurf";
    const [publishingRead]=await Promise.all([
      page.waitForResponse(r=>new URL(r.url()).pathname==="/api/v1/school/publishing-options"&&r.request().method()==="GET",{timeout:30000}),
      page.goto("/de/school/more/updates",{waitUntil:"domcontentloaded"}),
    ]);
    expect(publishingRead.ok(),"current publishing-options request must succeed").toBe(true);
    expect((await publishingRead.json()).data.schoolWide).toBe(true);
    await expect(page).toHaveURL(/\/de\/school\/more\/updates(?:\?|$)/,{timeout:30000});
    await expect(page.locator(".school-shell")).toHaveAttribute("data-platform",adapter);
    const create=page.locator("#admin-news-create");
    await expect(create).toHaveAttribute("href","/de/school/more/news?create=1&from=updates",{timeout:30000});
    await create.click();
    await expect(page).toHaveURL(/\/school\/more\/news\?create=1&from=updates$/,{timeout:30000});
    const field=page.getByLabel("Titel",{exact:true});
    await page.getByRole("combobox",{name:"Zielgruppe",exact:true}).selectOption("school");
    await field.fill(title);
    await page.getByLabel("Text",{exact:true}).fill("Lokaler synthetischer Test ohne Veröffentlichung.");
    const back=page.getByRole("button",{name:"Zurück",exact:true});
    const where=page.url();
    await expect(back).toBeVisible();
    await mkdir("qa-artifacts/ui-after",{recursive:true});
    await page.screenshot({path:"qa-artifacts/ui-after/publishing-dirty-"+adapter+"-before.png",animations:"disabled"});
    await back.click();
    await page.screenshot({path:"qa-artifacts/ui-after/publishing-dirty-"+adapter+"-back.png",animations:"disabled"});
    const dialog=page.getByRole("dialog",{name:/Nicht gespeicherte Änderungen verwerfen|Ungespeicherte Änderungen verwerfen/});
    await expect(dialog).toBeVisible({timeout:8_000});
    await dialog.getByRole("button",{name:/Abbrechen|Weiter bearbeiten/}).click();
    await expect(dialog).toHaveCount(0);
    await expect(page).toHaveURL(where);
    await expect(field).toHaveValue(title);
    await expect(back).toBeFocused();
    const shellBack=page.locator(".school-shell").getByRole("link",{name:/^Zurück.*Aktuelles/});
    if(await shellBack.count()===1){
      await shellBack.click();
      await expect(dialog).toBeVisible();
      await dialog.getByRole("button",{name:/Abbrechen|Weiter bearbeiten/}).click();
      await expect(shellBack).toBeFocused();
      await expect(page).toHaveURL(where);
      await expect(field).toHaveValue(title);
    }
    const supportsHistoryGuard=await page.evaluate(()=>Boolean((window as Window&{navigation?:EventTarget}).navigation));
    if(supportsHistoryGuard){
      await page.evaluate(()=>history.back());
      await expect(dialog).toBeVisible();
      await dialog.getByRole("button",{name:/Abbrechen|Weiter bearbeiten/}).click();
      await expect(page).toHaveURL(where);
      await expect(field).toHaveValue(title);
    }
    await back.click();
    await dialog.getByRole("button",{name:"Änderungen verwerfen",exact:true}).click();
    await expect(field).toHaveCount(0);
    const managed=(await fixtureApi(school,"/news?view=managed&limit=100",{token:admin,persona:"admin"})).payload.data;
    expect(managed.some((record:{copy?:{de?:{title?:string}}})=>record.copy?.de?.title===title)).toBe(false);
    expect(writes).toBe(0);
  }finally{await school.close();}
});

import { mkdir } from "node:fs/promises";
import { expect,test } from "@playwright/test";
import { setUpCalendar } from "../fixtures/calendar";
import { schoolFixtures } from "../fixtures/school";
import { localOrigin } from "../support/target";
import { fixtureApi } from "../support/api";
import { browserOptionsFor } from "../support/editor-platform";

const adapter=process.env.QA_V3_CALENDAR_DIRTY_ADAPTER??"web";
test.use({...browserOptionsFor(adapter),serviceWorkers:"block"});

test("UI-T04-04 exact Calendar weekdays modal cancel keeps stage and focus without mutation",async({page,context})=>{
  test.setTimeout(75_000);
  const school=schoolFixtures();
  try{
    await school.seed();
    const admin=await school.bearer("admin","admin");
    const {year}=await setUpCalendar(school,admin);
    const target="/school/years/"+year.id;
    const updated=async()=>((await fixtureApi(school,"/school/years",{token:admin,persona:"admin"})).payload.data as {id:string;revision:number;teachingWeekdays:number[]}[]).find(row=>row.id===year.id)!;
    const baseline=await updated();
    expect(baseline.teachingWeekdays).toEqual([1,2,3,4,5,6,7]);
    await context.addCookies([
      {name:"madrasty-session",value:admin,url:localOrigin,httpOnly:true,sameSite:"Lax"},
      {name:"madrasty-csrf",value:"a".repeat(64),url:localOrigin,sameSite:"Lax"},
    ]);
    let writes=0;
    page.on("request",request=>{if(new URL(request.url()).pathname==="/api/v1"+target&&request.method()==="PATCH")writes++;});
    await page.goto("/de/school/more/calendar");
    await expect(page.locator(".school-shell")).toHaveAttribute("data-platform",adapter);
    const opener=page.getByRole("button",{name:"Reguläre Unterrichtstage",exact:true});
    await opener.click();
    const dialog=page.getByRole("dialog",{name:"Reguläre Unterrichtstage",exact:true});
    const sunday=dialog.locator('button[title="Sonntag"]');
    await expect(sunday).toHaveAttribute("aria-pressed","true");
    await sunday.focus();
    await sunday.press("Space");
    await expect(sunday).toHaveAttribute("aria-pressed","false");
    await expect(sunday).toBeFocused();
    await page.keyboard.press("Escape");
    const prompt=page.getByRole("dialog",{name:"Nicht gespeicherte Änderungen verwerfen?",exact:true});
    await expect(prompt).toBeVisible();
    const keep=prompt.getByRole("button",{name:"Zurück",exact:true});
    await expect(keep).toBeFocused();
    await keep.click();
    await expect(prompt).toHaveCount(0);
    await expect(sunday).toHaveAttribute("aria-pressed","false");
    await mkdir("qa-artifacts/ui-after",{recursive:true});
    await page.screenshot({path:"qa-artifacts/ui-after/calendar-dirty-modal-"+adapter+"-kept.png",animations:"disabled"});
    await expect(sunday).toBeFocused();
    await dialog.getByRole("button",{name:"Schließen",exact:true}).click();
    await expect(prompt).toBeVisible();
    await prompt.getByRole("button",{name:"Änderungen verwerfen",exact:true}).click();
    await expect(dialog).toHaveCount(0);
    await expect(opener).toBeFocused();
    expect(writes).toBe(0);
    expect(await updated()).toEqual(baseline);
  }finally{await school.close();}
});

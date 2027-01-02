import { mkdir } from "node:fs/promises";
import { expect,test } from "@playwright/test";
import { schoolFixtures } from "../fixtures/school";
import { setUpCalendar } from "../fixtures/calendar";
import { localOrigin } from "../support/target";
import { fixtureApi } from "../support/api";
import { browserOptionsFor } from "../support/editor-platform";

const adapter=process.env.QA_V3_CLASS_DIRTY_ADAPTER??"android";
test.use({...browserOptionsFor(adapter),serviceWorkers:"block"});

test("UI-T04-04 exact Class editor retains its staged fields when closing or choosing another class",async({page,context})=>{
  test.setTimeout(75_000);
  const school=schoolFixtures();
  try{
    await school.seed();
    const admin=await school.bearer("admin","admin");
    const {year,apple,berry}=await setUpCalendar(school,admin);
    const read=async()=>((await fixtureApi(school,"/school/classes?yearId="+year.id+"&limit=100",{token:admin,persona:"admin"}))
      .payload.data as {id:string;nameDe:string;capacity:number;revision:number}[]).find(row=>row.id===apple.id)!;
    const original=await read();
    expect(original.nameDe).toBe("Klasse A");
    await context.addCookies([
      {name:"madrasty-session",value:admin,url:localOrigin,httpOnly:true,sameSite:"Lax"},
      {name:"madrasty-csrf",value:"a".repeat(64),url:localOrigin,sameSite:"Lax"},
    ]);
    let writes=0;
    page.on("request",r=>{
      if(new URL(r.url()).pathname.startsWith("/api/v1/school/classes")&&!["GET","HEAD"].includes(r.method()))writes++;
    });
    await page.goto("/de/school/more/classes?year="+year.id+"&class="+apple.id);
    await expect(page.locator(".school-shell")).toHaveAttribute("data-platform",adapter);
    await expect(page.locator(".school-shell")).toHaveAttribute("data-persona","admin");
    const where=page.url();
    const panel=page.locator("details.class-settings-toggle");
    const open=panel.locator("summary").filter({hasText:"Klassendaten bearbeiten"});
    const name=panel.getByRole("textbox",{name:"Name auf Deutsch",exact:true});
    const capacity=panel.getByRole("spinbutton",{name:"Plätze",exact:true});
    await page.locator("#classes-directory-options").click();
    const picker=page.getByRole("combobox",{name:"Klassen",exact:true});
    const confirm=page.getByRole("dialog",{name:"Nicht gespeicherte Änderungen verwerfen?",exact:true});
    const discard=confirm.getByRole("button",{name:"Änderungen verwerfen",exact:true});
    const keep=confirm.getByRole("button",{name:"Abbrechen",exact:true});
    await open.click();
    await expect(name).toHaveValue(original.nameDe);
    await open.click();
    await expect(name).toHaveCount(0);
    await expect(confirm).toHaveCount(0);
    await open.click();
    const staged="QA nur im lokalen Klassenentwurf";
    await name.fill(staged);
    await capacity.fill("19");
    await expect(picker).toHaveValue(apple.id);
    await open.click();
    await mkdir("qa-artifacts/ui-after",{recursive:true});
    try{await expect(confirm).toBeVisible({timeout:5000});}
    finally{await page.screenshot({path:"qa-artifacts/ui-after/class-dirty-"+adapter+"-disclosure.png",animations:"disabled"});}
    await keep.click();
    await expect(open).toBeFocused();
    await expect(name).toHaveValue(staged);
    await expect(capacity).toHaveValue("19");
    await expect(page).toHaveURL(where);
    if(await picker.isEnabled()){
      await picker.selectOption(berry.id);
      await expect(confirm).toBeVisible();
      await keep.click();
      await expect(picker).toHaveValue(apple.id);
      await expect(name).toHaveValue(staged);
      await expect(capacity).toHaveValue("19");
      await expect(page).toHaveURL(where);
    }
    await open.click();
    await discard.click();
    await expect(name).toHaveCount(0);
    await open.click();
    await expect(name).toHaveValue(original.nameDe);
    await expect(capacity).toHaveValue(String(original.capacity));
    expect(writes).toBe(0);
    expect(await read()).toEqual(original);
  }finally{await school.close();}
});

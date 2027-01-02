import { mkdir } from "node:fs/promises";
import { expect,test } from "@playwright/test";
import { schoolFixtures } from "../fixtures/school";
import { setUpCalendar } from "../fixtures/calendar";
import { localOrigin } from "../support/target";
import { fixtureApi } from "../support/api";
import { browserOptionsFor } from "../support/editor-platform";

const adapter=process.env.QA_V3_EXCUSE_DIRTY_ADAPTER??"web";
test.use({...browserOptionsFor(adapter),serviceWorkers:"block"});

test("UI-T04-04 the actual Guardian excuse keeps its authorized device draft through Back without submission",async({page,context})=>{
  test.setTimeout(75_000);
  const school=schoolFixtures();
  try{
    await school.seed();
    const admin=await school.bearer("admin","admin");
    const {ids}=await setUpCalendar(school,admin);
    const guardian=await school.bearer("guardian-de","guardian");
    const path="/children/"+ids.ahmed+"/attendance/excuses";
    const snapshot=async()=> (await fixtureApi(school,path,{token:guardian,persona:"guardian"})).payload.data;
    const initial=await snapshot();
    expect(initial.child.id).toBe(ids.ahmed);
    expect(initial.teachingDay).toBe(true);
    expect(initial.receipts).toHaveLength(0);
    await context.addCookies([{name:"madrasty-session",value:guardian,url:localOrigin,httpOnly:true,sameSite:"Lax"}]);
    let writes=0;
    page.on("request",request=>{if(new URL(request.url()).pathname==="/api/v1"+path&&request.method()!=="GET")writes++;});
    await page.goto("/de/school/children",{timeout:25_000});
    const shell=page.locator(".school-shell");
    await expect(shell).toHaveAttribute("data-platform",adapter);
    const entry=page.getByRole("link",{name:"Abwesenheit entschuldigen",exact:true});
    await entry.click();
    await expect(page).toHaveURL(url=>url.pathname.endsWith("/"+ids.ahmed+"/excuse"));
    const reason=page.getByRole("textbox",{name:"Grund der Abwesenheit"});
    const staged="Synthetischer QA-Entwurf, nicht gesendet";
    await reason.fill(staged);
    await expect(page.getByText("Entschuldigung nicht gesendet",{exact:true})).toHaveCount(0);
    const selector=page.getByLabel("Tag der Abwesenheit");
    await expect(selector).toHaveValue(initial.schoolDate);
    expect(await selector.locator("option").evaluateAll(options=>options.map(option=>(option as HTMLOptionElement).value))).toEqual(initial.lessonDates);
    const next=initial.lessonDates.find((date:string)=>date!==initial.schoolDate);expect(next).toBeTruthy();
    const exactDateRequest=`**/api/v1${path}?date=${next}`;
    let release!:()=>void;const hold=new Promise<void>(resolve=>{release=resolve;});
    await page.route(exactDateRequest,async route=>{await hold;await route.continue();});
    try{
      await selector.selectOption(next);
      await expect(page.getByRole("button",{name:"Entschuldigung an die Schule senden"})).toHaveCount(0);
    }finally{release();}
    await expect(selector).toHaveValue(next);await expect(reason).toHaveValue("");
    await selector.selectOption(initial.schoolDate);await expect(reason).toHaveValue(staged);
    await expect(page.locator("nav.school-nav")).toHaveCount(0);
    const back=page.getByRole("link",{name:/^Zurück.*Kinder/});
    await expect(back).toHaveCount(1);
    await back.click();
    await expect(page).toHaveURL(url=>url.pathname==="/de/school/children");
    await entry.click();
    await expect(reason).toHaveValue(staged);
    await expect(page.getByLabel("Tag der Abwesenheit")).toHaveValue(initial.schoolDate);
    await expect(page.getByText("Entschuldigung nicht gesendet",{exact:true})).toHaveCount(0);
    expect((await snapshot()).receipts).toEqual(initial.receipts);
    expect(writes).toBe(0);
    await mkdir("qa-artifacts/ui-after",{recursive:true});
    await page.screenshot({path:"qa-artifacts/ui-after/excuse-draft-return-"+adapter+".png",animations:"disabled"});
  }finally{await school.close();}
});

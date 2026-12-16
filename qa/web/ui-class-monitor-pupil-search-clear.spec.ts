import {mkdir} from "node:fs/promises";
import {expect,test,type Locator} from "@playwright/test";
import {adminMonitorDashboard} from "../../packages/contracts/src/school/class-monitor";
import {schoolFixtures} from "../fixtures/school";
import {setUpCalendar} from "../fixtures/calendar";
import {fixtureApi} from "../support/api";
import {browserOptionsFor} from "../support/editor-platform";
import {localOrigin,performanceProduction} from "../support/target";

const adapter=process.env.QA_V3_MONITOR_PUPIL_CLEAR_ADAPTER??"android";
const browserOptions=browserOptionsFor(adapter);
test.use({...browserOptions,viewport:adapter==="web"?browserOptions.viewport:{width:320,height:844},serviceWorkers:"block"});

test("UI-T06-04 actual Class Monitor pupil Clear retains class scope and immediate local search",async({page,context,browserName})=>{
  test.setTimeout(110_000);
  expect(browserName).toBe(adapter==="ios"?"webkit":"chromium");
  const school=schoolFixtures();
  try{
    await school.seed();
    const token=await school.bearer("admin","admin"),auth={token,persona:"admin" as const};
    const {apple,berry,year,ids}=await setUpCalendar(school,token);
    const report=adminMonitorDashboard.parse((await fixtureApi(school,`/school/monitor/classes/${apple.id}`,auth)).payload.data);
    const other=adminMonitorDashboard.parse((await fixtureApi(school,`/school/monitor/classes/${berry.id}`,auth)).payload.data);
    const a=report.students.find(student=>student.studentId===ids.ahmed)!;
    const b=report.students.find(student=>student.studentId===ids.omar)!;
    const notInClass=other.students.find(student=>student.studentId===ids.other)!;
    expect(a?.number).toBeTruthy();
    expect(b?.name).toBeTruthy();
    expect(notInClass?.name).toBeTruthy();
    expect(a.number).not.toBe(b.number);
    const prefix=performanceProduction?"__Host-":"";
    const cookies={url:localOrigin,secure:performanceProduction,sameSite:"Lax" as const};
    const activate=(locator:Locator)=>adapter==="web"?locator.click():locator.tap();
    await mkdir("qa-artifacts/ui-after",{recursive:true});
    for(const entry of [
      {locale:"de",name:"Name oder Schülernummer suchen",root:"Klasse suchen",clear:"Suche leeren",
        empty:"Keine passenden Schüler",dir:"ltr",classView:"Klasse ansehen",back:"Zurück zu Klassen",heading:"Klassenübersicht"},
      {locale:"ar",name:"البحث باسم الطالب أو رقمه",root:"ابحث عن فصل",clear:"مسح البحث",
        empty:"لا يوجد طلاب مطابقون",dir:"rtl",classView:"عرض الفصل",back:"العودة إلى الفصول",heading:"متابعة الفصل"},
    ]){
      await context.addCookies([
        {...cookies,name:prefix+"madrasty-session",value:token,httpOnly:true},
        {...cookies,name:"madrasty-ui-locale",value:entry.locale},
      ]);
      await page.goto(`/${entry.locale}/school/more/oversight?year=${year.id}`);
      await expect(page.locator("html")).toHaveAttribute("dir",entry.dir);
      await expect(page.locator(".school-shell")).toHaveAttribute("data-platform",adapter);
      const root=page.getByRole("searchbox",{name:entry.root,exact:true});
      const classA=page.locator(`button[id="monitor-class-${apple.id}"]`);
      const classB=page.locator(`button[id="monitor-class-${berry.id}"]`);
      for(const [card,code] of [[classA,apple.code],[classB,berry.code]] as const){
        await expect(card).toBeVisible();
        await expect(card.getByText(code,{exact:true})).toBeVisible();
        await expect(card.getByText(entry.classView,{exact:true})).toBeVisible();
      }
      await root.fill(apple.code);
      await expect(classA).toBeVisible();
      await expect(classB).toHaveCount(0);
      await activate(classA);
      await expect(page.getByRole("heading",{name:entry.heading,exact:true})).toBeVisible();
      const input=page.getByRole("searchbox",{name:entry.name,exact:true}),clear=page.getByRole("button",{name:entry.clear,exact:true});
      const pupil=(name:string)=>page.getByText(name,{exact:true});
      await expect(input).toBeVisible();
      await expect(pupil(a.name)).toBeVisible();
      await expect(pupil(b.name)).toBeVisible();
      await expect(pupil(notInClass.name)).toHaveCount(0);
      const baseline=page.url();
      const monitored:string[]=[];
      const requests=(r:{method:()=>string;url:()=>string})=>{
        if(new URL(r.url()).pathname.startsWith("/api/v1/school/monitor/classes"))monitored.push(r.method());
      };
      page.on("request",requests);
      try{
        await input.fill(" "+a.number+" ");
        await expect(pupil(a.name)).toBeVisible();
        await expect(pupil(b.name)).toHaveCount(0);
        await input.fill(b.name);
        await expect(pupil(b.name)).toBeVisible();
        await expect(pupil(a.name)).toHaveCount(0);
        await input.fill("QA intentionally absent 4271");
        await expect(page.getByText(entry.empty,{exact:true})).toBeVisible();
        const inputBox=await input.boundingBox(),clearBox=await clear.boundingBox();
        expect(inputBox?.height).toBeGreaterThanOrEqual(adapter==="android"?56:48);
        expect(clearBox?.height).toBeGreaterThanOrEqual(adapter==="android"?48:44);
        expect(clearBox?.width).toBeGreaterThanOrEqual(adapter==="android"?48:44);
        await activate(clear);
        await expect(input).toBeFocused();
        await expect(input).toHaveValue("");
        await expect(clear).toHaveCount(0);
        await expect(pupil(a.name)).toBeVisible();
        await expect(pupil(b.name)).toBeVisible();
        await expect(pupil(notInClass.name)).toHaveCount(0);
        await expect(page).toHaveURL(baseline);
        expect(new URL(page.url()).searchParams.get("year")).toBe(year.id);
        expect(new URL(page.url()).searchParams.get("class")).toBe(apple.id);
        await input.locator("xpath=../..").screenshot({
          path:`qa-artifacts/ui-after/class-monitor-pupil-clear-${adapter}-${entry.locale}.png`,animations:"disabled",
        });
        expect(monitored).toEqual([]);
      }finally{page.off("request",requests);}
      await activate(page.getByRole("button",{name:entry.back,exact:true}));
      await expect(root).toHaveValue(apple.code);
      await expect(classA).toBeVisible();
      await expect(classB).toHaveCount(0);
    }
  }finally{await school.close();}
});

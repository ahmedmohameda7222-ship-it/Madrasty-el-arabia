import {mkdirSync} from "node:fs";
import {expect,test} from "@playwright/test";
import {enrollmentSchema} from "../../packages/contracts/src/school/enrollments";
import {schoolFixtures} from "../fixtures/school";
import {setUpCalendar} from "../fixtures/calendar";
import {fixtureApi} from "../support/api";
import {browserOptionsFor} from "../support/editor-platform";
import {localOrigin,performanceProduction} from "../support/target";

const adapter=process.env.QA_V3_CLASS_ROLLOVER_DIRTY_ADAPTER??"android";
test.use({...browserOptionsFor(adapter),serviceWorkers:"block"});

function plusDays(iso:string,days:number){
  const date=new Date(iso+"T12:00:00Z");
  date.setUTCDate(date.getUTCDate()+days);
  return date.toISOString().slice(0,10);
}

test("UI-T04-04 class rollover mapping guards the local School Year Rollover toggle",async({page,context,browserName})=>{
  test.setTimeout(100_000);
  expect(browserName).toBe(adapter==="ios"?"webkit":"chromium");
  const school=schoolFixtures();
  try{
    await school.seed();
    const token=await school.bearer("admin","admin");
    const {ids,year,command}=await setUpCalendar(school,token);
    // Match the existing real rollover domain fixture: two successive
    // non-overlapping years, with one eligible synthetic pupil to carry over.
    const weekdays=[1,2,3,4,5];
    const source=await command("/school/years","dirty-rollover-source",{
      startsOn:year.endsExclusive,endsExclusive:plusDays(year.endsExclusive,180),teachingWeekdays:weekdays,state:"active",
    });
    const target=await command("/school/years","dirty-rollover-target",{
      startsOn:source.endsExclusive,endsExclusive:plusDays(source.endsExclusive,180),teachingWeekdays:weekdays,state:"draft",
    });
    const sourceName="QA Rollover Ausgangsklasse",targetName="QA Rollover Zielklasse";
    const from=await command("/school/classes","dirty-rollover-from",{
      yearId:source.id,code:"QA_ROLL_BEFORE",nameAr:"فصل المصدر",nameDe:sourceName,capacity:5,
    });
    const to=await command("/school/classes","dirty-rollover-to",{
      yearId:target.id,code:"QA_ROLL_AFTER",nameAr:"فصل الوجهة",nameDe:targetName,capacity:5,
    });
    await command("/school/classes/"+from.id+"/enrollments","dirty-rollover-enroll",{
      studentIds:[ids.other],from:source.startsOn,revision:from.revision,
    });
    const auth={token,persona:"admin" as const};
    const get=async(path:string)=>(await fixtureApi(school,path,auth)).payload.data;
    const read=async()=>({
      years:await get("/school/years"),
      sourceClasses:await get("/school/classes?yearId="+source.id+"&limit=100"),
      targetClasses:await get("/school/classes?yearId="+target.id+"&limit=100"),
      enrollments:enrollmentSchema.array().parse(await get("/school/students/"+ids.other+"/enrollments")),
    });
    const authority=await read();
    expect(authority.enrollments.filter(item=>item.classId===from.id&&!item.voided)).toHaveLength(1);
    expect(authority.enrollments.some(item=>item.classId===to.id)).toBe(false);
    await context.addCookies([{
      name:performanceProduction?"__Host-madrasty-session":"madrasty-session",value:token,
      url:localOrigin,httpOnly:true,secure:performanceProduction,sameSite:"Lax",
    }]);
    const mutations:string[]=[];
    await context.route(url=>url.origin===localOrigin&&url.pathname.startsWith("/api/v1/school/"),async route=>{
      const request=route.request(),method=request.method();
      if(method!=="GET"&&method!=="HEAD"){
        mutations.push(method+" "+new URL(request.url()).pathname);
        await route.abort();
      }else await route.continue();
    });

    const response=await page.goto("/de/school/more/classes?year="+source.id+"&class="+from.id);
    expect(response?.status()).toBe(200);
    const shell=page.locator(".school-shell");
    await expect(shell).toHaveAttribute("data-platform",adapter);
    const caller=page.url();
    await page.locator("#classes-directory-options").click();
    const yearChoice=page.getByRole("combobox",{name:"Schuljahr",exact:true});
    const classChoice=page.getByRole("combobox",{name:"Klassen",exact:true});
    const toggle=page.getByRole("button",{name:"Schuljahreswechsel",exact:true});
    const panel=page.locator("section.auth-card").filter({has:page.getByRole("heading",{name:"Schuljahreswechsel",level:2,exact:true})});
    const targetChoice=panel.getByRole("combobox",{name:"Zielschuljahr",exact:true});
    const mapping=panel.getByRole("combobox",{name:from.code+" · "+sourceName,exact:true});
    const preview=panel.getByRole("button",{name:"Übernahme prüfen",exact:true});
    const dialog=page.getByRole("dialog",{name:"Nicht gespeicherte Änderungen verwerfen?",exact:true});
    async function assertCaller(){
      await expect(page).toHaveURL(caller);
      await expect(yearChoice).toHaveValue(source.id);
      await expect(classChoice).toHaveValue(from.id);
    }
    async function openPristine(){
      await toggle.click();
      await expect(panel).toBeVisible();
      await expect(targetChoice).toHaveValue("");
      await expect(mapping).toHaveCount(0);
      await expect(preview).toBeDisabled();
    }

    await assertCaller();
    await openPristine();
    await toggle.click();
    await expect(panel).toHaveCount(0);
    await expect(dialog).toHaveCount(0);
    await assertCaller();
    await openPristine();
    await targetChoice.selectOption(target.id);
    await expect(targetChoice).toHaveValue(target.id);
    await expect(mapping.locator('option[value="'+to.id+'"]')).toHaveText(to.code+" · "+targetName);
    await mapping.selectOption(to.id);
    await expect(mapping).toHaveValue(to.id);
    await expect(preview).toBeEnabled();
    // Selecting a target loads authorized choices; no preview or save ran.
    await expect(panel.getByText("Gespeichert",{exact:true})).toHaveCount(0);
    const assertSelectBounds=async()=>{
      await expect.poll(()=>panel.evaluate(section=>{
        const card=section.getBoundingClientRect(),style=getComputedStyle(section);
        const left=card.left+parseFloat(style.paddingLeft)+parseFloat(style.borderLeftWidth);
        const right=card.right-parseFloat(style.paddingRight)-parseFloat(style.borderRightWidth);
        return Array.from(section.querySelectorAll("select")).every(select=>{
          const rect=select.getBoundingClientRect();
          return rect.width>0&&rect.left>=left-1&&rect.right<=right+1;
        });
      })).toBe(true);
    };
    await assertSelectBounds();
    mkdirSync("qa-artifacts/ui-after",{recursive:true});
    const capture=(state:string)=>panel.screenshot({
      path:"qa-artifacts/ui-after/class-rollover-dirty-"+adapter+"-"+state+".png",
      animations:"disabled",
    });
    await capture("staged");
    try{
      await toggle.focus();
      await toggle.press("Enter");
      await expect(dialog).toBeVisible();
      await assertCaller();
      await dialog.getByRole("button",{name:"Abbrechen",exact:true}).click();
      await expect(toggle).toBeFocused();
      await expect(targetChoice).toHaveValue(target.id);
      await expect(mapping).toHaveValue(to.id);
      await expect(panel.getByText("Gespeichert",{exact:true})).toHaveCount(0);
      await assertSelectBounds();
      await capture("kept");
      await toggle.press("Enter");
      await dialog.getByRole("button",{name:"Änderungen verwerfen",exact:true}).click();
      await expect(panel).toHaveCount(0);
      await assertCaller();
      await openPristine();
    }finally{
      expect(mutations).toEqual([]);
      expect(await read()).toEqual(authority);
    }
  }finally{await school.close();}
});

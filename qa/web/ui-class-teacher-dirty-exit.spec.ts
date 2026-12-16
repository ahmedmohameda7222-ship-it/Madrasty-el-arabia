import {mkdirSync} from "node:fs";
import {expect,test} from "@playwright/test";
import {schoolFixtures} from "../fixtures/school";
import {setUpCalendar} from "../fixtures/calendar";
import {fixtureApi} from "../support/api";
import {browserOptionsFor} from "../support/editor-platform";
import {localOrigin,performanceProduction} from "../support/target";

const adapter=process.env.QA_V3_CLASS_TEACHER_DIRTY_ADAPTER??"android";
test.use({...browserOptionsFor(adapter),serviceWorkers:"block"});

test("UI-T04-04 class teacher assignment draft guards the real advanced assignments link",async({page,context,browserName})=>{
  test.setTimeout(100_000);
  expect(browserName).toBe(adapter==="ios"?"webkit":"chromium");
  const school=schoolFixtures();
  try{
    await school.seed();
    const token=await school.bearer("admin","admin");
    const {year,ids,command}=await setUpCalendar(school,token);
    const room=await command("/school/classes","dirty-class-teachers",{
      yearId:year.id,code:"QA_CLASS_TEAM",nameAr:"فصل المعلمين",nameDe:"QA Klassenlehrkräfte",capacity:20,
    });
    const auth={token,persona:"admin" as const};
    const read=async()=>(await fixtureApi(school,"/school/classes/"+room.id+"/assignments",auth)).payload.data;
    const before=await read();
    expect(before).toEqual([]);
    const staff=(await fixtureApi(school,"/school/staff?limit=100",auth)).payload.data as {id:string;accountId:string;role:string;disabled:boolean}[];
    const assigned=staff.find(item=>item.accountId===ids.teacher&&item.role==="teacher"&&!item.disabled);
    expect(assigned,"the known test teacher must have an enabled staff role").toBeTruthy();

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

    const response=await page.goto("/de/school/more/classes?year="+year.id+"&class="+room.id);
    expect(response?.status()).toBe(200);
    const shell=page.locator(".school-shell");
    await expect(shell).toHaveAttribute("data-platform",adapter);
    const caller=page.url();
    const advancedHref="/de/school/more/assignments?advanced=1&year="+year.id+"&class="+room.id;
    const advancedUrl=new URL(advancedHref,localOrigin).href;
    const owner=page.getByRole("region",{name:"Lehrkräfte dieser Klasse",exact:true});
    const add=owner.getByRole("button",{name:"Lehrkraft zuweisen",exact:true});
    const advanced=owner.getByRole("link",{name:"Zuordnungen und Vertretungen",exact:true});
    const teacher=owner.getByRole("combobox",{name:"Lehrkraft",exact:true});
    const extras=owner.locator("summary").filter({hasText:/^Erweiterte Einstellungen$/});
    const start=owner.getByLabel("Beginn",{exact:true});
    const end=owner.getByLabel("Ende",{exact:true});
    const form=owner.locator("form").filter({has:page.getByRole("combobox",{name:"Lehrkraft",exact:true})});
    const dialog=page.getByRole("dialog",{name:"Nicht gespeicherte Änderungen verwerfen?",exact:true});
    async function openAssignment(){
      await expect(page).toHaveURL(caller);
      await expect(add).toBeEnabled();
      await add.click();
      await expect(teacher).toHaveValue("");
      await expect(teacher.locator('option[value="'+assigned!.id+'"]')).toHaveCount(1);
      await expect(advanced).toHaveAttribute("href",advancedHref);
    }
    async function assertDestination(){
      await expect(page).toHaveURL(advancedUrl);
      await expect(page.getByRole("heading",{name:"Klasseneinsätze",level:2,exact:true})).toBeVisible();
      await expect(page.getByRole("combobox",{name:"Schuljahr",exact:true})).toHaveValue(year.id);
      await expect(page.getByRole("combobox",{name:"Klasse",exact:true})).toHaveValue(room.id);
      await expect(owner).toHaveCount(0);
    }

    await openAssignment();
    // Exercise the real primary input for this adapter; the dirty sequence
    // below separately locks the physical keyboard path.
    let destinationRequests=0;
    const observeDestination=(request:{url():string})=>{
      const target=new URL(request.url());
      if(target.origin===localOrigin&&target.pathname==="/de/school/more/assignments")destinationRequests++;
    };
    page.on("request",observeDestination);
    await advanced.evaluate(anchor=>{
      const hits:{event:string;onLink:boolean;trusted:boolean;prevented:boolean}[]=[];
      Reflect.set(window,"__qaClassAdvancedInput",hits);
      for(const type of ["pointerup","touchend","click"]){
        document.addEventListener(type,event=>{
          const onLink=event.composedPath().includes(anchor);
          // Snapshot after React/Next and the class-level guard process the event.
          requestAnimationFrame(()=>{
            if(hits.length<8)hits.push({event:type,onLink,trusted:event.isTrusted,prevented:event.defaultPrevented});
          });
        },{capture:true,once:true});
      }
    });
    try{
      if(adapter==="web")await advanced.click();else await advanced.tap();
      await assertDestination();
    }catch(failure){
      const input=await page.evaluate(()=>Reflect.get(window,"__qaClassAdvancedInput")??null).catch(()=>null);
      console.warn("Clean advanced assignment link:",JSON.stringify({input,destinationRequests,
        stillAtCaller:page.url()===caller,discardVisible:await dialog.isVisible().catch(()=>false)}));
      throw failure;
    }finally{
      page.off("request",observeDestination);
    }
    await expect(dialog).toHaveCount(0);
    await page.goBack();
    await openAssignment();
    await teacher.selectOption(assigned!.id);
    await extras.click();
    const originalStart=await start.inputValue();
    const d=new Date(await end.inputValue()+"T12:00:00Z");
    d.setUTCDate(d.getUTCDate()-1);
    const changedEnd=d.toISOString().slice(0,10);
    expect(changedEnd>originalStart).toBe(true);
    await end.fill(changedEnd);
    await expect(owner.getByRole("button",{name:"Zuordnung speichern",exact:true})).toBeEnabled();
    mkdirSync("qa-artifacts/ui-after",{recursive:true});
    const capture=(state:string)=>form.screenshot({
      path:"qa-artifacts/ui-after/class-teacher-dirty-"+adapter+"-"+state+".png",
      animations:"disabled",
      timeout:8000,
    });
    await capture("staged");
    try{
      await advanced.focus();
      await advanced.press("Enter");
      await expect(dialog).toBeVisible();
      await expect(page).toHaveURL(caller);
      await dialog.getByRole("button",{name:"Abbrechen",exact:true}).click();
      await expect(advanced).toBeFocused();
      await expect(teacher).toHaveValue(assigned!.id);
      await expect(start).toHaveValue(originalStart);
      await expect(end).toHaveValue(changedEnd);
      await capture("kept");
      await advanced.press("Enter");
      await dialog.getByRole("button",{name:"Änderungen verwerfen",exact:true}).click();
      await assertDestination();
      await page.goBack();
      await openAssignment();
      await extras.click();
      await expect(start).toHaveValue(year.startsOn);
      await expect(end).toHaveValue(year.endsExclusive);
    }finally{
      expect(mutations).toEqual([]);
      expect(await read()).toEqual(before);
    }
  }finally{await school.close();}
});

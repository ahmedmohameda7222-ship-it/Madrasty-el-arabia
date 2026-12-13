import {randomUUID} from "node:crypto";
import {mkdir,writeFile} from "node:fs/promises";
import {expect,test} from "@playwright/test";
import {setUpCalendar} from "../fixtures/calendar";
import {schoolClock} from "../fixtures/clock";
import {schoolFixtures} from "../fixtures/school";
import {fixtureApi} from "../support/api";
import {browserOptionsFor} from "../support/editor-platform";
import {localOrigin,performanceProduction} from "../support/target";

const adapter=process.env.QA_V3_CALENDAR_REMOVE_ADAPTER??"android";
const labels={
  de:{upcoming:"Nächste Ausnahmen",remove:"Ausnahme entfernen",title:"Ausnahme wirklich entfernen?",cancel:"Abbrechen",close:"Schließen"},
  ar:{upcoming:"الاستثناءات القادمة",remove:"إزالة الاستثناء",title:"هل تريد إلغاء الاستثناء؟",cancel:"إلغاء",close:"إغلاق"},
} as const;

test("UI-T07-07 Calendar exception confirmation defaults safely, cancels without a write, and removes exactly once",async({browser,browserName})=>{
  test.setTimeout(150_000);
  expect(browserName).toBe(adapter==="ios"?"webkit":"chromium");
  const school=schoolFixtures();
  try{
    await school.seed();
    const admin=await school.bearer("admin","admin");
    const {year}=await setUpCalendar(school,admin);
    const date=schoolClock.holiday;
    const collection="/school/years/"+year.id+"/days",path=collection+"/"+date;
    const principal={token:admin,persona:"admin"} as const;
    const read=async()=> (await fixtureApi(school,collection,principal)).payload.data;
    const initial=await read();
    expect(initial.some((row:{schoolDate:string;classId:string|null})=>row.schoolDate===date&&row.classId===null)).toBe(false);
    await mkdir("qa-artifacts/ui-after",{recursive:true});
    const observations=[];
    for(const locale of ["de","ar"] as const){
      const ctx=await browser.newContext({...browserOptionsFor(adapter),baseURL:localOrigin,serviceWorkers:"block"});
      try{
        const reason=locale==="de"?"QA synthetische Ausnahme":"استثناء تجريبي معزول";
        const created=(await fixtureApi(school,path,{...principal,key:randomUUID(),method:"PUT",body:{
          teaching:false,reason,revision:0,classId:null,
        }})).payload.data;
        const baseline=await read();
        expect(baseline.filter((row:{id:string})=>row.id===created.id)).toHaveLength(1);
        await ctx.addCookies([
          {name:performanceProduction?"__Host-madrasty-session":"madrasty-session",value:admin,url:localOrigin,httpOnly:true,secure:performanceProduction,sameSite:"Lax"},
          {name:performanceProduction?"__Host-madrasty-csrf":"madrasty-csrf",value:randomUUID().replaceAll("-","")+randomUUID().replaceAll("-",""),url:localOrigin,secure:performanceProduction,sameSite:"Lax"},
          {name:"madrasty-ui-locale",value:locale,url:localOrigin},
        ]);
        let stage:"cancel"|"confirm"="cancel",requests=0,unexpected=0;
        await ctx.route(url=>url.origin===localOrigin&&url.pathname.startsWith("/api/v1/school/"),async route=>{
          const request=route.request(),u=new URL(request.url());
          if(["GET","HEAD","OPTIONS"].includes(request.method()))return route.continue();
          if(stage!=="confirm"||u.pathname!=="/api/v1"+path||u.search||request.method()!=="DELETE"||requests!==0){
            unexpected++;await route.abort("failed");return;
          }
          requests++;
          expect(request.postDataJSON()).toEqual({classId:null,revision:created.revision});
          await route.continue();
        });
        const page=await ctx.newPage();
        const t=labels[locale];
        await page.goto("/"+locale+"/school/more/calendar");
        await expect(page.locator(".school-shell")).toHaveAttribute("data-platform",adapter);
        await expect(page.locator(".school-shell")).toHaveAttribute("data-persona","admin");
        await expect(page.locator("html")).toHaveAttribute("dir",locale==="ar"?"rtl":"ltr");
        const activate=async(control:ReturnType<typeof page.getByRole>)=>adapter==="web"?await control.click():await control.tap();
        const upcoming=page.locator("section").filter({has:page.getByRole("heading",{name:t.upcoming,exact:true})});
        await activate(upcoming.getByRole("button",{name:new RegExp(reason)}));
        const opener=page.getByRole("button",{name:t.remove,exact:true});
        await activate(opener);
        const dialog=page.getByRole("dialog",{name:t.title,exact:true});
        const cancel=dialog.getByRole("button",{name:t.cancel,exact:true});
        const destructive=dialog.getByRole("button",{name:t.remove,exact:true});
        const close=dialog.getByRole("button",{name:t.close,exact:true});
        await expect(dialog.getByText(reason,{exact:false})).toBeVisible();
        await expect(close).toBeVisible();
        const focusSafe=await dialog.evaluate((el,{cancelLabel,closeLabel})=>{
          const current=document.activeElement;
          if(!current||!el.contains(current))return false;
          return current.getAttribute("aria-label")===closeLabel||current.textContent?.trim()===cancelLabel;
        },{cancelLabel:t.cancel,closeLabel:t.close});
        const actions=cancel.locator("..");
        await expect(actions.getByRole("button")).toHaveCount(2);
        await expect(actions.getByRole("button",{name:t.remove,exact:true})).toHaveCount(1);
        await expect(actions.getByRole("button",{name:t.cancel,exact:true})).toHaveCount(1);
        const stylesDistinct=await actions.evaluate(el=>{
          const [safe,risky]=Array.from(el.querySelectorAll("button")).map(item=>getComputedStyle(item));
          return safe.color!==risky.color&&safe.backgroundColor!==risky.backgroundColor;
        });
        const a=await cancel.boundingBox(),b=await destructive.boundingBox();
        expect(a&&b).toBeTruthy();
        const gap=Math.max(b!.x-a!.x-a!.width,a!.x-b!.x-b!.width,b!.y-a!.y-a!.height,a!.y-b!.y-b!.height);
        const radii=await dialog.evaluate(el=>{
          const css=getComputedStyle(el);
          return [css.borderTopLeftRadius,css.borderTopRightRadius,css.borderBottomLeftRadius,css.borderBottomRightRadius].map(Number.parseFloat);
        });
        await page.screenshot({path:"qa-artifacts/ui-after/calendar-remove-"+adapter+"-"+locale+"-dialog.png",animations:"disabled"});

        await activate(cancel);
        await expect(dialog).toHaveCount(0);
        await expect(opener).toBeFocused();
        expect(await read()).toEqual(baseline);
        expect(requests).toBe(0);
        expect(unexpected).toBe(0);

        await activate(opener);
        await expect(dialog).toBeVisible();
        stage="confirm";
        const result=page.waitForResponse(response=>new URL(response.url()).pathname==="/api/v1"+path&&response.request().method()==="DELETE");
        await activate(destructive);
        const response=await result;
        expect(response.status()).toBe(200);
        expect((await response.json()).data).toEqual({id:created.id,deleted:true});
        await expect(dialog).toHaveCount(0);
        await expect(upcoming.getByRole("button",{name:new RegExp(reason)})).toHaveCount(0);
        expect(await read()).toEqual(initial);
        expect(requests).toBe(1);
        expect(unexpected).toBe(0);
        await page.screenshot({path:"qa-artifacts/ui-after/calendar-remove-"+adapter+"-"+locale+"-confirmed.png",animations:"disabled"});
        observations.push({locale,gap,radii,focusSafe,stylesDistinct,priorityActions:2,cancelWrites:0,confirmWrites:1});
      }finally{await ctx.close();}
    }
    await mkdir("qa-artifacts/ui-manifests",{recursive:true});
    await writeFile("qa-artifacts/ui-manifests/calendar-remove-"+adapter+".json",JSON.stringify({
      caseId:"UI-T07-07",profile:adapter,observations,
    }));
    // Soft, so both signed language behavioral observations survive a
    // real frozen-geometry mismatch without converting it into a pass.
    for(const row of observations){
      expect.soft(row.focusSafe,row.locale+" initial focus must be a non-destructive dismissal").toBe(true);
      expect.soft(row.stylesDistinct,row.locale+" explicit destructive action must be visually distinct").toBe(true);
      expect.soft(row.gap,row.locale+" rendered action separation").toBeGreaterThanOrEqual(12);
      expect.soft(row.radii.every(radius=>radius===24||radius===28),row.locale+" dialog radius 24/28").toBe(true);
    }
  }finally{await school.close();}
});

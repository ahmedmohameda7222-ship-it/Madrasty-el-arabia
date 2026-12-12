import { mkdir } from "node:fs/promises";
import { expect,test } from "@playwright/test";
import { schoolFixtures } from "../fixtures/school";
import { setUpCalendar } from "../fixtures/calendar";
import { localOrigin } from "../support/target";
import { browserOptionsFor } from "../support/editor-platform";

const adapter=process.env.QA_V3_TASK_PULL_ADAPTER??"android";
test.use({...browserOptionsFor(adapter),serviceWorkers:"block"});

test("UI-T08-10 a real dirty Guardian task never hands touch to a root refresh",async({page,context,browserName})=>{
  test.setTimeout(75_000);
  const school=schoolFixtures();
  try{
    await school.seed();
    const admin=await school.bearer("admin","admin");
    const {ids}=await setUpCalendar(school,admin);
    const guardian=await school.bearer("guardian-de","guardian");
    await context.addCookies([{name:"madrasty-session",value:guardian,url:localOrigin,httpOnly:true,sameSite:"Lax"}]);
    await page.goto("/de/school/children",{timeout:25_000});
    await page.getByRole("link",{name:"Abwesenheit entschuldigen",exact:true}).click();
    await expect(page.locator(".school-shell")).toHaveAttribute("data-platform",adapter);
    await expect(page.locator("nav.school-nav")).toHaveCount(0);
    const reason=page.getByRole("textbox",{name:"Grund der Abwesenheit"});
    const staged="Synthetischer QA-Entwurf während einer Geste";
    await reason.fill(staged);
    await expect(page.getByText("Entschuldigung nicht gesendet",{exact:true})).toBeVisible();
    await reason.blur();
    const where=page.url();
    expect(new URL(where).pathname).toContain("/"+ids.ahmed+"/excuse");
    const scroll=page.locator("#school-content");
    const indicator=page.getByRole("status",{name:"Aktualisieren"});
    const box=await scroll.boundingBox();
    expect(box).not.toBeNull();
    const start={x:Math.round(box!.x+box!.width*.55),y:Math.round(box!.y+25)};
    await page.mouse.move(start.x,start.y);
    await page.mouse.wheel(0,-2000);
    await expect.poll(()=>scroll.evaluate(el=>el.scrollTop)).toBeLessThanOrEqual(1);
    let reloads=0,writes=0;
    page.on("request",r=>{
      const u=new URL(r.url());
      if(u.pathname===new URL(where).pathname&&(r.headers().rsc==="1"||u.searchParams.has("_rsc")))reloads++;
      if(u.pathname.endsWith("/attendance/excuses")&&r.method()!=="GET")writes++;
    });
    if(browserName==="chromium"){
      const cdp=await context.newCDPSession(page);
      await cdp.send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[{...start,id:1}]});
      for(const dy of [40,80,120,165,185]){
        await cdp.send("Input.dispatchTouchEvent",{type:"touchMove",touchPoints:[{...start,y:start.y+dy,id:1}]});
      }
      await cdp.send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});
    }else{
      await scroll.evaluate((el,{x,y})=>{
        for(const [type,dy] of [["start",0],["move",185],["end",185]] as const){
          const point={identifier:1,target:el,clientX:x,clientY:y+dy};
          const event=new Event("touch"+type,{bubbles:true,cancelable:true});
          Object.defineProperties(event,{touches:{value:type==="end"?[]:[point]},changedTouches:{value:[point]}});
          el.dispatchEvent(event);
        }
      },start);
    }
    await expect(indicator).toHaveCount(0);
    await expect(page).toHaveURL(where);
    await expect(reason).toHaveValue(staged);
    expect([reloads,writes]).toEqual([0,0]);
    await mkdir("qa-artifacts/ui-after",{recursive:true});
    await page.screenshot({path:"qa-artifacts/ui-after/task-pull-exclusion-"+adapter+".png",animations:"disabled"});
  }finally{await school.close();}
});

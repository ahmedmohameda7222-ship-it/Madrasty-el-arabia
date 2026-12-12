import { mkdir } from "node:fs/promises";
import { expect,test } from "@playwright/test";
import { schoolFixtures } from "../fixtures/school";
import { setUpCalendar } from "../fixtures/calendar";
import { localOrigin } from "../support/target";
import { browserOptionsFor } from "../support/editor-platform";

const adapter=process.env.QA_V3_TASK_PULL_ADAPTER??"android";
test.use({...browserOptionsFor(adapter),serviceWorkers:"block"});

test("UI-T08-10 touch cannot refresh or resubmit an actual held Guardian task",async({page,context,browserName})=>{
  test.setTimeout(75_000);
  const school=schoolFixtures();
  let release=()=>{};
  try{
    await school.seed();
    const admin=await school.bearer("admin","admin");
    const {ids}=await setUpCalendar(school,admin);
    const guardian=await school.bearer("guardian-de","guardian");
    await context.addCookies([
      {name:"madrasty-session",value:guardian,url:localOrigin,httpOnly:true,sameSite:"Lax"},
      {name:"madrasty-csrf",value:"a".repeat(64),url:localOrigin,sameSite:"Lax"},
    ]);
    await page.goto("/de/school/children",{timeout:25_000});
    await page.getByRole("link",{name:"Abwesenheit entschuldigen",exact:true}).click();
    const main=page.locator("#school-content");
    const shell=page.locator(".school-shell");
    await expect(shell).toHaveAttribute("data-platform",adapter);
    await expect(shell).toHaveAttribute("data-screen-mode","task");
    const reason=page.getByRole("textbox",{name:"Grund der Abwesenheit"});
    const staged="Isolierter QA-Test während der Übermittlung";
    await reason.fill(staged);
    await reason.blur();
    const where=page.url();
    expect(new URL(where).pathname).toContain("/"+ids.ahmed+"/excuse");
    const exact=(r:{method:()=>string,url:()=>string})=>r.method()==="POST"&&new URL(r.url()).pathname==="/api/v1/children/"+ids.ahmed+"/attendance/excuses";
    const outcome=page.waitForResponse(r=>exact(r.request()));
    const observed=outcome.catch(()=>undefined);
    let writes=0,reloads=0;
    const held=new Promise<void>(resolve=>{release=resolve});
    await page.route(/\/attendance\/excuses(?:\?|$)/,async route=>{
      if(!exact(route.request()))return await route.continue();
      writes++;
      await held;
      await route.continue();
    });
    page.on("request",r=>{
      const u=new URL(r.url());
      if((u.pathname===new URL(where).pathname||u.pathname.endsWith("/school/home"))&&(r.headers().rsc==="1"||u.searchParams.has("_rsc")))reloads++;
    });
    await page.getByRole("button",{name:"Entschuldigung an die Schule senden",exact:true}).click();
    await expect.poll(()=>writes).toBe(1);
    await expect(reason).toBeDisabled();
    await main.evaluate(el=>el.scrollTo({top:0,behavior:"instant"}));
    await expect.poll(()=>main.evaluate(el=>el.scrollTop)).toBeLessThanOrEqual(1);
    const box=await main.boundingBox();
    expect(box).not.toBeNull();
    const start={x:Math.round(box!.x+box!.width*.55),y:Math.round(box!.y+25)};
    if(browserName==="chromium"){
      const cdp=await context.newCDPSession(page);
      await cdp.send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[{...start,id:1}]});
      for(const dy of [40,80,120,165,185])await cdp.send("Input.dispatchTouchEvent",{type:"touchMove",touchPoints:[{...start,y:start.y+dy,id:1}]});
      await cdp.send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});
    }else{
      await main.evaluate((el,{x,y})=>{
        for(const [type,dy] of [["start",0],["move",185],["end",185]] as const){
          const point={identifier:1,target:el,clientX:x,clientY:y+dy};
          const event=new Event("touch"+type,{bubbles:true,cancelable:true});
          Object.defineProperties(event,{touches:{value:type==="end"?[]:[point]},changedTouches:{value:[point]}});
          el.dispatchEvent(event);
        }
      },start);
    }
    await expect(page.getByRole("status",{name:"Aktualisieren"})).toHaveCount(0);
    await expect(page).toHaveURL(where);
    await expect(reason).toBeDisabled();
    await expect(reason).toHaveValue(staged);
    expect([reloads,writes]).toEqual([0,1]);
    await mkdir("qa-artifacts/ui-after",{recursive:true});
    await page.screenshot({path:"qa-artifacts/ui-after/task-pending-pull-"+adapter+".png",animations:"disabled"});
    release();
    expect((await observed)?.status()).toBe(201);
    await expect(page.getByText("Entschuldigung eingegangen",{exact:true})).toBeVisible();
    await expect(page.getByText(staged,{exact:true})).toHaveCount(1);
    expect(writes).toBe(1);
  }finally{release();await school.close();}
});

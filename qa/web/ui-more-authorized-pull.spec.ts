import { mkdir } from "node:fs/promises";
import { expect,test } from "@playwright/test";
import { schoolFixtures } from "../fixtures/school";
import { setUpCalendar } from "../fixtures/calendar";
import { localOrigin } from "../support/target";
import { browserOptionsFor } from "../support/editor-platform";

const adapter=process.env.QA_V3_MORE_PULL_ADAPTER??"android";
test.use({...browserOptionsFor(adapter),serviceWorkers:"block"});

test("UI-T08-10 More pulls one authorized server menu refresh without moving the open list",async({page,context,browserName})=>{
  test.setTimeout(60_000);
  const school=schoolFixtures();
  let release=()=>{};
  try{
    await school.seed();
    const admin=await school.bearer("admin","admin");
    await setUpCalendar(school,admin);
    await context.addCookies([{name:"madrasty-session",value:admin,url:localOrigin,httpOnly:true,sameSite:"Lax"}]);
    await page.goto("/de/school/more");
    const shell=page.locator(".school-shell"),main=page.locator("#school-content");
    await expect(shell).toHaveAttribute("data-platform",adapter);
    await expect(shell).toHaveAttribute("data-persona","admin");
    await expect(main).toHaveAttribute("data-pull-refresh","true");
    const menu=main.getByRole("link",{name:"Wochenplan",exact:true});
    const heading=main.getByRole("heading",{level:1,name:"Mehr",exact:true});
    await expect(menu).toBeVisible();
    await expect(heading).toBeVisible();
    const measureTitle=()=>heading.evaluate(node=>{
      const style=getComputedStyle(node);
      return {marginStart:style.marginBlockStart,marginEnd:style.marginBlockEnd};
    });
    const titleBefore=await measureTitle();
    const before=(await menu.boundingBox())!.y;
    const rect=await main.boundingBox();
    expect(rect).not.toBeNull();
    const point={x:Math.round(rect!.x+rect!.width*.55),y:Math.round(rect!.y+25),id:1};
    const cdp=browserName==="chromium"?await context.newCDPSession(page):null;
    async function pull(){
      if(cdp){
        await cdp.send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[point]});
        for(const dy of [40,80,120,165,185])await cdp.send("Input.dispatchTouchEvent",{type:"touchMove",touchPoints:[{...point,y:point.y+dy}]});
        await cdp.send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});
      }else await main.evaluate((el,{x,y})=>{
        for(const [type,dy] of [["start",0],["move",185],["end",185]] as const){
          const touch={identifier:1,target:el,clientX:x,clientY:y+dy};
          const event=new Event("touch"+type,{bubbles:true,cancelable:true});
          Object.defineProperties(event,{touches:{value:type==="end"?[]:[touch]},changedTouches:{value:[touch]}});
          el.dispatchEvent(event);
        }
      },point);
    }
    const exact=(r:{method:()=>string,url:()=>string,headers:()=>Record<string,string>})=>{
      const u=new URL(r.url());
      return r.method()==="GET"&&u.pathname==="/de/school/more"&&(r.headers().rsc==="1"||u.searchParams.has("_rsc"));
    };
    let reads=0;
    const held=new Promise<void>(resolve=>{release=resolve});
    await page.route(/\/school\/more(?:\?|$)/,async route=>{
      if(!exact(route.request()))return await route.continue();
      reads++;
      await held;
      await route.continue();
    });
    const responded=page.waitForResponse(r=>exact(r.request())).catch(()=>undefined);
    await pull();
    await expect.poll(()=>reads).toBe(1);
    const indicator=main.getByRole("status",{name:"Aktualisieren"});
    await expect(indicator).toBeVisible();
    await expect(indicator.locator("[data-spinning]")).toHaveAttribute("data-spinning","true");
    await expect(menu).toBeVisible();
    await mkdir("qa-artifacts/ui-after",{recursive:true});
    await page.screenshot({path:"qa-artifacts/ui-after/more-authorized-pull-"+adapter+".png",animations:"disabled"});
    expect(Math.abs((await menu.boundingBox())!.y-before)).toBeLessThanOrEqual(2);
    expect(await measureTitle()).toEqual(titleBefore);
    await pull();
    expect(reads).toBe(1);
    release();
    expect((await responded)?.ok()).toBe(true);
    await expect(indicator).toHaveCount(0);
    await expect(menu).toBeVisible();
    expect(Math.abs((await menu.boundingBox())!.y-before)).toBeLessThanOrEqual(2);
    expect(await measureTitle()).toEqual(titleBefore);
    await expect(page).toHaveURL(/\/de\/school\/more$/);
    expect(reads).toBe(1);
  }finally{release();await school.close();}
});

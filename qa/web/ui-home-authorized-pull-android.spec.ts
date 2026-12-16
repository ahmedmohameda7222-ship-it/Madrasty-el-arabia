import { mkdir } from "node:fs/promises";
import { expect,test } from "@playwright/test";
import { schoolFixtures } from "../fixtures/school";
import { setUpCalendar } from "../fixtures/calendar";
import { localOrigin } from "../support/target";
import { browserOptionsFor } from "../support/editor-platform";

test.use({...browserOptionsFor("android"),serviceWorkers:"block"});

test("UI-T08-10 Android Web Home pulls one real work queue refresh while retaining the authorized home",async({page,context,browserName})=>{
  test.setTimeout(75_000);
  expect(browserName).toBe("chromium");
  const school=schoolFixtures();
  let release=()=>{};
  try{
    await school.seed();
    const admin=await school.bearer("admin","admin");
    await setUpCalendar(school,admin);
    await context.addCookies([{name:"madrasty-session",value:admin,url:localOrigin,httpOnly:true,sameSite:"Lax"}]);
    const exact=(r:{method:()=>string,url:()=>string})=>r.method()==="GET"&&new URL(r.url()).pathname==="/api/v1/school/work-queues";
    const initial=page.waitForResponse(r=>exact(r.request())&&r.ok());
    await page.goto("/de/school/home");
    await (await initial).finished();
    const shell=page.locator(".school-shell"),main=page.locator("#school-content");
    await expect(shell).toHaveAttribute("data-platform","android");
    await expect(shell).toHaveAttribute("data-persona","admin");
    const queue=main.getByRole("link",{name:"Aufgaben öffnen",exact:true});
    await expect(queue).toBeVisible();
    const active=page.locator("nav.school-nav").getByRole("link",{name:"Start",exact:true});
    await expect(active).toHaveAttribute("aria-current","page");
    const baseline=(await queue.boundingBox())!.y;
    const rect=await main.boundingBox();
    expect(rect).not.toBeNull();
    const point={x:Math.round(rect!.x+rect!.width*.55),y:Math.round(rect!.y+25),id:1};
    const cdp=await context.newCDPSession(page);
    async function pull(){
      await cdp.send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[point]});
      for(const dy of [40,80,120,165,185])await cdp.send("Input.dispatchTouchEvent",{type:"touchMove",touchPoints:[{...point,y:point.y+dy}]});
      await cdp.send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});
    }
    let reads=0;
    const held=new Promise<void>(resolve=>{release=resolve});
    await page.route(/\/api\/v1\/school\/work-queues(?:\?|$)/,async route=>{
      if(!exact(route.request()))return await route.continue();
      reads++;
      await held;
      await route.continue();
    });
    const refreshed=page.waitForResponse(r=>exact(r.request())&&r.ok()).catch(()=>null);
    await pull();
    await expect.poll(()=>reads).toBe(1);
    const indicator=main.getByRole("status",{name:"Aktualisieren"});
    await expect(indicator).toBeVisible();
    const retainedQueue=main.locator('.admin-start-hero .hero-action[aria-disabled="true"]').filter({hasText:"Aufgaben öffnen"});
    await expect(retainedQueue).toBeVisible();
    await expect(queue).toHaveCount(0);
    await mkdir("qa-artifacts/ui-after",{recursive:true});
    await page.screenshot({path:"qa-artifacts/ui-after/home-authorized-android-pull-held.png",animations:"disabled"});
    expect(Math.abs((await retainedQueue.boundingBox())!.y-baseline)).toBeLessThanOrEqual(2);
    await pull();
    expect(reads).toBe(1);
    release();
    const response=await refreshed;
    expect(response?.ok()).toBe(true);
    await response?.finished();
    await expect(indicator).toHaveCount(0);
    await expect(queue).toBeVisible();
    await expect(active).toHaveAttribute("aria-current","page");
    expect(reads).toBe(1);
  }finally{release();await school.close();}
});

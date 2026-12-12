import { mkdir } from "node:fs/promises";
import { expect,test } from "@playwright/test";
import { schoolFixtures } from "../fixtures/school";
import { setUpCalendar } from "../fixtures/calendar";
import { localOrigin } from "../support/target";
import { browserOptionsFor } from "../support/editor-platform";

const adapter=process.env.QA_V3_HOME_PULL_ADAPTER??"web";
const base=browserOptionsFor(adapter);
test.use({...base,viewport:{width:adapter==="web"?1280:390,height:560},serviceWorkers:"block"});

test("UI-T08-10 actual signed Home uses ordinary scroll off top and rejects blocked touch refresh",async({page,context,browserName})=>{
  test.setTimeout(75_000);
  const school=schoolFixtures();
  try{
    await school.seed();
    const admin=await school.bearer("admin","admin");
    await setUpCalendar(school,admin);
    const guardian=await school.bearer("guardian-de","guardian");
    await context.addCookies([{name:"madrasty-session",value:guardian,url:localOrigin,httpOnly:true,sameSite:"Lax"}]);
    await page.goto("/de/school/home",{timeout:25_000});
    await expect(page.locator(".school-shell")).toHaveAttribute("data-platform",adapter);
    await expect(page.locator("nav.school-nav").getByRole("link",{name:"Start",exact:true})).toHaveAttribute("aria-current","page");
    const scroll=page.locator("#school-content");
    const indicator=page.getByRole("status",{name:"Aktualisieren"});
    await expect.poll(()=>scroll.evaluate(el=>el.scrollHeight-el.clientHeight),{timeout:20_000}).toBeGreaterThan(70);
    const box=await scroll.boundingBox();
    expect(box).not.toBeNull();
    const start={x:Math.round(box!.x+box!.width*.55),y:Math.round(box!.y+25)};
    await page.mouse.move(start.x,start.y);
    await page.mouse.wheel(0,200);
    await expect.poll(()=>scroll.evaluate(el=>el.scrollTop)).toBeGreaterThan(60);
    let reloads=0;
    page.on("request",r=>{
      const u=new URL(r.url());
      if(u.pathname==="/de/school/home"&&(r.headers().rsc==="1"||u.searchParams.has("_rsc")))reloads++;
    });
    let send=(async(_type:string,_dy=0)=>{}) as (type:"start"|"move"|"end",dy?:number)=>Promise<void>;
    if(adapter!=="web"){
      if(browserName==="chromium"){
        const cdp=await context.newCDPSession(page);
        send=async(type,dy=0)=>{
          await cdp.send("Input.dispatchTouchEvent",{
            type:type==="start"?"touchStart":type==="move"?"touchMove":"touchEnd",
            touchPoints:type==="end"?[]:[{...start,y:start.y+dy,id:1}],
          });
        };
      }else send=async(type,dy=0)=>{
        await scroll.evaluate((el,{type,x,y})=>{
          // WebKit's desktop build cannot construct Touch; use the precise
          // application event shape without claiming an installed device run.
          const point={identifier:1,target:el,clientX:x,clientY:y};
          const event=new Event("touch"+type,{bubbles:true,cancelable:true});
          Object.defineProperties(event,{touches:{value:type==="end"?[]:[point]},changedTouches:{value:[point]}});
          el.dispatchEvent(event);
        },{type,x:start.x,y:start.y+dy});
      };
      await send("start");
      for(const dy of [40,80,120,165,185])await send("move",dy);
      await send("end");
      await expect(indicator).toHaveCount(0);
    }
    await page.mouse.move(start.x,start.y);
    await page.mouse.wheel(0,-1000);
    await expect.poll(()=>scroll.evaluate(el=>el.scrollTop)).toBeLessThanOrEqual(1);
    expect(reloads).toBe(0);
    if(adapter!=="web"){
      // A real open account menu has input ownership over the root scroller.
      await page.getByRole("button",{name:"Profil",exact:true}).click();
      const overlay=page.getByRole("dialog",{name:"Profil",exact:true});
      await expect(overlay).toBeVisible();
      await send("start");
      for(const dy of [40,80,120,165,185])await send("move",dy);
      await send("end");
      await expect(overlay).toBeVisible();
      await expect(indicator).toHaveCount(0);
      expect(reloads).toBe(0);
    }
    await expect(page).toHaveURL(/\/de\/school\/home$/);
    await mkdir("qa-artifacts/ui-after",{recursive:true});
    await page.screenshot({path:"qa-artifacts/ui-after/home-pull-exclusions-"+adapter+".png",animations:"disabled"});
  }finally{await school.close();}
});

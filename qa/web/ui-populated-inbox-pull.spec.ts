import { mkdir } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { expect,test } from "@playwright/test";
import { schoolFixtures } from "../fixtures/school";
import { setUpCalendar } from "../fixtures/calendar";
import { localOrigin } from "../support/target";
import { browserOptionsFor } from "../support/editor-platform";
import { fixtureApi } from "../support/api";

const adapter=process.env.QA_V3_POPULATED_PULL_ADAPTER??"android";
test.use({...browserOptionsFor(adapter),serviceWorkers:"block"});

test("UI-T08-10 actual populated Inbox retains the authorized row and anchor through one held pull",async({page,context,browserName})=>{
  test.setTimeout(75_000);
  const school=schoolFixtures();
  let release=()=>{};
  try{
    await school.seed();
    const admin=await school.bearer("admin","admin");
    await setUpCalendar(school,admin);
    const guardian=await school.bearer("guardian-de","guardian");
    const teacher=await school.bearer("teacher","teacher");
    const contacts=(await fixtureApi(school,"/directory",{token:guardian,persona:"guardian"})).payload.data;
    const target=contacts.find((item:{displayName:string})=>item.displayName==="يوسف عبد الرحمن محمود")?.target;
    expect(target).toBeTruthy();
    const thread=(await fixtureApi(school,"/threads",{token:guardian,persona:"guardian",method:"POST",key:randomUUID(),body:{target},status:[200,201]})).payload.data.threadId;
    const id=randomUUID(),body="Synthetische Inbox-Vorschau für den Refresh-Test";
    await fixtureApi(school,"/threads/"+thread+"/messages",{token:teacher,persona:"teacher",method:"POST",key:id,status:201,body:{clientMessageId:id,body}});
    await context.addCookies([{name:"madrasty-session",value:guardian,url:localOrigin,httpOnly:true,sameSite:"Lax"}]);
    await page.goto("/de/school/messages");
    await expect(page.locator(".school-shell")).toHaveAttribute("data-platform",adapter);
    const inbox=page.locator(".inbox-panel"),row=inbox.locator("ul.group-list > li").filter({hasText:body});
    await expect(row).toBeVisible();
    const before=(await row.boundingBox())!.y;
    const surface=page.locator(".pull-refresh-surface").filter({has:inbox});
    const indicator=surface.getByRole("status",{name:"Aktualisieren"});
    const box=await row.boundingBox();
    expect(box).not.toBeNull();
    const start={x:Math.round(box!.x+box!.width*.55),y:Math.round(box!.y+25)};
    const request=(r:{method:()=>string,url:()=>string})=>r.method()==="GET"&&new URL(r.url()).pathname==="/api/v1/threads";
    let reads=0;
    const held=new Promise<void>(resolve=>{release=resolve});
    await page.route(/\/api\/v1\/threads(?:\?|$)/,async route=>{
      if(!request(route.request()))return await route.continue();
      reads++;
      await held;
      await route.continue();
    });
    let pull:()=>Promise<void>;
    if(browserName==="chromium"){
      const cdp=await context.newCDPSession(page);
      pull=async()=>{
        await cdp.send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[{...start,id:1}]});
        for(const dy of [40,80,120,165,185]){
          await cdp.send("Input.dispatchTouchEvent",{type:"touchMove",touchPoints:[{...start,y:start.y+dy,id:1}]});
        }
        await cdp.send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});
      };
    }else pull=async()=>{
      await inbox.evaluate((el,{x,y})=>{
        for(const [type,dy] of [["start",0],["move",185],["end",185]] as const){
          const point={identifier:1,target:el,clientX:x,clientY:y+dy};
          const event=new Event("touch"+type,{bubbles:true,cancelable:true});
          Object.defineProperties(event,{touches:{value:type==="end"?[]:[point]},changedTouches:{value:[point]}});
          el.dispatchEvent(event);
        }
      },start);
    };
    const response=page.waitForResponse(r=>request(r.request())&&r.ok());
    await pull();
    await expect(indicator.locator("[data-spinning]")).toHaveAttribute("data-spinning","true");
    await expect.poll(()=>reads).toBe(1);
    await expect(row).toBeVisible();
    expect(Math.abs((await row.boundingBox())!.y-before)).toBeLessThanOrEqual(2);
    await pull();
    expect(reads).toBe(1);
    await mkdir("qa-artifacts/ui-after",{recursive:true});
    await page.screenshot({path:"qa-artifacts/ui-after/populated-pull-"+adapter+"-held.png",animations:"disabled"});
    release();
    await (await response).finished();
    await expect(indicator).toHaveCount(0);
    await expect(row).toBeVisible();
    expect(Math.abs((await row.boundingBox())!.y-before)).toBeLessThanOrEqual(2);
    expect(reads).toBe(1);
    await page.screenshot({path:"qa-artifacts/ui-after/populated-pull-"+adapter+"-settled.png",animations:"disabled"});
  }finally{release();await school.close();}
});

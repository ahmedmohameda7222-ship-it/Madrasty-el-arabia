import {randomUUID} from "node:crypto";
import {devices,expect,test} from "@playwright/test";
import {schoolFixtures} from "../fixtures/school";
import {fixtureApi} from "../support/api";
import {localOrigin} from "../support/target";

for(const locale of ["ar","de"] as const){
  test(`UI-T11-02 inbox finger-follow, cancel and explicit menu (${locale})`,async({browser,browserName})=>{
    test.skip(browserName!=="chromium","This probe injects real CDP touch; WebKit and native evidence are separate.");
    const school=schoolFixtures();
    const context=await browser.newContext({...devices["iPhone 13"],viewport:{width:390,height:844},deviceScaleFactor:1,baseURL:localOrigin});
    try{
      await school.seed();
      const token=await school.bearer(locale==="ar"?"guardian-ar":"guardian-de","guardian");
      const directory=(await fixtureApi(school,"/directory?limit=100",{token,persona:"guardian"})).payload.data;
      const target=directory.find((entry:{target?:{kind:string}})=>entry.target?.kind==="office")?.target;
      expect(target,"authorized synthetic office contact exists").toBeTruthy();
      const {threadId}=(await fixtureApi(school,"/threads",{token,persona:"guardian",method:"POST",
        key:randomUUID(),body:{target},status:[200,201]})).payload.data;
      const messageId=randomUUID(),preview="QA synthetic gesture";
      await fixtureApi(school,`/threads/${threadId}/messages`,{token,persona:"guardian",method:"POST",
        key:messageId,body:{clientMessageId:messageId,body:preview},status:201});
      await context.addCookies([
        {name:"madrasty-session",value:token,url:localOrigin,httpOnly:true,sameSite:"Lax"},
        {name:"madrasty-csrf",value:"a".repeat(64),url:localOrigin,sameSite:"Lax"},
        {name:"madrasty-ui-locale",value:locale,url:localOrigin,sameSite:"Lax"},
      ]);
      const page=await context.newPage();
      await page.goto(`/${locale}/school/messages`);
      const row=page.locator(".comms-swipe-row").filter({hasText:preview});
      const foreground=row.locator(".comms-row-main");
      await row.scrollIntoViewIfNeeded();
      await expect(row).toBeVisible();
      const box=(await row.boundingBox())!;
      const origin={x:Math.round(box.x+box.width/2),y:Math.round(box.y+box.height/2)};
      const sign=locale==="ar"?1:-1;
      const cdp=await context.newCDPSession(page);
      const touch=(type:"touchStart"|"touchMove"|"touchEnd"|"touchCancel",delta=0)=>
        cdp.send("Input.dispatchTouchEvent",{type,touchPoints:type==="touchEnd"||type==="touchCancel"?[]:[{...origin,x:origin.x+delta*sign,id:1}]});
      let writes=0;
      const endpoint=`/api/v1/threads/${threadId}/state`;
      page.on("request",r=>{if(new URL(r.url()).pathname===endpoint&&r.method()==="PATCH")writes++;});
      await touch("touchStart");
      await touch("touchMove",40);
      await expect(row).toHaveAttribute("data-dragging","true");
      const offset=await foreground.evaluate(e=>new DOMMatrixReadOnly(getComputedStyle(e).transform).m41);
      expect(offset*sign).toBeGreaterThan(20);
      expect(offset*sign).toBeLessThan(48);
      await touch("touchCancel");
      await expect(row).not.toHaveAttribute("data-dragging","true");
      await expect(row).not.toHaveAttribute("data-swipe-open","true");
      await expect.poll(()=>foreground.evaluate(e=>new DOMMatrixReadOnly(getComputedStyle(e).transform).m41)).toBe(0);
      expect(writes).toBe(0);
      // A second actual finger cancels the unsettled gesture rather than
      // retaining its transform or treating the release as an action.
      await touch("touchStart");
      await touch("touchMove",36);
      await expect(row).toHaveAttribute("data-dragging","true");
      await cdp.send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[
        {...origin,x:origin.x+36*sign,id:1},{...origin,y:origin.y+16,id:2},
      ]});
      await expect(row).not.toHaveAttribute("data-dragging","true");
      await touch("touchEnd");
      await expect(row).not.toHaveAttribute("data-swipe-open","true");
      await expect.poll(()=>foreground.evaluate(e=>new DOMMatrixReadOnly(getComputedStyle(e).transform).m41)).toBe(0);
      expect(writes).toBe(0);
      // A paused release drops earlier motion samples. Assert the actual
      // distance boundary separately from the fling-varying cadence.
      for(const [delta,opened] of [[47,false],[48,true]] as const){
        await touch("touchStart");
        await touch("touchMove",delta);
        await expect(row).toHaveAttribute("data-dragging","true");
        const motion=await foreground.evaluate(e=>new DOMMatrixReadOnly(getComputedStyle(e).transform).m41);
        expect(motion*sign).toBeCloseTo(delta,0);
        await page.waitForTimeout(110);
        await touch("touchEnd");
        if(opened){
          await expect(row).toHaveAttribute("data-swipe-open","true");
          await page.keyboard.press("Escape");
        }
        await expect(row).not.toHaveAttribute("data-swipe-open","true");
        expect(writes).toBe(0);
      }
      await touch("touchStart");
      await touch("touchMove",37);
      await touch("touchMove",72);
      await touch("touchEnd");
      await expect(row).toHaveAttribute("data-swipe-open","true");
      expect(writes).toBe(0);
      const group=row.getByRole("group",{name:locale==="ar"?"خيارات المحادثة":"Chat-Aktionen",exact:true});
      const pin=group.getByRole("button",{name:locale==="ar"?"تثبيت":"Anheften",exact:true});
      await expect(pin).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(group).toHaveCount(0);
      const menu=row.getByRole("button",{name:locale==="ar"?"خيارات المحادثة":"Chat-Aktionen",exact:true});
      await expect(menu).toHaveCSS("opacity","1");
      await menu.tap();
      await expect(pin).toBeVisible();
      expect(writes).toBe(0);
      await page.keyboard.press("Escape");
      await expect(group).toHaveCount(0);
      await menu.focus();
      await page.keyboard.press("Enter");
      await expect(pin).toBeVisible();
      const [saved]=await Promise.all([
        page.waitForResponse(r=>new URL(r.url()).pathname===endpoint&&r.request().method()==="PATCH"),pin.click(),
      ]);
      expect(saved.ok()).toBe(true);
      await expect(row.getByRole("img",{name:locale==="ar"?"مثبتة":"Angeheftet",exact:true})).toBeVisible();
      expect(writes).toBe(1);
    }finally{
      await context.close();
      await school.close();
    }
  });
}

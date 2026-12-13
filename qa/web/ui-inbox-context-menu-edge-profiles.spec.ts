import {createHash,randomUUID} from "node:crypto";
import {mkdir,writeFile} from "node:fs/promises";
import {expect,test} from "@playwright/test";
import {threadReceipt,threadSummary} from "../../packages/contracts/src/comms/threads";
import {schoolFixtures} from "../fixtures/school";
import {fixtureApi} from "../support/api";
import {browserOptionsFor} from "../support/editor-platform";
import {localOrigin,performanceProduction} from "../support/target";

const adapter=process.env.QA_V3_INBOX_MENU_EDGE_ADAPTER??"android";
const browserOptions=browserOptionsFor(adapter);
test.use({...browserOptions,viewport:adapter==="web"?{width:1280,height:480}:{width:320,height:438},serviceWorkers:"block"});

for(const lang of [
  {locale:"ar",actor:"guardian-ar",direction:"rtl",menu:"خيارات المحادثة",actions:["تثبيت","كتم","أرشفة"],muted:"مكتومة"},
  {locale:"de",actor:"guardian-de",direction:"ltr",menu:"Chat-Aktionen",actions:["Anheften","Stumm","Archivieren"],muted:"Stumm"},
] as const){
  test(`UI-T07-05 Inbox visible action anchors the localized menu inside the short viewport (${lang.locale})`,async({browserName,page,context},info)=>{
    expect(browserName).toBe(adapter==="ios"?"webkit":"chromium");
    test.setTimeout(75_000);
    const school=schoolFixtures();
    try{
      await school.seed();
      const token=await school.bearer(lang.actor,"guardian");
      const auth={token,persona:"guardian" as const};
      const contacts=(await fixtureApi(school,"/directory?limit=100",auth)).payload.data;
      const office=contacts.find((entry:{target?:{kind:string}})=>entry.target?.kind==="office")?.target;
      expect(office,"known authorized school office in the isolated Guardian fixture").toBeTruthy();
      const {threadId}=threadReceipt.parse((await fixtureApi(school,"/threads",{
        ...auth,method:"POST",key:randomUUID(),body:{target:office},status:[200,201],
      })).payload.data);
      const clientMessageId=randomUUID();
      const body=lang.locale==="ar"?"رسالة اختبار لقياس موضع قائمة خيارات المحادثة ":"Synthetische Inbox-Nachricht für die Randprüfung ";
      const preview=body+clientMessageId.slice(0,8);
      await fixtureApi(school,`/threads/${threadId}/messages`,{
        ...auth,method:"POST",key:clientMessageId,body:{clientMessageId,body:preview},status:201,
      });
      const prefix=performanceProduction?"__Host-":"";
      const cookies={url:localOrigin,secure:performanceProduction,sameSite:"Lax" as const};
      await context.addCookies([
        {...cookies,name:prefix+"madrasty-session",value:token,httpOnly:true},
        {...cookies,name:prefix+"madrasty-csrf",value:randomUUID().replaceAll("-","")+randomUUID().replaceAll("-","")},
        {...cookies,name:"madrasty-ui-locale",value:lang.locale},
      ]);
      await page.goto(`/${lang.locale}/school/messages`);
      await expect(page.locator(".school-shell")).toHaveAttribute("data-platform",adapter);
      await expect(page.locator("html")).toHaveAttribute("dir",lang.direction);
      const row=page.locator(".inbox-panel .comms-swipe-row").filter({hasText:preview});
      const opener=row.getByRole("button",{name:lang.menu,exact:true});
      const menu=row.getByRole("group",{name:lang.menu,exact:true});
      const target=adapter==="android"?48:44;
      await opener.scrollIntoViewIfNeeded();
      await expect(opener).toBeVisible();
      // Canonical desktop affordance appears on keyboard focus; mobile
      // adapters must expose it at rest without a hover prerequisite.
      if(adapter==="web")await opener.focus();
      await expect(opener).toHaveCSS("opacity","1");
      const openerSize=(await opener.boundingBox())!;
      expect(openerSize.width).toBeGreaterThanOrEqual(target);
      expect(openerSize.height).toBeGreaterThanOrEqual(target);
      const baseline=page.url();
      const path=`/api/v1/threads/${threadId}/state`;
      const writes:string[]=[];
      const exact=(url:string,method:string)=>new URL(url).pathname===path&&method==="PATCH";
      page.on("request",request=>{if(exact(request.url(),request.method()))writes.push(request.postData()??"");});

      if(adapter==="web")await opener.press("Enter");
      else await opener.tap();
      await expect(menu).toBeVisible();
      await expect(opener).toHaveAttribute("aria-expanded","true");
      for(const name of lang.actions)await expect(menu.getByRole("button",{name,exact:true})).toBeEnabled();
      await expect(menu.getByRole("button")).toHaveCount(3);
      await expect(menu.getByRole("button",{name:lang.actions[0],exact:true})).toBeFocused();
      const layout=await menu.evaluate(el=>{
        const origin=el.closest(".comms-swipe-row")?.querySelector(".comms-row-menu");
        if(!origin)throw new Error("Missing existing Inbox row action anchor");
        const rect=(node:Element)=>{
          const {left,right,top,bottom,width,height}=node.getBoundingClientRect();
          return {left,right,top,bottom,width,height};
        };
        const v=window.visualViewport;
        return {menu:rect(el),origin:rect(origin),direction:getComputedStyle(origin).direction,
          actions:[...el.querySelectorAll("button")].map(rect),
          viewport:{left:v?.offsetLeft??0,top:v?.offsetTop??0,width:v?.width??innerWidth,height:v?.height??innerHeight}};
      });
      const {viewport,menu:box,origin}=layout;
      expect(layout.direction).toBe(lang.direction);
      const left=viewport.left+10,right=viewport.left+viewport.width-10;
      const top=viewport.top+10,bottom=viewport.top+viewport.height-10;
      expect(box.width).toBeGreaterThanOrEqual(Math.min(180,right-left)-1);
      expect(box.width).toBeLessThanOrEqual(Math.min(320,right-left)+1);
      expect(box.left).toBeGreaterThanOrEqual(left-1);
      expect(box.right).toBeLessThanOrEqual(right+1);
      expect(box.top).toBeGreaterThanOrEqual(top-1);
      expect(box.bottom).toBeLessThanOrEqual(bottom+1);
      expect(box.left).toBeCloseTo(Math.max(left,Math.min(
        lang.direction==="rtl"?origin.left:origin.right-box.width,right-box.width,
      )),0);
      // The panel must sit on an actual side of that opener, not at a
      // generic unrelated viewport coordinate. It can flip near an edge.
      const above=Math.abs(box.bottom-(origin.top-6))<=1;
      const below=Math.abs(box.top-(origin.bottom+6))<=1;
      expect(above||below,"anchored within 1 CSS px of the existing six-pixel gap").toBe(true);
      for(const action of layout.actions){
        expect(action.height).toBeGreaterThanOrEqual(target);
        expect(action.width).toBeGreaterThanOrEqual(target);
        expect(action.left).toBeGreaterThanOrEqual(box.left);
        expect(action.right).toBeLessThanOrEqual(box.right);
        expect(action.top).toBeGreaterThanOrEqual(box.top);
        expect(action.bottom).toBeLessThanOrEqual(box.bottom+1);
      }
      expect(writes).toEqual([]);
      await info.attach("inbox-context-menu-edge-geometry",{
        body:JSON.stringify({fixture:school.run,sha:process.env.GITHUB_SHA??null,adapter,locale:lang.locale,above,below,layout}),
        contentType:"application/json",
      });
      await mkdir("qa-artifacts/ui-after",{recursive:true});
      const imagePath=`qa-artifacts/ui-after/inbox-menu-edge-${adapter}-${lang.locale}.png`;
      const png=await page.screenshot({path:imagePath,animations:"disabled"});

      // Escape confirms the same visible origin receives focus again, then
      // use the existing permitted Mute action (not the older Pin probe).
      await page.keyboard.press("Escape");
      await expect(menu).toHaveCount(0);
      await expect(opener).toBeFocused();
      if(adapter==="web")await opener.press("Enter");
      else await opener.tap();
      const mute=menu.getByRole("button",{name:lang.actions[1],exact:true});
      const result=page.waitForResponse(response=>exact(response.url(),response.request().method()));
      if(adapter==="web")await mute.press("Enter");
      else await mute.tap();
      expect((await result).ok()).toBe(true);
      await expect(menu).toHaveCount(0);
      await expect(opener).toBeFocused();
      await expect(row.getByRole("img",{name:lang.muted,exact:true})).toBeVisible();
      expect(writes.map(item=>JSON.parse(item))).toEqual([{muted:true}]);
      const rows=threadSummary.array().parse((await fixtureApi(school,"/threads?limit=25&includeEmpty=false",auth)).payload.data);
      expect(rows.find(item=>item.id===threadId)).toMatchObject({muted:true,pinned:false,archived:false});
      await expect(page).toHaveURL(baseline);
      await mkdir("qa-artifacts/ui-manifests",{recursive:true});
      await writeFile(`qa-artifacts/ui-manifests/inbox-menu-edge-${adapter}-${lang.locale}.json`,JSON.stringify({
        caseId:"UI-T07-05",owner:"WF-026",candidate:process.env.GITHUB_SHA??null,adapter,locale:lang.locale,
        above,below,layout,returnedFocus:true,signedMuteOnly:true,writes:1,
        screenshots:[{path:imagePath,sha256:createHash("sha256").update(png).digest("hex")}],
      }));
    }finally{await school.close();}
  });
}

import {createHash,randomUUID} from "node:crypto";
import {mkdir,writeFile} from "node:fs/promises";
import {expect,test} from "@playwright/test";
import {directoryEntrySchema} from "../../packages/contracts/src/account";
import {threadDetail,threadReceipt} from "../../packages/contracts/src/comms/threads";
import {setUpCalendar} from "../fixtures/calendar";
import {schoolFixtures} from "../fixtures/school";
import {fixtureApi} from "../support/api";
import {browserOptionsFor} from "../support/editor-platform";
import {localOrigin,performanceProduction} from "../support/target";

const adapter=process.env.QA_V3_CONVERSATION_MENU_EDGE_ADAPTER??"android";
test.use({...browserOptionsFor(adapter),viewport:adapter==="web"?{width:1280,height:320}:{width:320,height:438},serviceWorkers:"block"});
for(const lang of [
  {locale:"de",actor:"guardian-de",dir:"ltr",menu:/^Nachrichtenoptionen/,reply:"Antworten",copy:"Text kopieren",cancel:"Antwort verwerfen"},
  {locale:"ar",actor:"guardian-ar",dir:"rtl",menu:/^إجراءات الرسالة/,reply:"رد",copy:"نسخ النص",cancel:"إلغاء الرد"},
] as const){
test(`UI-T07-05 Conversation existing message options fit the authorized edge and retain reply access (${lang.locale})`,async({page,context,browserName})=>{
  test.setTimeout(110_000);
  expect(browserName).toBe(adapter==="ios"?"webkit":"chromium");
  const school=schoolFixtures();
  const browserWrites:string[]=[];
  try{
    await school.seed();
    await setUpCalendar(school,await school.bearer("admin","admin"));
    const token=await school.bearer(lang.actor,"guardian");
    const auth={token,persona:"guardian" as const};
    const directory=directoryEntrySchema.array().parse((await fixtureApi(school,"/directory?limit=100",auth)).payload.data);
    const office=directory.find(item=>item.target.kind==="office");
    expect(office,"the isolated Guardian must have the scoped school office").toBeTruthy();
    const {threadId,canReply}=threadReceipt.parse((await fixtureApi(school,"/threads",{
      ...auth,method:"POST",key:randomUUID(),body:{target:office!.target},status:[200,201],
    })).payload.data);
    expect(canReply).toBe(true);
    const messageId=randomUUID(),preview=(lang.locale==="de"?"Synthetische Nachricht mit langem Wortlaut für die Nachrichtenoptionen ":"رسالة اختبار اصطناعية طويلة لقياس موضع قائمة إجراءات الرسالة ")+messageId.slice(0,8);
    await fixtureApi(school,`/threads/${threadId}/messages`,{
      ...auth,method:"POST",key:messageId,body:{clientMessageId:messageId,body:preview},status:201,
    });
    const readThread=async()=>threadDetail.parse((await fixtureApi(school,"/threads/"+threadId,auth)).payload.data);
    const created=await readThread();
    // Set only the disposable fixture's read baseline before browser input.
    // The test should not confuse opening a new unread thread with a menu write.
    if(created.readThroughSeq!==created.lastSequence)await fixtureApi(school,`/threads/${threadId}/state`,{
      ...auth,method:"PATCH",body:{readThroughSeq:created.lastSequence},
    });
    const before=await readThread();
    expect(before.readThroughSeq).toBe(before.lastSequence);
    const prefix=performanceProduction?"__Host-":"";
    const cookie={url:localOrigin,secure:performanceProduction,sameSite:"Lax" as const};
    await context.addCookies([
      {...cookie,name:prefix+"madrasty-session",value:token,httpOnly:true},
      {...cookie,name:prefix+"madrasty-csrf",value:randomUUID().replaceAll("-","")+randomUUID().replaceAll("-","")},
      {...cookie,name:"madrasty-ui-locale",value:lang.locale},
    ]);
    await context.route(url=>url.origin===localOrigin&&/^\/api\/v1\/threads(?:\/|$)/.test(url.pathname),async route=>{
      const request=route.request(),method=request.method();
      if(["GET","HEAD","OPTIONS"].includes(method))return await route.continue();
      browserWrites.push(method+" "+new URL(request.url()).pathname);
      await route.abort();
    });
    const origin=`/${lang.locale}/school/messages`;
    expect((await page.goto(origin))?.status()).toBe(200);
    await expect(page.locator(".school-shell")).toHaveAttribute("data-platform",adapter);
    await expect(page.locator("html")).toHaveAttribute("dir",lang.dir);
    const link=page.locator(".inbox-panel .comms-swipe-row").filter({hasText:preview}).locator("a.comms-thread-row");
    await expect(link).toBeVisible();
    if(adapter==="web")await link.click();else await link.tap();
    await expect(page).toHaveURL(url=>url.pathname===origin&&url.searchParams.get("thread")===threadId);
    const baseURL=page.url();
    const message=page.locator("li.comms-message").filter({hasText:preview});
    const opener=message.locator("summary.comms-message-menu-trigger");
    const menu=message.getByRole("group",{name:lang.menu});
    const reply=menu.getByRole("button",{name:lang.reply,exact:true});
    const copy=menu.getByRole("button",{name:lang.copy,exact:true});
    const draft=page.locator(".comms-reply-draft");
    const open=async()=>{
      await opener.scrollIntoViewIfNeeded();
      if(adapter==="web"){await opener.focus();await opener.press("Enter");}
      else await opener.tap();
      await expect(opener).toHaveAttribute("aria-expanded","true");
      await expect(reply).toBeFocused();
      await expect(copy).toBeEnabled();
    };
    await expect(opener).toHaveAccessibleName(lang.menu);
    await open();
    const layout=await menu.evaluate(el=>{
      const origin=el.closest("details.comms-message-actions")?.querySelector("summary.comms-message-menu-trigger");
      if(!origin)throw Error("Missing existing message menu summary anchor");
      const rect=(node:Element)=>{
        const {left,right,top,bottom,width,height}=node.getBoundingClientRect();
        return {left,right,top,bottom,width,height};
      };
      const v=window.visualViewport;
      return {menu:rect(el),origin:rect(origin),dir:getComputedStyle(origin).direction,
        viewport:{left:v?.offsetLeft??0,top:v?.offsetTop??0,width:v?.width??innerWidth,height:v?.height??innerHeight}};
    });
    const target=adapter==="android"?48:44;
    const {viewport,menu:box,origin:anchor}=layout;
    const left=viewport.left+10,right=viewport.left+viewport.width-10;
    const top=viewport.top+10,bottom=viewport.top+viewport.height-10;
    expect(layout.dir).toBe(lang.dir);
    expect(anchor.width).toBeGreaterThanOrEqual(target);
    expect(anchor.height).toBeGreaterThanOrEqual(target);
    expect(Math.min(anchor.top-top,bottom-anchor.bottom),"real message opener close to a vertical edge").toBeLessThanOrEqual(135);
    expect(box.left).toBeGreaterThanOrEqual(left-1);
    expect(box.right).toBeLessThanOrEqual(right+1);
    expect(box.top).toBeGreaterThanOrEqual(top-1);
    expect(box.bottom).toBeLessThanOrEqual(bottom+1);
    expect(box.width).toBeGreaterThanOrEqual(Math.min(180,right-left)-1);
    expect(box.width).toBeLessThanOrEqual(Math.min(320,right-left)+1);
    expect(box.left).toBeCloseTo(Math.max(left,Math.min(lang.dir==="rtl"?anchor.left:anchor.right-box.width,right-box.width)),0);
    const above=Math.abs(box.bottom-(anchor.top-6))<=1,below=Math.abs(box.top-(anchor.bottom+6))<=1;
    expect(above||below,"actual same-message opener within the six-pixel edge-adaptive gap").toBe(true);
    const actionBounds=await Promise.all([reply,copy].map(async action=>{
      const bounds=(await action.boundingBox())!;
      expect(bounds.width).toBeGreaterThanOrEqual(target);
      expect(bounds.height).toBeGreaterThanOrEqual(target);
      expect(bounds.x).toBeGreaterThanOrEqual(box.left);
      expect(bounds.x+bounds.width).toBeLessThanOrEqual(box.right+1);
      expect(bounds.y).toBeGreaterThanOrEqual(box.top);
      expect(bounds.y+bounds.height).toBeLessThanOrEqual(box.bottom+1);
      return bounds;
    }));
    const path=`qa-artifacts/ui-after/conversation-menu-edge-${adapter}-${lang.locale}.png`;
    await mkdir("qa-artifacts/ui-after",{recursive:true});
    const png=await page.screenshot({path,animations:"disabled"});
    await page.keyboard.press("Escape");
    await expect(menu).toHaveCount(0);
    await expect(opener).toBeFocused();
    await expect(draft).toHaveCount(0);
    await open();
    if(adapter==="web")await reply.press("Enter");else await reply.tap();
    await expect(draft.getByText(preview,{exact:true})).toBeVisible();
    await expect(menu).toHaveCount(0);
    await expect(opener).toHaveAttribute("aria-expanded","false");
    const cancel=draft.getByRole("button",{name:lang.cancel,exact:true});
    if(adapter==="web")await cancel.press("Enter");else await cancel.tap();
    await expect(draft).toHaveCount(0);
    await expect(page).toHaveURL(baseURL);
    expect(browserWrites).toEqual([]);
    const after=await readThread();
    for(const key of ["lastSequence","readThroughSeq","pinned","muted","archived"] as const)expect(after[key]).toBe(before[key]);
    await mkdir("qa-artifacts/ui-manifests",{recursive:true});
    await writeFile(`qa-artifacts/ui-manifests/conversation-menu-edge-${adapter}-${lang.locale}.json`,JSON.stringify({
      candidate:process.env.GITHUB_SHA??null,fixture:school.run,caseId:"UI-T07-05",owner:"WF-018",adapter,
      locale:lang.locale,above,below,layout,actionBounds,returnedFocus:true,repliedToExactMessageLocally:true,writes:0,
      screenshots:[{path,sha256:createHash("sha256").update(png).digest("hex")}],
    }));
  }finally{await school.close();}
});
}

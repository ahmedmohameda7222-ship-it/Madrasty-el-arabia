import {randomUUID} from "node:crypto";
import {writeFile} from "node:fs/promises";
import {expect,test,type Browser} from "@playwright/test";
import {threadReceipt,threadDetail} from "../../packages/contracts/src/comms/threads";
import {chatMessage} from "../../packages/contracts/src/comms/messages";
import {broadcastPreview,broadcastReceipt,broadcastEntry} from "../../packages/contracts/src/comms/broadcasts";
import {schoolFixtures} from "../fixtures/school";
import {setUpCalendar} from "../fixtures/calendar";
import {w21w22ContactAudience} from "../fixtures/w21-w22-contact-audience";
import {fixtureApi} from "../support/api";
import {localOrigin,performanceProduction} from "../support/target";
async function session(browser:Browser,token:string){
 const context=await browser.newContext({baseURL:localOrigin,viewport:{width:390,height:844},serviceWorkers:"block"});
 const prefix=performanceProduction?"__Host-madrasty-":"madrasty-",common={url:localOrigin,secure:performanceProduction,sameSite:"Lax" as const};
 await context.addCookies([{...common,name:prefix+"session",value:token,httpOnly:true},{...common,name:prefix+"csrf",value:randomUUID().replaceAll("-","").repeat(2)}]);return context;
}
test("W21 confirmed empty Guardian inbox opens current-class contact and sends exactly one private first message",async({browser},info)=>{
 test.setTimeout(150_000);const school=schoolFixtures();
 try{
  await school.seed();const admin=await school.bearer("admin","admin");
  const {family,stranger,teacher,inbox,acceptance:a}=await w21w22ContactAudience(school,await setUpCalendar(school,admin));
  const context=await session(browser,family.token);
  try{
   const page=await context.newPage();await page.goto("/de/school/messages");
   const start=page.getByRole("link",{name:"Neue Nachricht",exact:true});
   await expect(page.locator(".inbox-panel [data-async-state='empty']")).toHaveText("Noch keine Unterhaltungen.");await expect(start).toBeVisible();await expect(page.locator(".comms-compose-action")).toHaveCount(1);await expect(page.locator("[data-inbox-start-conversation]")).toHaveCount(0);
   const arabic=await context.newPage();await arabic.goto("/ar/school/messages");await expect(arabic.locator(".inbox-panel [data-async-state='empty']")).toHaveText("لا توجد محادثات بعد.");await expect(arabic.getByRole("link",{name:"رسالة جديدة",exact:true})).toBeVisible();await expect(arabic.locator(".comms-compose-action")).toHaveCount(1);await expect(arabic.locator("[data-inbox-start-conversation]")).toHaveCount(0);await arabic.screenshot({path:info.outputPath("w21-empty-ar.png")});await arabic.close();
   await page.screenshot({path:info.outputPath("w21-empty.png")});await start.click();
   const target=page.locator(`[data-directory-id="${a.target.id}"]`);
   await expect(target).toContainText(a.target.displayName!);await expect(target).toContainText(a.appleName);
   await expect(page.locator(`[data-directory-id="${a.denied.id}"]`)).toHaveCount(0);
   await target.click();await expect(page.getByRole("heading",{name:a.target.displayName!,exact:true})).toBeVisible();
   await expect(page.locator('[data-contact-channel="direct"]')).toContainText("1 Empfänger · Private Unterhaltung");
   await expect(page.locator('[data-contact-channel="direct"]')).toContainText("Antworten nach bestätigter Berechtigung");
   expect(await inbox()).toEqual([]);
   const input=page.getByRole("textbox",{name:"Nachricht schreiben",exact:true});await input.fill(a.message);
   const post=page.waitForResponse(r=>new URL(r.url()).pathname==="/api/v1/threads"&&r.request().method()==="POST");
   await page.getByRole("button",{name:"Senden",exact:true}).click();const response=await post;expect([200,201]).toContain(response.status());
   const receipt=threadReceipt.parse((await response.json()).data);expect(receipt.kind).toBe("direct");expect(receipt.canReply).toBe(true);
   expect(response.request().postDataJSON().target).toEqual(a.target.target);expect(response.request().postDataJSON().firstMessage.body).toBe(a.message);
   await expect(page).toHaveURL(url=>url.searchParams.get("thread")===receipt.threadId);
   const messagePath=`/threads/${receipt.threadId}/messages?limit=30`;
   const sender=chatMessage.array().parse((await fixtureApi(school,messagePath,family)).payload.data),recipient=chatMessage.array().parse((await fixtureApi(school,messagePath,teacher)).payload.data);
   expect(sender).toHaveLength(1);expect(recipient).toHaveLength(1);expect(sender[0].id).toBe(recipient[0].id);expect(sender[0].body).toBe(a.message);expect(sender[0].clientMessageId).toBe(response.request().postDataJSON().firstMessage.clientMessageId);
   const detail=threadDetail.parse((await fixtureApi(school,`/threads/${receipt.threadId}`,family)).payload.data);expect(detail.contact?.displayName).toBe(a.target.displayName);
   await fixtureApi(school,messagePath,{...stranger,status:404});await fixtureApi(school,`/threads/${receipt.threadId}`,{...stranger,status:404});
   await expect(page.locator(`#message-${sender[0].id}`)).toContainText(a.message);await page.screenshot({path:info.outputPath("w21-first-sent.png")});
   await page.goto("/de/school/messages");await expect(page.getByText(a.message,{exact:true})).toBeVisible();expect((await inbox()).map(t=>t.id)).toEqual([receipt.threadId]);
  }finally{await context.close()}
 }finally{await school.close()}
});
test("W22 exact class audience preview publishes once and receipt opens real sent status without recipient scope leak",async({browser},info)=>{
 test.setTimeout(150_000);const school=schoolFixtures();
 try{
  await school.seed();const adminToken=await school.bearer("admin","admin");
  const {admin,family,otherFamily,stranger,teacher,sent,acceptance:a}=await w21w22ContactAudience(school,await setUpCalendar(school,adminToken),false);
  const context=await session(browser,admin.token);
  try{
   const page=await context.newPage();await page.goto("/de/school/messages");await expect(page.getByRole("link",{name:"Broadcast",exact:true})).toHaveCount(0);await page.goto("/de/school/more/broadcasts");await page.getByRole("button",{name:"Neue Mitteilung",exact:true}).click();
   // Whole-tab reflow at the actual rendered 320/390px widths and 100/200%
   // root text scale; measure real glyph boxes, not only the outer button.
   const geometry:unknown[]=[];
   async function tabGeometry(mode:"compose"|"history"){
   const nav=page.locator(".comms-broadcast-navigation");
   for(const width of [320,390])for(const scale of [100,200]){
     await page.setViewportSize({width,height:844});
     const style=await page.addStyleTag({content:`html{font-size:${scale}%!important}`});
     try{
       await expect.poll(()=>page.locator("html").evaluate(el=>parseFloat(getComputedStyle(el).fontSize))).toBe(scale===200?32:16);
       const result=await nav.evaluate(el=>{
         const group=el.getBoundingClientRect();
         const tabs=Array.from(el.querySelectorAll("button")).map(button=>{
           const outer=button.getBoundingClientRect(),label=button.querySelector(".broadcast-navigation-label");
           if(!label||label.childNodes.length!==1||label.firstChild?.nodeType!==Node.TEXT_NODE)throw Error("Expected actual tab label text node");
           const node=label.firstChild,text=node.textContent??"",range=document.createRange(),lines=new Map<number,number>();let index=0,inside=true;
           for(const character of text){
             range.setStart(node,index);index+=character.length;range.setEnd(node,index);
             for(const rect of Array.from(range.getClientRects())){
               const top=Math.round(rect.top);lines.set(top,(lines.get(top)??0)+1);
               inside&&=rect.left>=outer.left-1&&rect.right<=outer.right+1&&rect.top>=outer.top-1&&rect.bottom<=outer.bottom+1;
             }
           }
           return {text,lines:[...lines.values()],inside,outerInside:outer.left>=group.left-1&&outer.right<=group.right+1,height:outer.height,pressed:button.getAttribute("aria-pressed")};
         });
         return {width:group.width,scrollWidth:el.scrollWidth,clientWidth:el.clientWidth,tabs};
       });
       expect(result.scrollWidth-result.clientWidth).toBeLessThanOrEqual(1);
       expect(result.tabs.map(tab=>tab.text)).toEqual(["Neu","Veröffentlicht"]);
       expect(result.tabs.map(tab=>tab.pressed)).toEqual(mode==="compose"?["true","false"]:["false","true"]);
       for(const tab of result.tabs){
         expect(tab.inside&&tab.outerInside).toBe(true);expect(tab.height).toBeGreaterThanOrEqual(44);
         expect(tab.lines.reduce((a,b)=>a+b,0)).toBe(tab.text.length);
         expect(tab.lines.every(chars=>chars>=3),"No stranded final letters").toBe(true);
       }
       if(scale===100)expect(result.tabs.every(tab=>tab.lines.length===1)).toBe(true);
       geometry.push({mode,viewportWidth:width,scale,...result});await nav.screenshot({path:info.outputPath(`w22-tabs-${mode}-${width}-${scale}.png`),animations:"disabled"});
     }finally{await style.evaluate(el=>el.remove());}
   }
   await page.setViewportSize({width:390,height:844});
   }


   await page.getByRole("combobox",{name:"Zielgruppe",exact:true}).selectOption("class_guardians");await page.getByRole("combobox",{name:"Klasse",exact:true}).selectOption(a.appleId);
   await page.getByLabel("Titel",{exact:true}).fill(a.title);await page.getByLabel("Text der Mitteilung",{exact:true}).fill(a.body);
   const previewResponse=page.waitForResponse(r=>new URL(r.url()).pathname==="/api/v1/broadcasts/preview"&&r.request().method()==="POST");await page.getByRole("button",{name:"Vorschau erstellen",exact:true}).click();
   const preview=await previewResponse;expect(preview.status()).toBe(201);const review=broadcastPreview.parse((await preview.json()).data);
   expect(review.audience).toEqual({kind:"class_guardians",classId:a.appleId});expect(review.counts).toEqual(a.counts);
   const ui=page.locator(".comms-broadcast-review");await expect(ui.locator("[data-preview-audience]")).toHaveText(`Sorgeberechtigte · ${a.appleName}`);await expect(ui).toContainText(`Anzahl der Empfänger · ${a.count}`);
   await expect(ui.locator("[data-preview-channel-summary]")).toContainText("Keine Gruppen-Antwort");await expect(ui.locator("[data-preview-delivery-help]")).not.toHaveAttribute("open","");
   expect(await ui.evaluate(el=>!!(el.querySelector("article")!.compareDocumentPosition(el.querySelector("[data-preview-channel-summary]")!)&Node.DOCUMENT_POSITION_FOLLOWING))).toBe(true);
   const help=ui.locator("[data-preview-delivery-help] summary");await help.click();await expect(ui.getByText(/Anzahl der berechtigten Empfänger in der Vorschau ist keine Zustellbestätigung/)).toBeVisible();await expect(ui.getByText(/Antworten hängen von den Rechten/)).toBeVisible();await help.click();
   expect((await sent()).filter(r=>r.copy.de.title===a.title)).toEqual([]);await page.screenshot({path:info.outputPath("w22-class-preview.png"),fullPage:true});
   await tabGeometry("compose");
   const confirm=ui.getByRole("button",{name:"Veröffentlichung bestätigen",exact:true});await confirm.scrollIntoViewIfNeeded();await expect(confirm).toBeInViewport({ratio:1});await page.screenshot({path:info.outputPath("w22-confirm-visible.png")});
   const publishResponse=page.waitForResponse(r=>new URL(r.url()).pathname==="/api/v1/broadcasts"&&r.request().method()==="POST");await page.getByRole("button",{name:"Veröffentlichung bestätigen",exact:true}).click();
   const publish=await publishResponse;expect(publish.status()).toBe(201);const receipt=broadcastReceipt.parse((await publish.json()).data);expect(receipt.recipientCount).toBe(a.count);
   await page.getByRole("button",{name:"Mitteilung ansehen",exact:true}).click();
   const record=page.locator(`#broadcast-history-${receipt.publicationId}`);const expanded=record.locator("..");await expect(expanded).toHaveJSProperty("open",true);await expect(record).toContainText(a.title);await expect(page.locator("#broadcast-heading")).toHaveText("Mitteilungen");await expect(page.locator("#broadcast-history-mode")).toHaveText("Veröffentlicht");
   await expect(record.locator("[data-broadcast-publication-status]")).toHaveText("In der App veröffentlicht");await expect(record.locator("[data-broadcast-dispatch-summary]")).toContainText("Wartet auf Vorbereitung · 3");await expect(record.locator("[data-broadcast-email-summary]")).toContainText("Zugestellt · 0");
   const records=(await sent()).filter(r=>r.copy.de.title===a.title);expect(records).toHaveLength(1);expect(records[0].id).toBe(receipt.publicationId);expect(records[0].audience).toEqual(review.audience);expect(records[0].recipientCount).toBe(a.count);
   await expect(expanded).toContainText(`Anzahl der Empfänger · ${a.count}`);await expect(expanded).toContainText("Vom Anbieter angenommen");await expect(expanded).toContainText("Zugestellt");
   await page.screenshot({path:info.outputPath("w22-exact-sent.png"),fullPage:true});
   await tabGeometry("history");
   await writeFile(info.outputPath("w22-tab-geometry.json"),JSON.stringify(geometry,null,2));
   const path=`/broadcasts/inbox/${receipt.publicationId}?locale=de`;
   for(const scope of [family,otherFamily]){const received=broadcastEntry.parse((await fixtureApi(school,path,scope)).payload.data);expect(received.title).toBe(a.title);expect(received.body).toBe(a.body);expect(received.id).toBe(receipt.publicationId);}
   for(const scope of [stranger,teacher])await fixtureApi(school,path,{...scope,status:404});
   const worker=process.env.SCHOOL_WORKER_SECRET;expect(worker).toBeTruthy();
   let entries=[] as ReturnType<typeof broadcastEntry.parse>[];
   for(let n=0;n<24;n++){entries=await Promise.all([family,otherFamily].map(scope=>fixtureApi(school,path,scope).then(r=>broadcastEntry.parse(r.payload.data))));if(entries.every(r=>r.threadId&&r.messageId))break;await fixtureApi(school,"/internal/dispatch",{method:"POST",token:worker!})}
   expect(entries.every(r=>r.threadId&&r.messageId)).toBe(true);expect(entries[0].threadId).not.toBe(entries[1].threadId);
   for(const [index,scope] of [family,otherFamily].entries()){const e=entries[index],other=entries[1-index];const messages=chatMessage.array().parse((await fixtureApi(school,`/threads/${e.threadId}/messages?limit=30`,scope)).payload.data);expect(messages.filter(m=>m.broadcastId===receipt.publicationId).map(m=>m.id)).toEqual([e.messageId]);await fixtureApi(school,`/threads/${other.threadId}`,{...scope,status:404})}
  }finally{await context.close()}
 }finally{await school.close()}
});

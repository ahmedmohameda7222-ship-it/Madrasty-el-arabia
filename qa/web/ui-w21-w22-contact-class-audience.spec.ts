import {randomUUID} from "node:crypto";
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
   const start=page.getByRole("link",{name:"Unterhaltung beginnen",exact:true});
   await expect(page.locator(".inbox-panel [data-async-state='empty']")).toHaveText("Noch keine Unterhaltungen.");await expect(start).toBeVisible();await expect(page.locator(".comms-compose-action")).toHaveCount(0);
   const arabic=await context.newPage();await arabic.goto("/ar/school/messages");await expect(arabic.locator(".inbox-panel [data-async-state='empty']")).toHaveText("لا توجد محادثات بعد.");await expect(arabic.getByRole("link",{name:"ابدأ محادثة",exact:true})).toBeVisible();await expect(arabic.locator(".comms-compose-action")).toHaveCount(0);await arabic.screenshot({path:info.outputPath("w21-empty-ar.png")});await arabic.close();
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
   const page=await context.newPage();await page.goto("/de/school/messages");await page.getByRole("button",{name:"Erstellen",exact:true}).click();await page.getByRole("link",{name:"Broadcast",exact:true}).click();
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
   const confirm=ui.getByRole("button",{name:"Veröffentlichung bestätigen",exact:true});await confirm.scrollIntoViewIfNeeded();await expect(confirm).toBeInViewport({ratio:1});await page.screenshot({path:info.outputPath("w22-confirm-visible.png")});
   const publishResponse=page.waitForResponse(r=>new URL(r.url()).pathname==="/api/v1/broadcasts"&&r.request().method()==="POST");await page.getByRole("button",{name:"Veröffentlichung bestätigen",exact:true}).click();
   const publish=await publishResponse;expect(publish.status()).toBe(201);const receipt=broadcastReceipt.parse((await publish.json()).data);expect(receipt.recipientCount).toBe(a.count);
   await page.getByRole("button",{name:"Mitteilung ansehen",exact:true}).click();
   const record=page.locator(`#broadcast-history-${receipt.publicationId}`);const expanded=record.locator("..");await expect(expanded).toHaveJSProperty("open",true);await expect(record).toContainText(a.title);await expect(page.locator("#broadcast-heading")).toHaveText("Mitteilungen");await expect(page.locator("#broadcast-history-mode")).toHaveText("Veröffentlicht");
   await expect(record.locator("[data-broadcast-publication-status]")).toHaveText("In der App veröffentlicht");await expect(record.locator("[data-broadcast-dispatch-summary]")).toContainText("Wartet auf Vorbereitung · 3");await expect(record.locator("[data-broadcast-email-summary]")).toContainText("Zugestellt · 0");
   const records=(await sent()).filter(r=>r.copy.de.title===a.title);expect(records).toHaveLength(1);expect(records[0].id).toBe(receipt.publicationId);expect(records[0].audience).toEqual(review.audience);expect(records[0].recipientCount).toBe(a.count);
   await expect(expanded).toContainText(`Anzahl der Empfänger · ${a.count}`);await expect(expanded).toContainText("Vom Anbieter angenommen");await expect(expanded).toContainText("Zugestellt");
   await page.screenshot({path:info.outputPath("w22-exact-sent.png"),fullPage:true});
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

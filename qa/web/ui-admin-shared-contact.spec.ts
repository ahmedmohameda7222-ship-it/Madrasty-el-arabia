import {expect,test} from "@playwright/test";
import {randomUUID} from "node:crypto";
import {schoolFixtures} from "../fixtures/school";
import {fixtureApi} from "../support/api";
import {setUpCalendar} from "../fixtures/calendar";
import {localOrigin,performanceProduction} from "../support/target";

test("admin school sender is default and private conversation is explicitly selected",async({page,context},info)=>{
 test.setTimeout(120000);
 const school=schoolFixtures();
 try{
  await school.seed();
  const token=await school.bearer("admin","admin");
  await setUpCalendar(school,token);
  const guardian=await school.bearer("guardian-ar","guardian");
  const peer=await school.bearer("admin-two","admin");
  const parent=(await fixtureApi(school,"/directory?role=guardian&limit=100",{token})).payload.data.find((x:{displayName:string})=>x.displayName==="سلمى عبد الرحمن محمد");
  expect(parent).toBeTruthy();
  const shared=(await fixtureApi(school,"/threads",{token:guardian,persona:"guardian",method:"POST",key:randomUUID(),body:{target:{kind:"office",id:"student_affairs"}}})).payload.data.threadId;
  const prefix=performanceProduction?"__Host-madrasty-":"madrasty-";
  await context.addCookies([{name:prefix+"session",value:token,url:localOrigin,httpOnly:true,secure:performanceProduction,sameSite:"Lax"},{name:prefix+"csrf",value:"a".repeat(64),url:localOrigin,secure:performanceProduction,sameSite:"Lax"}]);
  await page.setViewportSize({width:390,height:844});
  await page.goto("/de/school/messages");
  await expect(page.getByRole("link",{name:"Neue Nachricht",exact:true})).toHaveCount(1);
  await page.getByRole("link",{name:"Neue Nachricht",exact:true}).click();
  // Admin directory begins with all currently authorized people.
  await expect(page).toHaveURL(url=>url.pathname==="/de/directory",{timeout:30000});
  const search=page.getByRole("searchbox");
  await expect(search).toBeVisible();
  await expect(page.getByRole("button",{name:"Alle Personen",exact:true})).toHaveCount(0);
  await search.fill(parent.displayName);
  const row=page.locator(".comms-person-row").filter({hasText:parent.displayName});
  await expect(row).toBeVisible();
  await row.click();
  const sender=page.getByLabel("Senden als");
  await expect(sender).toHaveValue("school",{timeout:30000});
  await page.screenshot({path:info.outputPath("school-sender-default.png"),fullPage:true});
  await sender.selectOption("personal");
  await expect(sender).toHaveValue("personal");
  await page.screenshot({path:info.outputPath("personal-sender.png"),fullPage:true});
  await page.getByRole("button",{name:"Unterhaltung öffnen",exact:true}).click();
  await expect(page).toHaveURL(url=>/^[a-f0-9-]{36}$/.test(url.searchParams.get("thread")??""),{timeout:30000});
  const privateId=new URL(page.url()).searchParams.get("thread")!;
  expect(privateId).not.toBe(shared);
  await fixtureApi(school,"/threads/"+privateId,{token:peer,status:404});
  await fixtureApi(school,"/threads/"+privateId,{token:guardian});
  await expect(page.locator(".comms-conversation")).toBeVisible();
  await page.getByRole("link",{name:"Zurück zu den Chats"}).click();
  await expect(page.locator(".inbox-panel")).toBeVisible();
  // Empty office threads are intentionally absent from the inbox until a message exists.
  await page.goto("/de/school/messages?thread="+shared);
  await expect(page).toHaveURL(url=>url.searchParams.get("thread")===shared);
  await expect(page.getByRole("button",{name:"Kontaktinformationen"})).toBeVisible();
  await expect(page.getByText(/Verknüpfte Einträge|Vorgangsstatus|Vorgang bearbeiten|Zuständige Person/)).toHaveCount(0);
 }finally{await school.close();}
});

for(const audienceKind of ["all_teachers","all_guardians"] as const){
test(audienceKind==="all_teachers"
 ?"Contact broadcast delivers one private school message from single language content"
 :"Contact broadcast reaches all guardians once and excludes teachers",async({page,context},info)=>{
 test.setTimeout(120000);
 const school=schoolFixtures();
 try{
  await school.seed();
  const token=await school.bearer("admin","admin"),peer=await school.bearer("admin-two","admin");
  await setUpCalendar(school,token);
  const teacher=await school.bearer("teacher","teacher"),guardian=await school.bearer("guardian-ar","guardian");
  const prefix=performanceProduction?"__Host-madrasty-":"madrasty-";
  const cookie=(value:string)=>({name:prefix+"session",value,url:localOrigin,httpOnly:true,secure:performanceProduction,sameSite:"Lax" as const});
  await context.addCookies([cookie(token),{name:prefix+"csrf",value:"a".repeat(64),url:localOrigin,secure:performanceProduction,sameSite:"Lax"}]);
  await page.setViewportSize({width:320,height:844});
  await page.emulateMedia({colorScheme:"dark"});
  await page.goto("/de/school/messages");
  await expect(page.getByRole("link",{name:"Broadcast",exact:true})).toHaveCount(0);
  // Legacy authorized broadcast surface remains reachable by its own route, not Kontakt.
  await page.goto("/de/school/more/broadcasts");
  await page.getByRole("button",{name:"Neue Mitteilung",exact:true}).click();
  const audience=page.getByLabel("Zielgruppe",{exact:true});
  await expect(audience).toBeVisible({timeout:30000});
  await audience.selectOption(audienceKind);
  const title="QA Broadcast "+randomUUID().slice(0,8),body="QA broadcast single language "+randomUUID();
  await page.getByLabel("Titel",{exact:true}).fill(title);
  await page.getByLabel("Text der Mitteilung",{exact:true}).fill(body);
  const preview=page.waitForResponse(r=>new URL(r.url()).pathname.endsWith("/broadcasts/preview")&&r.request().method()==="POST");
  await page.getByRole("button",{name:"Vorschau erstellen",exact:true}).click();
  const prepared=await preview;
  expect(prepared.status()).toBe(201);
  const review=(await prepared.json()).data;
  expect(review.audience.kind).toBe(audienceKind);
  expect(review.copy.ar.title).toBe(title);
  expect(review.copy.de.title).toBe(title);
  expect(review.copy.ar.body).toBe(body);
  expect(review.copy.de.body).toBe(body);
  expect(review.counts.ar+review.counts.de).toBeGreaterThan(0);
  await page.screenshot({path:info.outputPath("broadcast-preview.png"),fullPage:true});
  const published=page.waitForResponse(r=>new URL(r.url()).pathname.endsWith("/broadcasts")&&r.request().method()==="POST");
  await page.getByRole("button",{name:"Veröffentlichung bestätigen",exact:true}).click();
  const response=await published;
  expect(response.status()).toBe(201);
  const receipt=(await response.json()).data;
  expect(receipt.recipientCount).toBe(review.counts.ar+review.counts.de);
  const history=(await fixtureApi(school,"/broadcasts?limit=100",{token:peer})).payload.data;
  expect(history.filter((x:{id:string})=>x.id===receipt.publicationId)).toHaveLength(1);
  expect(history.filter((x:{copy:{de:{title:string}}})=>x.copy.de.title===title)).toHaveLength(1);
  const recipient=audienceKind==="all_teachers"?teacher:guardian;
  const denied=audienceKind==="all_teachers"?guardian:teacher;
  const inboxPath="/broadcasts/inbox/"+receipt.publicationId;
  await fixtureApi(school,inboxPath,{token:denied,status:404});
  const received=(await fixtureApi(school,inboxPath+"?locale=de",{token:recipient})).payload.data;
  expect(received.id).toBe(receipt.publicationId);
  expect(received.title).toBe(title);
  expect(received.body).toBe(body);
  expect(Object.keys(received).sort()).toEqual(received.threadId
    ?["body","id","messageId","publishedAt","threadId","title"]
    :["body","id","publishedAt","title"]);
  const worker=process.env.SCHOOL_WORKER_SECRET;
  expect(worker).toBeTruthy();
  let projected=received;
  for(let retry=0;retry<24&&!projected.threadId;retry++){
    await fixtureApi(school,"/internal/dispatch",{method:"POST",token:worker!});
    projected=(await fixtureApi(school,inboxPath+"?locale=de",{token:recipient})).payload.data;
  }
  expect(projected.threadId).toBeTruthy();
  expect(Object.keys(projected).sort()).toEqual(["body","id","messageId","publishedAt","threadId","title"]);
  await context.addCookies([cookie(recipient)]);
  await page.goto("/de/school/messages?section=broadcasts&announcement="+receipt.publicationId);
  await expect(page).toHaveURL(url=>url.searchParams.get("thread")===projected.threadId,{timeout:20000});
  const message=page.locator(`#message-${projected.messageId}`);
  await expect(message.getByText("Broadcast",{exact:true})).toBeVisible();
  await expect(message.getByText(title,{exact:true})).toBeVisible();
  await expect(page.getByText(body,{exact:true})).toBeVisible();
  await expect(page.locator(".comms-composer")).toBeVisible();
  await page.screenshot({path:info.outputPath("broadcast-received.png"),fullPage:true});
 }finally{await school.close();}
});
}

for(const locale of ["de","ar"] as const){
 test("shared delivery check geometry remains identical after read "+locale,async({page,context},info)=>{
  test.setTimeout(120000);
  const school=schoolFixtures();
  try{
   await school.seed();
   const admin=await school.bearer("admin","admin"),peer=await school.bearer("admin-two","admin");
   const recipient=await school.bearer("guardian-ar","guardian");
   await setUpCalendar(school,admin);
   const thread=(await fixtureApi(school,"/threads",{token:recipient,persona:"guardian",method:"POST",key:randomUUID(),
     body:{target:{kind:"office",id:"student_affairs"}}})).payload.data.threadId;
   const path="/threads/"+thread;
   const message=(await fixtureApi(school,path+"/messages",{token:admin,persona:"admin",method:"POST",key:randomUUID(),status:201,
     body:{clientMessageId:randomUUID(),body:"QA delivery geometry "+randomUUID()}})).payload.data;
   const senderState=async()=>(await fixtureApi(school,path+"/messages",{token:admin,persona:"admin"})).payload.data.find((item:{id:string})=>item.id===message.id);
   const prefix=performanceProduction?"__Host-madrasty-":"madrasty-";
   await context.addCookies([{name:prefix+"session",value:admin,url:localOrigin,httpOnly:true,secure:performanceProduction,sameSite:"Lax"}]);
   await page.setViewportSize({width:locale==="de"?320:430,height:844});
   await page.emulateMedia({colorScheme:locale==="de"?"light":"dark"});
   const url="/"+locale+"/school/messages?thread="+thread;
   const bubble=page.locator("#message-"+message.id);
   const icon=bubble.locator(".comms-message-time svg");
   const sent=locale==="de"?"Gesendet":"أُرسلت",delivered=locale==="de"?"Zugestellt":"تم التوصيل";
   const capture=async(name:string,status:string,count:number)=>{
    await expect(bubble).toBeVisible({timeout:20000});
    await expect(icon).toHaveAttribute("aria-label",status);
    await expect(icon.locator("path")).toHaveCount(count);
    const geometry=await icon.evaluate(el=>{
     const iconRect=el.getBoundingClientRect(),parent=el.closest(".comms-message")!.getBoundingClientRect(),style=getComputedStyle(el);
     return {x:Math.round((iconRect.x-parent.x)*100)/100,y:Math.round((iconRect.y-parent.y)*100)/100,
       width:iconRect.width,height:iconRect.height,color:style.color,stroke:style.stroke,
       paths:Array.from(el.querySelectorAll("path"),p=>p.getAttribute("d"))};
    });
    await bubble.screenshot({path:info.outputPath(locale+"-"+name+".png"),animations:"disabled"});
    return geometry;
   };
   expect((await senderState()).counterpartDelivered).toBe(false);
   await page.goto(url);
   await capture("sent",sent,1);
   await fixtureApi(school,path+"/delivery-acks",{token:peer,persona:"admin",method:"POST",body:{messageIds:[message.id]}});
   expect((await senderState()).counterpartDelivered).toBe(false);
   await fixtureApi(school,path+"/delivery-acks",{token:recipient,persona:"guardian",method:"POST",body:{messageIds:[message.id]}});
   const received=await senderState();
   expect(received.counterpartDelivered).toBe(true);
   expect(received.counterpartRead).toBe(false);
   await page.reload();
   const deliveryGeometry=await capture("delivered",delivered,2);
   await fixtureApi(school,path+"/state",{token:recipient,persona:"guardian",method:"PATCH",body:{readThroughSeq:message.sequence}});
   const read=await senderState();
   expect(read.counterpartRead).toBe(true);
   expect(read.counterpartDelivered).toBe(true);
   await page.reload();
   expect(await capture("read",delivered,2)).toEqual(deliveryGeometry);
  }finally{await school.close();}
 });
}

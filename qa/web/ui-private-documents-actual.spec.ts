import {randomUUID,createHash} from "node:crypto";
import {mkdir,readFile,writeFile} from "node:fs/promises";
import {expect,test} from "@playwright/test";
import {schoolFixtures} from "../fixtures/school";
import {setUpCalendar} from "../fixtures/calendar";
import {schoolClock} from "../fixtures/clock";
import {fixtureApi} from "../support/api";
import {homeworkEntry} from "../../packages/contracts/src/academics/homework";
import {familyExcuseDay} from "../../packages/contracts/src/attendance/excuses";
import {schoolPublishingEntry} from "../../packages/contracts/src/comms/schoolPublishing";
import {browserOptionsFor} from "../support/editor-platform";
import {localOrigin} from "../support/target";
const profile=process.env.QA_DOCUMENT_UI_BROWSER==="webkit"?"ios":"android";
const storageOrigin="https://127.0.0.1:55425";
function syntheticPdf(){
  let body="%PDF-1.4\n";
  const values=["<< /Type /Catalog /Pages 2 0 R >>","<< /Type /Pages /Count 1 /Kids [3 0 R] >>","<< /Type /Page /Parent 2 0 R /MediaBox [0 0 100 100] /Contents 4 0 R >>","<< /Length 0 >>\nstream\n\nendstream"];
  const offsets=[0];for(let i=0;i<values.length;i++){offsets.push(Buffer.byteLength(body));body+=(i+1)+" 0 obj\n"+values[i]+"\nendobj\n";}
  const xref=Buffer.byteLength(body);
  body+="xref\n0 "+offsets.length+"\n0000000000 65535 f \n"+offsets.slice(1).map(offset=>String(offset).padStart(10,"0")+" 00000 n \n").join("")+"trailer\n<< /Size "+offsets.length+" /Root 1 0 R >>\nstartxref\n"+xref+"\n%%EOF\n";
  return Buffer.from(body);
}


test("signed private document controls preserve failed upload draft, attach once, download exact content, and hide unauthorized recipients",async({browser,browserName},info)=>{
  test.skip(!process.env.QA_DOCUMENT_UI_BROWSER,"Requires isolated trusted HTTPS Storage fixture; run the explicit signed-document UI lane.");
  test.setTimeout(240_000);
  expect(process.env.GITHUB_ACTIONS).toBe("true");expect(process.env.RUNNER_ENVIRONMENT).toBe("github-hosted");
  expect(localOrigin).toBe("http://127.0.0.1:4300");expect(process.env.NODE_EXTRA_CA_CERTS).toBeTruthy();expect(process.env.NODE_TLS_REJECT_UNAUTHORIZED).not.toBe("0");
  expect(browserName).toBe(profile==="ios"?"webkit":"chromium");
  const school=schoolFixtures(),contexts:Awaited<ReturnType<typeof browser.newContext>>[]=[],captures:{file:string;sha256:string}[]=[];
  const pdf=syntheticPdf(),file={name:"qa-synthetic.pdf",mimeType:"application/pdf",buffer:pdf};
  async function actorContext(token:string){
    const ctx=await browser.newContext({...browserOptionsFor(profile),locale:"de-DE",baseURL:localOrigin,serviceWorkers:"block",acceptDownloads:true});ctx.setDefaultTimeout(30_000);ctx.setDefaultNavigationTimeout(45_000);contexts.push(ctx);
    await ctx.addCookies([{name:"madrasty-session",value:token,url:localOrigin,httpOnly:true,sameSite:"Lax"},{name:"madrasty-csrf",value:randomUUID().replaceAll("-","")+randomUUID().replaceAll("-",""),url:localOrigin,sameSite:"Lax"},{name:"madrasty-ui-locale",value:"de",url:localOrigin,sameSite:"Lax"}]);return ctx;
  }
  async function screenshot(page:Awaited<ReturnType<Awaited<ReturnType<typeof browser.newContext>>["newPage"]>>,name:string){
    const path=info.outputPath(name+".png");const bytes=await page.screenshot({path,animations:"disabled"});captures.push({file:name+".png",sha256:createHash("sha256").update(bytes).digest("hex")});
  }
  try{
    await school.seed();const admin={token:await school.bearer("admin","admin"),persona:"admin" as const};
    const teacher={token:await school.bearer("teacher","teacher"),persona:"teacher" as const},guardian={token:await school.bearer("guardian-ar","guardian"),persona:"guardian" as const},outsider={token:await school.bearer("guardian-other","guardian"),persona:"guardian" as const};
    const {offering,apple,ids}=await setUpCalendar(school,admin.token),day=schoolClock.day;
    const teachers=await actorContext(teacher.token),teacherPage=await teachers.newPage();
    const title="QA Doc Homework "+randomUUID().slice(0,8),instructions="Synthetische Aufgabenstellung mit Anhang";
    let interrupted=0,uploaded=0,creates=0;
    await teachers.route(url=>url.origin===storageOrigin&&url.pathname.startsWith("/storage/v1/object/upload/sign/madrasty-homework-document-staging/"),async route=>{
      if(route.request().method()!=="PUT")return route.continue();
      if(interrupted===0){interrupted++;return route.abort("failed");}
      uploaded++;return route.continue();
    });
    teachers.on("request",r=>{if(r.method()==="POST"&&new URL(r.url()).pathname==="/api/v1/academics/homework")creates++;});
    await teacherPage.goto("/de/school/more/homework");
    await expect(teacherPage.locator(".school-shell")).toHaveAttribute("data-persona","teacher");
    const select=teacherPage.getByRole("combobox",{name:"Fach, Klasse und Schuljahr",exact:true});await select.selectOption(offering.offeringId);
    await teacherPage.getByRole("button",{name:"Hausaufgabe anlegen",exact:true}).click();
    const form=teacherPage.locator("main form").filter({has:teacherPage.getByRole("textbox",{name:"Titel der Hausaufgabe",exact:true})});
    await form.getByLabel("Titel der Hausaufgabe",{exact:true}).fill(title);await form.getByLabel("Aufgabenstellung",{exact:true}).fill(instructions);
    if(!await form.getByLabel("Aufgegeben am",{exact:true}).isVisible())await form.locator("[data-homework-issue-disclosure] summary").click();
    await form.getByLabel("Aufgegeben am",{exact:true}).fill(day);await form.getByLabel("Fällig am",{exact:true}).fill(schoolClock.homeworkDue);
    await form.getByLabel("Anhang (optional)",{exact:true}).setInputFiles(file);
    const save=form.getByRole("button",{name:"Hausaufgabe speichern",exact:true});await save.click();
    await expect.poll(()=>interrupted).toBe(1);await expect(form.getByRole("alert")).toBeVisible({timeout:60_000});await expect(save).toBeEnabled();
    await expect(form.getByLabel("Aufgabenstellung",{exact:true})).toHaveValue(instructions);expect(creates).toBe(0);await screenshot(teacherPage,"homework-interrupted");
    const response=teacherPage.waitForResponse(r=>new URL(r.url()).pathname==="/api/v1/academics/homework"&&r.request().method()==="POST");await save.click();
    const created=await response;expect(created.status()).toBe(201);const hw=homeworkEntry.parse((await created.json()).data);expect(hw.document).toMatchObject({mime:"application/pdf",bytes:pdf.length});expect(creates).toBe(1);expect(uploaded).toBe(1);
    const current=(await fixtureApi(school,`/academics/homework?offeringId=${offering.offeringId}&limit=25`,teacher)).payload.data.filter((x:{title:string})=>x.title===title);expect(current).toHaveLength(1);
    await expect(teacherPage.getByText(instructions,{exact:true})).toBeVisible();await screenshot(teacherPage,"homework-confirmed");await teacherPage.close();
    const gctx=await actorContext(guardian.token),gpage=await gctx.newPage();
    await gpage.goto(`/de/school/more/homework?child=${ids.ahmed}&work=${hw.id}`);
    const dl= gpage.waitForEvent("download");await gpage.getByRole("button",{name:"Anhang herunterladen",exact:true}).click();
    expect(await readFile(await (await dl).path())).toEqual(pdf);
    await screenshot(gpage,"homework-family-document");
    const denied=(await fixtureApi(school,`/documents/homework/${hw.document!.id}/chunk?entity=${hw.id}&child=${ids.other}&offset=0`,{...outsider,status:404}));expect(denied.response.status).toBe(404);
    // Guardian fills the actual excuse editor; exact signed attendance review
    // (including withdrawal and staff visibility) is separately covered by API acceptance.
    // A fresh tab avoids a Next development Fast Refresh full reload from
    // the previously completed homework document route interrupting the next navigation.
    await gpage.close();const epage=await gctx.newPage();
    await epage.goto(`/de/school/children/${ids.ahmed}/excuse?date=${day}`);
    await epage.getByLabel("Grund der Abwesenheit",{exact:true}).fill("QA private excuse attachment");
    await epage.locator(".guardian-excuse-editor details summary").click();
    await epage.getByLabel("Anhang (optional)",{exact:true}).setInputFiles(file);
    const submit=epage.waitForResponse(r=>r.request().method()==="POST"&&new URL(r.url()).pathname===`/api/v1/children/${ids.ahmed}/attendance/excuses`);
    await epage.getByRole("button",{name:"Entschuldigung an die Schule senden",exact:true}).click();expect((await submit).status()).toBe(201);
    await expect(epage.getByRole("button",{name:"Anhang herunterladen",exact:true})).toBeVisible({timeout:30_000});
    const exc=familyExcuseDay.parse((await fixtureApi(school,`/children/${ids.ahmed}/attendance/excuses?date=${day}`,guardian)).payload.data);expect(exc.receipts).toHaveLength(1);expect(exc.receipts[0].document).toMatchObject({mime:"application/pdf",bytes:pdf.length});
    const excDl=epage.waitForEvent("download");await epage.getByRole("button",{name:"Anhang herunterladen",exact:true}).click();expect(await readFile(await (await excDl).path())).toEqual(pdf);await screenshot(epage,"excuse-family-document");await epage.close();
    // Publication actual draft attachment, then explicit publish with the
    // confirmed new revision, not the pre-attachment revision.
    // Open the actual canonical editor used by the existing "Neue Neuigkeit"
    // menu action. Menu navigation is covered by its own authenticated test;
    // avoid dev Fast Refresh on the legacy alias during document acceptance.
    const adminCtx=await actorContext(admin.token),apage=await adminCtx.newPage();
    await apage.goto("/de/school/more/news?create=1&from=updates",{waitUntil:"domcontentloaded"});
    await expect(apage.locator(".school-shell")).toHaveAttribute("data-persona","admin");
    const audience=apage.getByRole("combobox",{name:"Zielgruppe",exact:true});
    await expect(audience).toBeVisible({timeout:30_000});await audience.selectOption(apple.id);
    await apage.getByLabel("Titel",{exact:true}).fill("QA private News "+randomUUID().slice(0,8));await apage.getByLabel("Text",{exact:true}).fill("Synthetische Nachricht");
    await apage.getByRole("button",{name:"Vorschau",exact:true}).click();const draftResponse=apage.waitForResponse(r=>r.request().method()==="POST"&&new URL(r.url()).pathname==="/api/v1/news");
    await apage.getByRole("button",{name:"Anhang hinzufügen (optional)",exact:true}).click();const news=schoolPublishingEntry.parse((await (await draftResponse).json()).data);
    // The first actual grant commits but its response is lost, while the
    // real component receives pagehide. Its exact recovery must free the
    // one-active slot before a distinct, same-sized PDF can be selected.
    const publicationGrantPath="/api/v1/news/"+news.id+"/attachment";
    const grantKeys:string[]=[];let oldGrantId="";
    await adminCtx.route(url=>url.pathname===publicationGrantPath,async route=>{
      if(route.request().method()!=="POST")return route.continue();
      grantKeys.push(route.request().headers()["idempotency-key"]);
      if(grantKeys.length!==1)return route.continue();
      const committed=await route.fetch();expect(committed.status()).toBe(201);
      oldGrantId=(await committed.json()).data.uploadId;
      await apage.evaluate(()=>window.dispatchEvent(new PageTransitionEvent("pagehide",{persisted:true})));
      await route.abort("failed");
    });
    const pane=apage.locator("[data-publication-document]");
    await pane.locator("input[type=file]").setInputFiles(file);
    await expect.poll(()=>grantKeys.length).toBe(1);
    // Verify completion after pagehide and before pageshow; prior code
    // cleared controller but left the busy latch permanently set.
    await expect(pane).toHaveAttribute("aria-busy","false",{timeout:60_000});
    await apage.evaluate(()=>window.dispatchEvent(new PageTransitionEvent("pageshow",{persisted:true})));
    await expect(pane.getByRole("button",{name:"Upload abbrechen",exact:true})).toBeEnabled();
    await pane.getByRole("button",{name:"Upload abbrechen",exact:true}).click();
    await expect(pane.locator("input[type=file]")).toBeEnabled({timeout:60_000});
    expect(grantKeys).toEqual([grantKeys[0],grantKeys[0]]);
    const replacement=Buffer.from(pdf.toString().replace("/MediaBox [0 0 100 100]","/MediaBox [0 0 101 100]"));
    expect(replacement.length).toBe(pdf.length);expect(replacement).not.toEqual(pdf);
    await pane.locator("input[type=file]").setInputFiles({...file,buffer:replacement});
    await expect(pane.getByRole("button",{name:"Anhang herunterladen",exact:true})).toBeVisible({timeout:60_000});
    expect(grantKeys).toHaveLength(3);expect(grantKeys[2]).not.toBe(grantKeys[0]);
    const replacementRead=schoolPublishingEntry.parse((await fixtureApi(school,"/news/"+news.id,admin)).payload.data);
    expect(replacementRead.document?.id).not.toBe(oldGrantId);
    const exactChunk=await fixtureApi(school,"/news/"+news.id+"/attachment/"+replacementRead.document!.id+"/chunk?offset=0",admin);
    expect(Buffer.from(exactChunk.payload.data.data,"base64")).toEqual(replacement);
    await screenshot(apage,"publication-attachment-preview");const ready=schoolPublishingEntry.parse((await fixtureApi(school,"/news/"+news.id,admin)).payload.data);expect(ready.revision).toBe(news.revision+1);
    const published=apage.waitForResponse(r=>r.request().method()==="POST"&&new URL(r.url()).pathname==="/api/v1/news/publish");
    await apage.getByRole("button",{name:"Veröffentlichen",exact:true}).click();expect((await published).status()).toBe(200);
    const readBack=schoolPublishingEntry.parse((await fixtureApi(school,"/news/"+news.id,guardian)).payload.data);expect(readBack.document?.id).toBe(ready.document?.id);expect(readBack.state).toBe("published");
    await fixtureApi(school,"/news/"+news.id,{...outsider,status:404});
    const plain=schoolPublishingEntry.parse((await fixtureApi(school,"/news",{...admin,method:"POST",key:randomUUID(),status:201,body:{audience:{kind:"class",classId:apple.id},sourceLocale:"de",copy:{de:{title:"QA Nachricht ohne Anhang",body:"Vollständig sichtbarer synthetischer Text ohne Anhang."}}}})).payload.data);
    await fixtureApi(school,"/news/"+plain.id,{...admin,method:"PATCH",key:randomUUID(),body:{action:"publish",revision:plain.revision}});
    const feed=schoolPublishingEntry.array().parse((await fixtureApi(school,"/news?limit=60&view=feed",guardian)).payload.data);
    expect(feed.find(x=>x.id===news.id)?.document).toEqual(readBack.document);
    expect(feed.find(x=>x.id===plain.id)?.document).toBeNull();
    expect(feed.findIndex(x=>x.id===plain.id)).toBeLessThan(feed.findIndex(x=>x.id===news.id));
    const outsiderFeed=schoolPublishingEntry.array().parse((await fixtureApi(school,"/news?limit=60&view=feed",outsider)).payload.data);
    expect(outsiderFeed.some(x=>x.id===news.id||x.id===plain.id)).toBe(false);
    const parentNews=await gctx.newPage();
    await parentNews.goto("/de/school/more/news");
    const attachedCard=parentNews.locator(`[data-parent-news-card="${news.id}"]`),plainCard=parentNews.locator(`[data-parent-news-card="${plain.id}"]`);
    await expect(attachedCard.getByText("Synthetische Nachricht",{exact:true})).toBeVisible();
    await expect(plainCard.getByText("Vollständig sichtbarer synthetischer Text ohne Anhang.",{exact:true})).toBeVisible();
    await expect(plainCard.getByRole("link")).toHaveCount(0);
    await expect(plainCard.getByRole("button")).toHaveCount(0);
    const attachmentButton=attachedCard.getByRole("button",{name:"Anhang herunterladen",exact:true});
    await expect(attachmentButton).toBeVisible();
    await screenshot(parentNews,"guardian-news-full-feed");
    const newsDownload=parentNews.waitForEvent("download");
    await attachmentButton.click();
    expect(await readFile(await (await newsDownload).path())).toEqual(replacement);
    // Notification deep links must still open the exact published article,
    // with the same authorized attachment and a scoped Back.
    await parentNews.goto(`/de/school/more/news?item=${news.id}`);
    await expect(parentNews.locator("[data-parent-news-card]")).toContainText("Synthetische Nachricht");
    await expect(parentNews.getByRole("button",{name:"Anhang herunterladen",exact:true})).toBeVisible();
    await screenshot(parentNews,"guardian-news-attachment-detail");
    await mkdir(info.outputDir,{recursive:true});await writeFile(info.outputPath("private-documents-ui-evidence.json"),JSON.stringify({browserName,profile,candidate:process.env.EXACT_CANDIDATE,actualUi:true,interrupted,uploaded,creates,captures},null,2));
  }finally{try{for(const context of contexts)await context.close();}finally{await school.close();}}
});

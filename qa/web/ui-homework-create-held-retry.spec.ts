import {createHash,randomUUID} from "node:crypto";
import {mkdir,writeFile} from "node:fs/promises";
import {expect,test} from "@playwright/test";
import {homeworkCreate,homeworkEntry} from "../../packages/contracts/src/academics/homework";
import {schoolFixtures} from "../fixtures/school";
import {setUpCalendar} from "../fixtures/calendar";
import {schoolClock} from "../fixtures/clock";
import {fixtureApi} from "../support/api";
import {browserOptionsFor} from "../support/editor-platform";
import {localOrigin,performanceProduction} from "../support/target";

const adapter=process.env.QA_V3_HOMEWORK_CREATE_RETRY_ADAPTER??"android";
test.use({...browserOptionsFor(adapter),serviceWorkers:"block"});
const api="/api/v1/academics/homework";
function latch(){
  let release!:()=>void;
  return {held:new Promise<void>(resolve=>{release=resolve;}),release};
}

test("UI-T05-04 actual Teacher Homework Save retains unsaved form and confirms one authoritative create retry",async({page,context,browserName})=>{
  test.setTimeout(125_000);
  expect(browserName).toBe(adapter==="ios"?"webkit":"chromium");
  const school=schoolFixtures(),rejectFirst=latch(),deliverRetry=latch();
  try{
    await school.seed();
    const admin=await school.bearer("admin","admin"),teacher=await school.bearer("teacher","teacher");
    const guardian=await school.bearer("guardian-ar","guardian"),outsider=await school.bearer("guardian-other","guardian");
    const {offering,apple,ids}=await setUpCalendar(school,admin);
    const draft={offeringId:offering.offeringId,title:"QA Homework "+randomUUID().slice(0,8),
      instructions:"Synthetische Aufgabenstellung für die Wiederholung.",issuedOn:schoolClock.day,dueOn:schoolClock.homeworkDue,lessonId:null};
    const reader=async(token:string,persona:"teacher"|"guardian",query:Record<string,string>)=>
      homeworkEntry.array().parse((await fixtureApi(school,"/academics/homework?"+
        new URLSearchParams({limit:"25",...query}),{token,persona})).payload.data).filter(row=>row.title===draft.title);
    const staff=()=>reader(teacher,"teacher",{offeringId:draft.offeringId});
    const family=()=>reader(guardian,"guardian",{childId:ids.ahmed});
    const other=()=>reader(outsider,"guardian",{childId:ids.other});
    const pendingAuthority=async()=>{
      expect(await staff()).toEqual([]);
      expect(await family()).toEqual([]);
      expect(await other()).toEqual([]);
    };
    await pendingAuthority();
    const prefix=performanceProduction?"__Host-":"";
    await context.addCookies([
      {name:prefix+"madrasty-session",value:teacher,url:localOrigin,httpOnly:true,secure:performanceProduction,sameSite:"Lax"},
      {name:prefix+"madrasty-csrf",value:randomUUID().replaceAll("-","")+randomUUID().replaceAll("-",""),
        url:localOrigin,secure:performanceProduction,sameSite:"Lax"},
      {name:"madrasty-ui-locale",value:"de",url:localOrigin,secure:performanceProduction,sameSite:"Lax"},
    ]);
    const attempted:{body:string|null;key:string|undefined}[]=[],unexpected:string[]=[];
    let providerStatus:number|undefined,providerId:string|undefined;
    await context.route(url=>url.origin===localOrigin&&url.pathname.startsWith("/api/v1/academics/"),async route=>{
      const req=route.request(),method=req.method();
      if(["GET","HEAD","OPTIONS"].includes(method))return route.continue();
      if(method!=="POST"||new URL(req.url()).pathname!==api){
        unexpected.push(method+" "+new URL(req.url()).pathname);
        return route.abort("failed");
      }
      attempted.push({body:req.postData(),key:req.headers()["idempotency-key"]});
      if(attempted.length===1){await rejectFirst.held;return route.abort("failed");}
      if(attempted.length!==2)return route.abort("failed");
      // Forward the unmodified retry to the actual isolated provider, then
      // hold its actual response separately from server commit.
      const reply=await route.fetch({maxRedirects:0});
      if(reply.status()===201)providerId=homeworkEntry.parse((await reply.json()).data).id;
      providerStatus=reply.status();
      await deliverRetry.held;
      return route.fulfill({response:reply});
    });
    const path="/de/school/more/homework";
    await page.goto(path,{waitUntil:"domcontentloaded"});
    await expect(page.locator(".school-shell")).toHaveAttribute("data-platform",adapter);
    await expect(page.locator(".school-shell")).toHaveAttribute("data-persona","teacher");
    await expect(page.getByRole("heading",{level:1,name:"Hausaufgaben",exact:true})).toBeVisible();
    const offeringSelect=page.getByRole("combobox",{name:"Fach, Klasse und Schuljahr",exact:true});
    await expect(offeringSelect.locator(`option[value="${draft.offeringId}"]`)).toHaveCount(1);
    await offeringSelect.selectOption(draft.offeringId);
    await expect(offeringSelect).toHaveValue(draft.offeringId);
    const activate=(locator:ReturnType<typeof page.getByRole>)=>adapter==="web"?locator.click():locator.tap();
    await activate(page.getByRole("button",{name:"Hausaufgabe anlegen",exact:true}));
    const form=page.locator("main form").filter({has:page.getByRole("textbox",{name:"Titel der Hausaufgabe",exact:true})});
    const title=form.getByRole("textbox",{name:"Titel der Hausaufgabe",exact:true});
    const instructions=form.getByRole("textbox",{name:"Aufgabenstellung",exact:true});
    const from=form.getByLabel("Aufgegeben am",{exact:true}),due=form.getByLabel("Fällig am",{exact:true});
    const lesson=form.getByRole("combobox",{name:"Zugeordnete Unterrichtsstunde",exact:true});
    const save=form.getByRole("button",{name:"Hausaufgabe speichern",exact:true});
    const success=page.getByRole("status").filter({hasText:"Hausaufgabe gespeichert."});
    await title.fill(draft.title);
    await instructions.fill(draft.instructions);
    if(!await from.isVisible())await form.locator("[data-homework-issue-disclosure] summary").click();
    await from.fill(draft.issuedOn);
    await due.fill(draft.dueOn);
    const assertDraft=async()=>{
      await expect(title).toHaveValue(draft.title);
      await expect(instructions).toHaveValue(draft.instructions);
      await expect(from).toHaveValue(draft.issuedOn);
      await expect(due).toHaveValue(draft.dueOn);
      await expect(lesson).toHaveValue("");
      await expect(offeringSelect).toHaveValue(draft.offeringId);
      await expect(success).toHaveCount(0);
    };
    const repeatWhileDisabled=async()=>{
      const disabled=form.locator('button[type="submit"]');
      await expect(disabled).toBeDisabled();
      await expect(disabled).toHaveAttribute("aria-busy","true");
      await disabled.scrollIntoViewIfNeeded();
      const bounds=(await disabled.boundingBox())!;
      expect(bounds).toBeTruthy();
      const x=bounds.x+bounds.width/2,y=bounds.y+bounds.height/2;
      expect(await disabled.evaluate((el,p)=>el.contains(document.elementFromPoint(p.x,p.y)),{x,y})).toBe(true);
      if(adapter==="web")await page.mouse.click(x,y);
      else await page.touchscreen.tap(x,y);
    };
    const captures:{path:string;sha256:string}[]=[];
    await mkdir("qa-artifacts/ui-after",{recursive:true});
    const capture=async(tag:string,locator:ReturnType<typeof page.locator>)=>{
      const image=await locator.screenshot({animations:"disabled",timeout:8_000});
      const path=`qa-artifacts/ui-after/homework-create-held-retry-${adapter}-${tag}.png`;
      await writeFile(path,image);
      captures.push({path,sha256:createHash("sha256").update(image).digest("hex")});
    };

    await activate(save);
    await expect.poll(()=>attempted.length).toBe(1);
    expect(attempted[0].key).toMatch(/^[a-f0-9-]{36}$/);
    expect(homeworkCreate.parse(JSON.parse(attempted[0].body??"null"))).toEqual(draft);
    await assertDraft();
    await repeatWhileDisabled();
    await pendingAuthority();
    await capture("held",form);
    expect(attempted).toHaveLength(1);

    rejectFirst.release();
    await expect(form.getByRole("alert")).toBeVisible();
    await expect(save).toBeEnabled();
    await assertDraft();
    await pendingAuthority();
    await capture("rejected",form);

    const receipt=page.waitForResponse(r=>new URL(r.url()).pathname===api&&r.request().method()==="POST");
    await activate(save);
    await expect.poll(()=>providerStatus).toBe(201);
    expect(providerId).toBeTruthy();
    expect(attempted).toEqual([attempted[0],attempted[0]]);
    await assertDraft();
    await repeatWhileDisabled();
    const matched=(await staff());
    expect(matched).toHaveLength(1);
    expect(matched[0]).toMatchObject({...draft,id:providerId,classId:apple.id,revision:1});
    const visible=(await family());
    expect(visible).toHaveLength(1);
    expect(visible[0]).toMatchObject({id:providerId,title:draft.title,instructions:draft.instructions});
    expect(await other()).toEqual([]);
    expect(attempted).toHaveLength(2);

    deliverRetry.release();
    expect((await receipt).status()).toBe(201);
    await expect(success).toBeVisible();
    await expect(form).toHaveCount(0);
    const confirmed=page.getByRole("heading",{name:draft.title,exact:true});
    await expect(confirmed).toBeVisible();
    await expect(page.getByText(draft.instructions,{exact:true})).toBeVisible();
    expect(await staff()).toEqual(matched);
    expect(await family()).toEqual(visible);
    expect(await other()).toEqual([]);
    expect(unexpected).toEqual([]);
    await capture("confirmed",page.locator(".teacher-academic-work"));
    await mkdir("qa-artifacts/ui-manifests",{recursive:true});
    await writeFile(`qa-artifacts/ui-manifests/homework-create-held-retry-${adapter}.json`,JSON.stringify({
      caseId:"UI-T05-04",owner:"WF-008",fixture:"signed-isolated-class-homework-create",adapter,attempts:2,
      sameAttemptIdentity:true,firstRejectedBeforeProvider:true,savedDraftRetained:true,providerStatus:201,
      confirmedOnlyAfterDelivery:true,exactAuthorizedParentRows:1,unrelatedClassRows:0,otherWrites:0,screenshots:captures,
    }));
  }finally{rejectFirst.release();deliverRetry.release();await school.close();}
});

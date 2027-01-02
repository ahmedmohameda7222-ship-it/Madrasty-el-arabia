import {createHash,randomUUID} from "node:crypto";
import {mkdir,writeFile} from "node:fs/promises";
import {expect,test} from "@playwright/test";
import {setUpCalendar} from "../fixtures/calendar";
import {schoolFixtures} from "../fixtures/school";
import {schoolClock} from "../fixtures/clock";
import {calendarWorkspaceSchema,schoolEventEntry} from "../../packages/contracts/src/comms/schoolPublishing";
import {fixtureApi} from "../support/api";
import {browserOptionsFor} from "../support/editor-platform";
import {localOrigin,performanceProduction} from "../support/target";

const adapter=process.env.QA_V3_CALENDAR_EVENT_PUBLISH_ADAPTER??"android";
test.use({...browserOptionsFor(adapter),serviceWorkers:"block",isMobile:adapter!=="web"});

function barrier(){
  let release!:()=>void;
  const wait=new Promise<void>(resolve=>{release=resolve;});
  return {wait,release};
}

test("UI-T05-04 actual Class Calendar event preserves signed date and audience on rejection and confirms one authoritative retry",async({page,context,browserName})=>{
  test.setTimeout(110_000);
  expect(browserName).toBe(adapter==="ios"?"webkit":"chromium");
  const school=schoolFixtures(),rejectFirst=barrier(),deliverRetry=barrier();
  try{
    await school.seed();
    const admin=await school.bearer("admin","admin"),guardian=await school.bearer("guardian-de","guardian");
    const outsider=await school.bearer("guardian-other","guardian");
    const {apple,berry}=await setUpCalendar(school,admin);
    const day=schoolClock.holiday;
    const exclusive=new Date(Date.parse(day+"T12:00:00Z")+86_400_000).toISOString().slice(0,10);
    const selectedParams=new URLSearchParams({month:day.slice(0,7),day,classId:apple.id});
    await context.addCookies([
      {name:performanceProduction?"__Host-madrasty-session":"madrasty-session",value:admin,url:localOrigin,
        httpOnly:true,secure:performanceProduction,sameSite:"Lax"},
      {name:"madrasty-csrf",value:randomUUID().replaceAll("-","")+randomUUID().replaceAll("-",""),url:localOrigin,
        secure:performanceProduction,sameSite:"Lax"},
    ]);
    const shell=page.locator(".school-shell");
    const activate=async(control:ReturnType<typeof page.getByRole>)=>{
      if(adapter==="web")await control.click();else await control.tap();
    };
    await page.goto("/de/school/calendar?"+selectedParams);
    await expect(shell).toHaveAttribute("data-platform",adapter);
    await expect(shell).toHaveAttribute("data-persona","admin");
    await activate(page.getByRole("button",{name:"Veranstaltung",exact:true}));
    const title="QA Kalendertermin "+randomUUID().slice(0,8),body="Synthetischer Termin für den Veröffentlichungstest.";
    const dayLabel=(value:string)=>new Intl.DateTimeFormat("de-DE",{dateStyle:"medium",timeZone:"UTC",calendar:"gregory"})
      .format(new Date(value+"T12:00:00Z"));
    const audience=page.getByRole("combobox",{name:"Zielgruppe",exact:true});
    await expect(audience.locator(`option[value="${apple.id}"]`)).toHaveText("QA_A · Klasse A");
    await audience.selectOption(apple.id);
    await expect(audience).toHaveValue(apple.id);
    await expect(page.getByRole("checkbox",{name:"Ganztägig",exact:true})).toBeChecked();
    await expect(page.getByRole("checkbox",{name:"Vor dem Termin erinnern",exact:true})).not.toBeChecked();
    await page.getByLabel("Beginn",{exact:true}).fill(day);
    await page.getByRole("checkbox",{name:"Ende hinzufügen",exact:true}).check();
    await page.getByLabel("Letzter Tag",{exact:true}).fill(day);
    const timing={start:{date:day,time:null},end:{date:exclusive,time:null},allDay:true};
    await page.getByLabel("Titel",{exact:true}).fill(title);
    await page.getByLabel("Text",{exact:true}).fill(body);
    await activate(page.getByRole("button",{name:"Vorschau",exact:true}));
    const createdResponse=page.waitForResponse(response=>new URL(response.url()).pathname==="/api/v1/events"&&response.request().method()==="POST");
    await activate(page.getByRole("button",{name:"Anhang hinzufügen (optional)",exact:true}));
    const created=await createdResponse;
    expect(created.status()).toBe(201);
    const draft=schoolEventEntry.parse((await created.json()).data);
    expect(draft).toMatchObject({kind:"event",state:"draft",audience:{kind:"class",classId:apple.id},
      sourceLocale:"de",copy:{de:{title,body}},timezone:schoolClock.timeZone,timing});
    const path="/api/v1/events/publish";
    const authoritative=async()=>schoolEventEntry.parse((
      await fixtureApi(school,"/events/"+draft.id,{token:admin,persona:"admin"})
    ).payload.data);
    const calendar=async(token:string,classId:string,date:string)=>calendarWorkspaceSchema.parse((
      await fixtureApi(school,"/comms/calendar?"+new URLSearchParams({projection:"workspace",month:date.slice(0,7),
        day:date,classId,view:"feed"}),{token,persona:"guardian"})
    ).payload.data);
    const expectScope=async(published:number)=>{
      const visible=await calendar(guardian,apple.id,day);
      expect(visible.options.classes.map(x=>x.id)).toContain(apple.id);
      expect(visible.items.filter(x=>x.id===draft.id)).toHaveLength(published);
      const unauthorized=await calendar(outsider,berry.id,day);
      expect(unauthorized.options.classes.map(x=>x.id)).toContain(berry.id);
      expect(unauthorized.options.classes.map(x=>x.id)).not.toContain(apple.id);
      expect(unauthorized.items.filter(x=>x.id===draft.id)).toHaveLength(0);
      const following=await calendar(guardian,apple.id,exclusive);
      expect(following.items.filter(x=>x.id===draft.id)).toHaveLength(0);
    };
    const initial=await authoritative();
    expect(initial).toEqual(draft);
    await expectScope(0);

    const attempts:{body:string|null;key:string|undefined}[]=[];
    let providerStatus:number|undefined;
    await context.route(url=>url.origin===localOrigin&&url.pathname===path,async route=>{
      const request=route.request();
      if(request.method()!=="POST")return route.continue();
      attempts.push({body:request.postData(),key:request.headers()["idempotency-key"]});
      if(attempts.length===1){
        // Release this one real browser request as a transport failure before it reaches
        // the provider. No fake success, auth response or application state is injected.
        await rejectFirst.wait;
        return route.abort("failed");
      }
      if(attempts.length!==2)return route.abort("failed");
      // Retry reaches the real authenticated provider, but withhold its genuine response
      // from the UI so a separate case can distinguish committed server state from UI success.
      const result=await route.fetch({maxRedirects:0});
      providerStatus=result.status();
      await deliverRetry.wait;
      return route.fulfill({response:result});
    });

    const publish=page.getByRole("button",{name:"Veröffentlichen",exact:true});
    const success=page.getByRole("status").filter({hasText:"Veröffentlicht."});
    const preview=page.locator("section.notice.auth-form").filter({has:page.getByRole("heading",{name:title,exact:true})});
    const error=page.locator("#school-content p[role=alert]");
    const retain=async()=>{
      await expect(preview.getByRole("heading",{name:title,exact:true})).toBeVisible();
      await expect(preview.getByText(body,{exact:true})).toBeVisible();
      await expect(preview.getByText("Klasse A",{exact:true})).toBeVisible();
      await expect(preview.getByText(/Ganztägig/)).toContainText(dayLabel(day));
      await expect(success).toHaveCount(0);
    };
    const repeatWhileDisabled=async()=>{
      await expect(publish).toBeDisabled();
      await expect(publish).toHaveAttribute("aria-busy","true");
      const hit=await publish.boundingBox();
      expect(hit).toBeTruthy();
      const {x,y,width,height}=hit!;
      // Use the physical browser input at the rendered disabled control. Unlike a
      // locator click, this cannot wait for the control to become enabled again.
      expect(await publish.evaluate(button=>{
        const {x,y,width,height}=button.getBoundingClientRect();
        return button.contains(document.elementFromPoint(x+width/2,y+height/2));
      })).toBe(true);
      if(adapter==="web")await page.mouse.click(x+width/2,y+height/2);
      else await page.touchscreen.tap(x+width/2,y+height/2);
    };
    await mkdir("qa-artifacts/ui-after",{recursive:true});
    const stem=`calendar-event-publish-held-retry-${adapter}`;
    const captures:{path:string;sha256:string}[]=[];
    const capture=async(phase:string)=>{
      const path=`qa-artifacts/ui-after/${stem}-${phase}.png`;
      const image=await (phase==="published"?page.locator("[data-events-ready=true]"):preview).screenshot({path,animations:"disabled",timeout:8000});
      captures.push({path,sha256:createHash("sha256").update(image).digest("hex")});
    };
    await activate(publish);
    await expect.poll(()=>attempts.length).toBe(1);
    expect(attempts[0].key).toMatch(/^[A-Za-z0-9._~-]{1,128}$/);
    expect(JSON.parse(attempts[0].body??"null")).toEqual({target:{id:draft.id,revision:draft.revision},content:{audience:{kind:"class",classId:apple.id},sourceLocale:"de",copy:{de:{title,body}},timing:{...timing,reminderEnabled:false}}});
    await retain();
    await repeatWhileDisabled();
    expect(await authoritative()).toEqual(initial);
    await expectScope(0);
    await capture("held");
    expect(attempts).toHaveLength(1);

    rejectFirst.release();
    await expect(error).toBeVisible();
    await retain();
    await expect(publish).toBeEnabled();
    await expect(publish).not.toHaveAttribute("aria-busy","true");
    expect(await authoritative()).toEqual(initial);
    await expectScope(0);
    await capture("rejected");

    const realResponse=page.waitForResponse(response=>new URL(response.url()).pathname===path&&response.request().method()==="POST");
    await activate(publish);
    await expect.poll(()=>providerStatus).toBe(200);
    expect(attempts).toEqual([attempts[0],attempts[0]]);
    await retain();
    await repeatWhileDisabled();
    const committed=await authoritative();
    expect(committed).toMatchObject({id:draft.id,kind:"event",state:"published",revision:draft.revision+1,
      audience:{kind:"class",classId:apple.id},copy:{de:{title,body}},timezone:schoolClock.timeZone,timing});
    await expectScope(1);
    expect(attempts).toHaveLength(2);
    deliverRetry.release();
    expect((await realResponse).status()).toBe(200);
    await expect(success).toBeVisible();
    await expect(publish).toHaveCount(0);
    expect(await authoritative()).toEqual(committed);
    await expectScope(1);
    expect(attempts).toHaveLength(2);
    await capture("published");
    await mkdir("qa-artifacts/ui-manifests",{recursive:true});
    await writeFile(`qa-artifacts/ui-manifests/${stem}.json`,JSON.stringify({
      caseId:"UI-T05-04",fixture:"signed-isolated-publication-retry",adapter,role:"calendar-class",
      attempts:attempts.length,sameAttemptIdentity:attempts[0].key===attempts[1].key&&attempts[0].body===attempts[1].body,
      firstRejectedBeforeProvider:true,savedDraftRetained:true,providerStatus,authoritativeBeforeDelivery:true,
      confirmedOnlyAfterDelivery:true,scopedRecipientChecksPassed:true,screenshots:captures,
    }));
  }finally{
    rejectFirst.release();
    deliverRetry.release();
    await school.close();
  }
});

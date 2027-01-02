import {createHash,randomUUID} from "node:crypto";
import {mkdir,writeFile} from "node:fs/promises";
import {expect,test} from "@playwright/test";
import {setUpCalendar} from "../fixtures/calendar";
import {schoolFixtures} from "../fixtures/school";
import {fixtureApi} from "../support/api";
import {browserOptionsFor} from "../support/editor-platform";
import {localOrigin,performanceProduction} from "../support/target";

const adapter=process.env.QA_V3_NEWS_PUBLISH_ADAPTER??"android";
const scope=process.env.QA_V3_NEWS_PUBLISH_SCOPE??"admin-school";
const teacherClass=scope==="teacher-class";

test.use({...browserOptionsFor(adapter),serviceWorkers:"block"});

function barrier(){
  let release!:()=>void;
  const wait=new Promise<void>(resolve=>{release=resolve;});
  return {wait,release};
}

test(teacherClass?"UI-T05-04 signed Admin class News holds (Teacher read-only) and confirms only one identical retry for eligible families":
  "UI-T05-04 actual News Publish retains the signed draft on rejection and confirms one authoritative retry",async({page,context,browserName})=>{
  test.setTimeout(110_000);
  expect(browserName).toBe(adapter==="ios"?"webkit":"chromium");
  expect(["admin-school","teacher-class"]).toContain(scope);
  const school=schoolFixtures(),rejectFirst=barrier(),deliverRetry=barrier();
  try{
    await school.seed();
    const admin=await school.bearer("admin","admin"),guardian=await school.bearer("guardian-de","guardian");
    const {apple,berry,ids}=await setUpCalendar(school,admin);
    const persona="admin" as const;
    const writer={token:admin,persona} as const;
    const outsider=teacherClass?await school.bearer("guardian-other","guardian"):null;
    const intended=teacherClass?{kind:"class",classId:apple.id}:{kind:"school"};
    const previewOptions=(await fixtureApi(school,"/school/publishing-options",writer)).payload.data;
    const recipientCount=previewOptions.notificationPreview.counts.find((row:{classId:string|null})=>row.classId===(teacherClass?apple.id:null)).eligibleCount;
    expect(Number.isInteger(recipientCount)&&recipientCount>0).toBe(true);
    if(teacherClass){
      const teacher=await school.bearer("teacher","teacher");
      const options=(await fixtureApi(school,"/school/publishing-options",{token:teacher,persona:"teacher"})).payload.data;
      expect(options.schoolWide).toBe(false);expect(options.classes.every((entry:{canWrite:boolean})=>!entry.canWrite)).toBe(true);
      await fixtureApi(school,"/news",{token:teacher,persona:"teacher",method:"POST",key:randomUUID(),status:403,body:{audience:{kind:"class",classId:apple.id},sourceLocale:"de",copy:{de:{title:"Denied",body:"Denied"}}}});
      await fixtureApi(school,"/news?view=managed",{token:teacher,persona:"teacher",status:403});
    }

    if(outsider){
      const options=(await fixtureApi(school,"/school/publishing-options",writer)).payload.data;
      expect(options.schoolWide).toBe(true);
      expect(options.classes.find((entry:{id:string})=>entry.id===apple.id)?.canWrite).toBe(true);
      const children=async(token:string)=>(await fixtureApi(school,"/me/children?limit=100",{token,persona:"guardian"}))
        .payload.data.map((entry:{id:string})=>entry.id);
      const eligible=await children(guardian),other=await children(outsider);
      expect(eligible.some((id:string)=>[ids.ahmed,ids.omar].includes(id))).toBe(true);
      expect(other).toContain(ids.other);
      expect(other.some((id:string)=>[ids.ahmed,ids.omar].includes(id))).toBe(false);
    }
    await context.addCookies([
      {name:performanceProduction?"__Host-madrasty-session":"madrasty-session",value:writer.token,url:localOrigin,
        httpOnly:true,secure:performanceProduction,sameSite:"Lax"},
      {name:performanceProduction?"__Host-madrasty-csrf":"madrasty-csrf",value:randomUUID().replaceAll("-","")+randomUUID().replaceAll("-",""),url:localOrigin,
        secure:performanceProduction,sameSite:"Lax"},
    ]);
    const shell=page.locator(".school-shell");
    const activate=async(control:ReturnType<typeof page.getByRole>)=>{
      if(adapter==="web")await control.click();else await control.tap();
    };
    const [publishingRead]=await Promise.all([
      page.waitForResponse(r=>new URL(r.url()).pathname==="/api/v1/school/publishing-options"&&r.request().method()==="GET",{timeout:30000}),
      page.goto("/de/school/more/updates",{waitUntil:"domcontentloaded"}),
    ]);
    expect(publishingRead.ok(),"current publishing-options request must succeed").toBe(true);
    expect((await publishingRead.json()).data.schoolWide).toBe(true);
    await expect(page).toHaveURL(/\/de\/school\/more\/updates(?:\?|$)/,{timeout:30000});
    await expect(shell).toHaveAttribute("data-platform",adapter);
    await expect(shell).toHaveAttribute("data-persona",persona);
    const create=page.locator("#admin-news-create");
    await expect(create).toHaveAttribute("href","/de/school/more/news?create=1&from=updates",{timeout:30000});
    await activate(create);
    await expect(page).toHaveURL(/\/school\/more\/news\?create=1&from=updates$/,{timeout:30000});
    const title="QA News "+randomUUID().slice(0,8),body="Synthetische Nachricht für den Veröffentlichungstest.";
    // The label wraps a native select with visible option text. Its exact
    // accessible combobox name, unlike the text of the outer label node,
    // remains "Zielgruppe" with every real authorized audience present.
    const audience=page.getByRole("combobox",{name:"Zielgruppe",exact:true});
    await expect(audience).toBeVisible();
    if(teacherClass){
      await expect(audience.locator('option[value="school"]')).toHaveText("Ganze Schule");
      await expect(audience.locator(`option[value="${berry.id}"]`)).toHaveCount(1);
      await expect(audience.locator(`option[value="${apple.id}"]`)).toHaveText("QA_A · Klasse A");
    }else await expect(audience.locator('option[value="school"]')).toHaveText("Ganze Schule");
    const audienceKey=teacherClass?apple.id:"school";
    await audience.selectOption(audienceKey);
    await expect(audience).toHaveValue(audienceKey);
    await page.getByLabel("Titel",{exact:true}).fill(title);
    await page.getByLabel("Text",{exact:true}).fill(body);
    await activate(page.getByRole("button",{name:"Vorschau",exact:true}));
    await expect(page.getByText("Berechtigte Benachrichtigungsempfänger beim Laden der Optionen:",{exact:false})).toContainText(new Intl.NumberFormat("de-DE").format(recipientCount));

    const createdResponse=page.waitForResponse(response=>new URL(response.url()).pathname==="/api/v1/news"&&response.request().method()==="POST");
    await activate(page.getByRole("button",{name:"Anhang hinzufügen (optional)",exact:true}));
    const created=await createdResponse;
    expect(created.status()).toBe(201);
    const draft=(await created.json()).data as {id:string;state:string;revision:number};
    expect(draft.id).toMatch(/^[a-f0-9-]{36}$/);
    expect(draft.state).toBe("draft");
    const path="/api/v1/news/publish";
    const authoritative=async()=>(
      await fixtureApi(school,"/news/"+draft.id,writer)
    ).payload.data;
    const guardianMatches=async(token=guardian)=>(
      (await fixtureApi(school,"/comms/feed?limit=25&locale=de&filter=news",{token,persona:"guardian"}))
        .payload.data as {title:string}[]
    ).filter(item=>item.title===title);
    async function visibleTo(count:number){
      expect(await guardianMatches()).toHaveLength(count);
      if(!outsider)return;
      expect(await guardianMatches(outsider)).toHaveLength(0);
      await fixtureApi(school,"/news/"+draft.id,{token:outsider,persona:"guardian",status:404});
      const eligibleResult=await fixtureApi(school,"/news/"+draft.id,{token:guardian,persona:"guardian",status:count?200:404});
      if(count)expect(eligibleResult.payload.data).toMatchObject({
        id:draft.id,audience:intended,state:"published",copy:{de:{title,body}},revision:draft.revision+1,
      });
    }
    const initial=await authoritative();
    expect(initial).toMatchObject({id:draft.id,state:"draft",revision:draft.revision,audience:intended,copy:{de:{title,body}}});
    await visibleTo(0);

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

    const publish=page.getByRole("button",{name:/^Veröffentlichen$|^Veröffentlichung erneut bestätigen$/});
    const success=page.getByRole("status").filter({hasText:"Veröffentlicht."});
    const preview=page.locator("section.notice.auth-form").filter({has:page.getByRole("heading",{name:title,exact:true})});
    const error=page.locator("#school-content p[role=alert]");
    const retain=async()=>{
      await expect(preview.getByRole("heading",{name:title,exact:true})).toBeVisible();
      await expect(preview.getByText(body,{exact:true})).toBeVisible();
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
    const stem=`news-publish-held-retry-${teacherClass?"teacher-class-":""}${adapter}`;
    const captures:{path:string;sha256:string}[]=[];
    const capture=async(phase:string)=>{
      const path=`qa-artifacts/ui-after/${stem}-${phase}.png`;
      const image=await preview.screenshot({path,animations:"disabled",timeout:8000});
      captures.push({path,sha256:createHash("sha256").update(image).digest("hex")});
    };
    await activate(publish);
    await expect.poll(()=>attempts.length).toBe(1);
    expect(attempts[0].key).toMatch(/^[A-Za-z0-9._~-]{1,128}$/);
    expect(JSON.parse(attempts[0].body??"null")).toEqual({content:{audience:intended,sourceLocale:"de",copy:{de:{title,body}}},target:{id:draft.id,revision:draft.revision}});
    await retain();
    await repeatWhileDisabled();
    expect(await authoritative()).toEqual(initial);
    await visibleTo(0);
    await capture("held");
    expect(attempts).toHaveLength(1);

    rejectFirst.release();
    await expect(error).toBeVisible();
    await retain();
    await expect(publish).toBeEnabled();
    await expect(publish).not.toHaveAttribute("aria-busy","true");
    expect(await authoritative()).toEqual(initial);
    await visibleTo(0);
    await capture("rejected");

    const realResponse=page.waitForResponse(response=>new URL(response.url()).pathname===path&&response.request().method()==="POST");
    await activate(publish);
    await expect.poll(()=>providerStatus).toBe(200);
    expect(attempts).toEqual([attempts[0],attempts[0]]);
    await retain();
    await repeatWhileDisabled();
    const committed=await authoritative();
    expect(committed).toMatchObject({id:draft.id,state:"published",revision:draft.revision+1,audience:intended,copy:{de:{title,body}}});
    await visibleTo(1);
    expect(attempts).toHaveLength(2);
    deliverRetry.release();
    expect((await realResponse).status()).toBe(200);
    await expect(success).toBeVisible();
    await expect(publish).toHaveCount(0);
    expect(await authoritative()).toEqual(committed);
    await visibleTo(1);
    expect(attempts).toHaveLength(2);
    await capture("published");
    await mkdir("qa-artifacts/ui-manifests",{recursive:true});
    await writeFile(`qa-artifacts/ui-manifests/${stem}.json`,JSON.stringify({
      caseId:"UI-T05-04",fixture:"signed-isolated-publication-retry",adapter,role:teacherClass?"admin-class":scope,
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

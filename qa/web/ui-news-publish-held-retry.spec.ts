import {randomUUID} from "node:crypto";
import {mkdir} from "node:fs/promises";
import {expect,test} from "@playwright/test";
import {setUpCalendar} from "../fixtures/calendar";
import {schoolFixtures} from "../fixtures/school";
import {fixtureApi} from "../support/api";
import {browserOptionsFor} from "../support/editor-platform";
import {localOrigin,performanceProduction} from "../support/target";

const adapter=process.env.QA_V3_NEWS_PUBLISH_ADAPTER??"android";
test.use({...browserOptionsFor(adapter),serviceWorkers:"block"});

function barrier(){
  let release!:()=>void;
  const wait=new Promise<void>(resolve=>{release=resolve;});
  return {wait,release};
}

test("UI-T05-04 actual News Publish retains the signed draft on rejection and confirms one authoritative retry",async({page,context,browserName})=>{
  test.setTimeout(110_000);
  expect(browserName).toBe(adapter==="ios"?"webkit":"chromium");
  const school=schoolFixtures(),rejectFirst=barrier(),deliverRetry=barrier();
  try{
    await school.seed();
    const admin=await school.bearer("admin","admin"),guardian=await school.bearer("guardian-de","guardian");
    await setUpCalendar(school,admin);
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
    await page.goto("/de/school/messages?section=feed");
    await expect(shell).toHaveAttribute("data-platform",adapter);
    await expect(shell).toHaveAttribute("data-persona","admin");
    await page.getByLabel("Veröffentlichen & verwalten").click();
    await activate(page.getByRole("link",{name:"Neue Neuigkeit",exact:true}));
    const title="QA News "+randomUUID().slice(0,8),body="Synthetische Nachricht für den Veröffentlichungstest.";
    // The label wraps a native select with visible option text. Its exact
    // accessible combobox name, unlike the text of the outer label node,
    // remains "Zielgruppe" with every real authorized audience present.
    const audience=page.getByRole("combobox",{name:"Zielgruppe",exact:true});
    await expect(audience).toBeVisible();
    await expect(audience.locator('option[value="school"]')).toHaveText("Ganze Schule");
    await audience.selectOption("school");
    await expect(audience).toHaveValue("school");
    await page.getByLabel("Titel",{exact:true}).fill(title);
    await page.getByLabel("Text",{exact:true}).fill(body);
    await activate(page.getByRole("button",{name:"Vorschau",exact:true}));
    const createdResponse=page.waitForResponse(response=>new URL(response.url()).pathname==="/api/v1/news"&&response.request().method()==="POST");
    await activate(page.getByRole("button",{name:"Speichern",exact:true}));
    const created=await createdResponse;
    expect(created.status()).toBe(201);
    const draft=(await created.json()).data as {id:string;state:string;revision:number};
    expect(draft.id).toMatch(/^[a-f0-9-]{36}$/);
    expect(draft.state).toBe("draft");
    const path="/api/v1/news/"+draft.id;
    const authoritative=async()=>(
      await fixtureApi(school,"/news/"+draft.id,{token:admin,persona:"admin"})
    ).payload.data;
    const guardianMatches=async()=>(
      (await fixtureApi(school,"/comms/feed?limit=25&locale=de&filter=news",{token:guardian,persona:"guardian"}))
        .payload.data as {title:string}[]
    ).filter(item=>item.title===title);
    const initial=await authoritative();
    expect(initial).toMatchObject({id:draft.id,state:"draft",revision:draft.revision,copy:{de:{title,body}}});
    expect(await guardianMatches()).toHaveLength(0);

    const attempts:{body:string|null;key:string|undefined}[]=[];
    let providerStatus:number|undefined;
    await context.route(url=>url.origin===localOrigin&&url.pathname===path,async route=>{
      const request=route.request();
      if(request.method()!=="PATCH")return route.continue();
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
    const capture=(phase:string)=>preview.screenshot({
      path:`qa-artifacts/ui-after/news-publish-held-retry-${adapter}-${phase}.png`,animations:"disabled",timeout:8000,
    });
    await activate(publish);
    await expect.poll(()=>attempts.length).toBe(1);
    expect(attempts[0].key).toMatch(/^[A-Za-z0-9._~-]{1,128}$/);
    expect(JSON.parse(attempts[0].body??"null")).toEqual({revision:draft.revision,action:"publish"});
    await retain();
    await repeatWhileDisabled();
    expect(await authoritative()).toEqual(initial);
    expect(await guardianMatches()).toHaveLength(0);
    await capture("held");
    expect(attempts).toHaveLength(1);

    rejectFirst.release();
    await expect(error).toBeVisible();
    await retain();
    await expect(publish).toBeEnabled();
    await expect(publish).not.toHaveAttribute("aria-busy","true");
    expect(await authoritative()).toEqual(initial);
    expect(await guardianMatches()).toHaveLength(0);
    await capture("rejected");

    const realResponse=page.waitForResponse(response=>new URL(response.url()).pathname===path&&response.request().method()==="PATCH");
    await activate(publish);
    await expect.poll(()=>providerStatus).toBe(200);
    expect(attempts).toEqual([attempts[0],attempts[0]]);
    await retain();
    await repeatWhileDisabled();
    const committed=await authoritative();
    expect(committed).toMatchObject({id:draft.id,state:"published",revision:draft.revision+1,copy:{de:{title,body}}});
    expect(await guardianMatches()).toHaveLength(1);
    expect(attempts).toHaveLength(2);
    deliverRetry.release();
    expect((await realResponse).status()).toBe(200);
    await expect(success).toBeVisible();
    await expect(publish).toHaveCount(0);
    expect(await authoritative()).toEqual(committed);
    expect(await guardianMatches()).toHaveLength(1);
    expect(attempts).toHaveLength(2);
    await capture("published");
  }finally{
    rejectFirst.release();
    deliverRetry.release();
    await school.close();
  }
});

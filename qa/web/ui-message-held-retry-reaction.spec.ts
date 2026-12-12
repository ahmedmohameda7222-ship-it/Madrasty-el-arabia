import {randomUUID} from "node:crypto";
import {mkdir,writeFile} from "node:fs/promises";
import {expect,test,type Locator} from "@playwright/test";
import {chatMessage,postMessageInput} from "../../packages/contracts/src/comms/messages";
import {schoolFixtures} from "../fixtures/school";
import {setUpCalendar} from "../fixtures/calendar";
import {fixtureApi} from "../support/api";
import {browserOptionsFor} from "../support/editor-platform";
import {localOrigin,performanceProduction} from "../support/target";

const adapter=process.env.QA_V3_MESSAGE_RETRY_ADAPTER??"android";
test.use({...browserOptionsFor(adapter),serviceWorkers:"block"});

test("UI-T11-08 actual held text send retries once with the same identity and reacts to the confirmed row",async({page,context,browserName})=>{
  test.setTimeout(110_000);
  expect(browserName).toBe(adapter==="ios"?"webkit":"chromium");
  const school=schoolFixtures();
  let rejectFirst=()=>{};
  const held=new Promise<void>(resolve=>{rejectFirst=resolve;});
  try {
    await school.seed();
    await setUpCalendar(school,await school.bearer("admin","admin"));
    const guardian=await school.bearer("guardian-de","guardian"),teacher=await school.bearer("teacher","teacher");
    const guardianScope={token:guardian,persona:"guardian" as const};
    const teacherScope={token:teacher,persona:"teacher" as const};
    const contacts=(await fixtureApi(school,"/directory",guardianScope)).payload.data;
    const target=contacts.find((item:{displayName:string})=>item.displayName==="يوسف عبد الرحمن محمود")?.target;
    expect(target).toBeTruthy();
    const threadId=(await fixtureApi(school,"/threads",{
      ...guardianScope,method:"POST",key:randomUUID(),body:{target},status:[200,201],
    })).payload.data.threadId;
    expect(threadId).toMatch(/^[a-f0-9-]{36}$/);
    const messages=`/threads/${threadId}/messages`,clientMessageId=randomUUID();
    const sibling=chatMessage.parse((await fixtureApi(school,messages,{
      ...teacherScope,method:"POST",key:clientMessageId,status:201,
      body:{clientMessageId,body:"Synthetische Nachbar-Nachricht · "+clientMessageId.slice(0,8)},
    })).payload.data);
    const csrf=randomUUID().replaceAll("-","")+randomUUID().replaceAll("-","");
    const cookie={url:localOrigin,secure:performanceProduction,sameSite:"Lax" as const};
    const prefix=performanceProduction?"__Host-":"";
    await context.addCookies([
      {...cookie,name:prefix+"madrasty-session",value:guardian,httpOnly:true},
      {...cookie,name:prefix+"madrasty-csrf",value:csrf},
      {...cookie,name:"madrasty-ui-locale",value:"de"},
    ]);
    const shell=page.locator(".school-shell");
    await page.goto(`/de/school/messages?thread=${threadId}`);
    await expect(shell).toHaveAttribute("data-platform",adapter);
    await expect(shell).toHaveAttribute("data-persona","guardian");
    const timeline=page.locator(".comms-timeline"),neighbor=timeline.locator(`#message-${sibling.id}`);
    await expect(neighbor).toContainText(sibling.body!);
    const original=page.url();
    const composer=page.locator(".comms-composer"),input=composer.getByRole("textbox",{name:"Nachricht",exact:true});
    const send=composer.getByRole("button",{name:"Senden",exact:true});
    const retry=composer.getByRole("button",{name:"Erneut senden",exact:true});
    const activate=(locator:Locator)=>adapter==="web"?locator.click():locator.tap();

    const postPath=`/api/v1${messages}`,body="Synthetischer Text für die echte Sendewiederholung · "+randomUUID().slice(0,8);
    const attempts:{payload:ReturnType<typeof postMessageInput.parse>;key:string|undefined}[]=[];
    const post=(method:string,url:string)=>method==="POST"&&new URL(url).pathname===postPath;
    await context.route(url=>url.origin===localOrigin&&url.pathname===postPath,async route=>{
      const request=route.request();
      if(!post(request.method(),request.url()))return route.continue();
      attempts.push({payload:postMessageInput.parse(request.postDataJSON()),key:request.headers()["idempotency-key"]});
      if(attempts.length===1){
        // Keep the real browser request pending, then fail before forwarding.
        // No real provider status, authorization or application data is mocked.
        await held;
        return route.abort("failed");
      }
      if(attempts.length===2)return route.continue();
      return route.abort("failed");
    });
    const read=async()=>chatMessage.array().parse((await fixtureApi(school,messages+"?limit=30",teacherScope)).payload.data);
    const items=(rows:Awaited<ReturnType<typeof read>>)=>rows.filter(message=>message.body===body);
    const staged=page.locator(".comms-message.comms-pending").filter({hasText:body});
    const out="qa-artifacts/ui-after";
    await mkdir(out,{recursive:true});
    const capture=(phase:string)=>staged.screenshot({path:`${out}/message-held-retry-${adapter}-${phase}.png`,animations:"disabled"});
    await input.fill(body);
    await activate(send);
    await expect.poll(()=>attempts.length).toBe(1);
    expect(attempts[0]?.payload.body).toBe(body);
    expect(attempts[0]?.key).toBe(attempts[0]?.payload.clientMessageId);
    await expect(staged).toHaveAttribute("role","status");
    await expect(staged.getByText("Wird gesendet",{exact:true})).toBeVisible();
    await expect(send).toBeDisabled();
    await expect(input).toBeDisabled();
    const box=await send.boundingBox();
    expect(box).toBeTruthy();
    const point={x:box!.x+box!.width/2,y:box!.y+box!.height/2};
    // A real duplicate input hits the rendered disabled control while pending.
    if(adapter==="web")await page.mouse.click(point.x,point.y);else await page.touchscreen.tap(point.x,point.y);
    expect(items(await read())).toHaveLength(0);
    expect(attempts).toHaveLength(1);
    await capture("held");

    rejectFirst();
    await expect(staged).toHaveAttribute("role","alert");
    await expect(staged.getByText("Nachricht konnte nicht gesendet werden. Der Entwurf ist hier verfügbar.",{exact:true})).toBeVisible();
    await expect(retry).toBeEnabled();
    await expect(input).toHaveValue(body);
    await expect(page).toHaveURL(original);
    expect(items(await read())).toHaveLength(0);
    await capture("rejected");

    const persistedResponse=page.waitForResponse(r=>post(r.request().method(),r.url()));
    await activate(retry);
    const persisted=await persistedResponse;
    expect(persisted.status()).toBe(201);
    const sent=chatMessage.parse((await persisted.json()).data);
    expect(sent).toMatchObject({threadId,body,clientMessageId:attempts[0]!.payload.clientMessageId});
    expect(attempts).toEqual([attempts[0],attempts[0]]);
    const confirmed=timeline.locator(`#message-${sent.id}`);
    await expect(timeline.locator(".comms-message").filter({hasText:body})).toHaveCount(1);
    await expect(confirmed).toHaveAttribute("data-own","true");
    await expect(confirmed.getByRole("img",{name:/^(Gesendet|Zugestellt)$/})).toBeVisible();
    await expect(staged).toHaveCount(0);
    await expect(input).toHaveValue("");
    expect(items(await read()).map(row=>row.id)).toEqual([sent.id]);

    const reactionWrites:{path:string;body:unknown}[]=[];
    page.on("request",r=>{
      const path=new URL(r.url()).pathname;
      if(r.method()==="PUT"&&path.startsWith(postPath+"/")&&path.endsWith("/reaction"))reactionWrites.push({path,body:r.postDataJSON()});
    });
    const timestamp=confirmed.locator(".comms-message-actions > summary");
    const menu=confirmed.locator(".comms-message-actions");
    await activate(timestamp);
    await expect(menu).toHaveAttribute("open","");
    await activate(menu.locator("summary").filter({hasText:"Reaktionen"}));
    const reactionPath=`${postPath}/${sent.id}/reaction`;
    const reactionResponse=page.waitForResponse(r=>r.request().method()==="PUT"&&new URL(r.url()).pathname===reactionPath);
    await activate(menu.getByRole("button",{name:"Reaktionen 👍",exact:true}));
    expect((await reactionResponse).ok()).toBe(true);
    await expect(confirmed.getByRole("button",{name:"👍 1",exact:true})).toHaveAttribute("aria-pressed","true");
    await expect(neighbor.getByRole("button",{name:"👍 1",exact:true})).toHaveCount(0);
    const final=await read();
    expect(items(final)).toHaveLength(1);
    expect(items(final)[0]?.reactions).toEqual([{emoji:"👍",count:1,mine:false}]);
    expect(final.find(message=>message.id===sibling.id)?.reactions).toEqual([]);
    expect(reactionWrites).toEqual([{path:reactionPath,body:{emoji:"👍"}}]);
    expect(attempts).toHaveLength(2);
    if(adapter==="web"){
      // Dismiss from the actual desktop menu with its keyboard affordance.
      // The top-layer reaction panel can otherwise intercept a pointer click
      // on its timestamp opener even after the reaction has been confirmed.
      const activated=menu.getByRole("button",{name:"Reaktionen 👍",exact:true});
      await expect(activated).toHaveAttribute("aria-pressed","true");
      await activated.focus({timeout:8000});
      await page.keyboard.press("Escape");
      await expect(timestamp).toBeFocused();
    }else await activate(timestamp);
    await expect(menu).not.toHaveAttribute("open","");
    await confirmed.screenshot({path:`${out}/message-held-retry-${adapter}-reacted.png`,animations:"disabled",timeout:8000});
    await mkdir("qa-artifacts/ui-manifests",{recursive:true});
    await writeFile(`qa-artifacts/ui-manifests/message-held-retry-${adapter}.json`,JSON.stringify({
      adapter,case:"UI-T11-08",scope:"signed-synthetic-text-and-reacted-row",attempts:2,heldRequests:1,
      preRetryProviderRows:0,confirmedProviderRows:1,reactionWrites:1,sameClientIdAndKey:true,
      ownVisibleReaction:true,recipientVisibleReaction:true,neighborUnchanged:true,
    }));
  }finally{rejectFirst();await school.close();}
});

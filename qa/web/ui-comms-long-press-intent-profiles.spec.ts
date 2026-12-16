import {randomUUID} from "node:crypto";
import {mkdir,writeFile} from "node:fs/promises";
import {expect,test,type Locator} from "@playwright/test";
import {directoryEntrySchema} from "../../packages/contracts/src/account";
import {threadDetail,threadReceipt} from "../../packages/contracts/src/comms/threads";
import {setUpCalendar} from "../fixtures/calendar";
import {schoolFixtures} from "../fixtures/school";
import {fixtureApi} from "../support/api";
import {browserOptionsFor} from "../support/editor-platform";
import {localOrigin,performanceProduction} from "../support/target";

const adapter=process.env.QA_V3_COMMS_LONG_PRESS_ADAPTER??"android";
test.use({...browserOptionsFor(adapter),serviceWorkers:"block"});

type Owner="inbox-row"|"conversation-bubble";
type Entry={kind:string;time:number;trusted?:boolean;primary?:boolean;pointer?:string;x?:number;y?:number};

test("UI-T11-03 actual Inbox and message long-press intent and accessible menu alternative",async({page,context,browserName},info)=>{
  test.setTimeout(110_000);
  expect(browserName).toBe(adapter==="ios"?"webkit":"chromium");
  const school=schoolFixtures();
  const evidence:{owner:Owner;path:string;events?:Entry[];actions?:string[]}[]=[];
  const browserWrites:string[]=[];
  const dismissals:{owner:Owner;focus:string;method:string}[]=[];
  let cdp:Awaited<ReturnType<typeof context.newCDPSession>>|undefined;
  try{
    await school.seed();
    await setUpCalendar(school,await school.bearer("admin","admin"));
    const token=await school.bearer("guardian-de","guardian");
    const auth={token,persona:"guardian" as const};
    const directory=directoryEntrySchema.array().parse((await fixtureApi(school,"/directory?limit=100",auth)).payload.data);
    const teacher=directory.find(item=>item.target.kind==="person"&&item.displayName==="يوسف عبد الرحمن محمود");
    expect(teacher,"the isolated Guardian must have the scoped assigned teacher").toBeTruthy();
    const {threadId,canReply}=threadReceipt.parse((await fixtureApi(school,"/threads",{
      ...auth,method:"POST",key:randomUUID(),body:{target:teacher!.target},status:[200,201],
    })).payload.data);
    expect(canReply).toBe(true);
    const messageId=randomUUID(),preview="Synthetische Nachricht für das Kontextmenü "+messageId.slice(0,8);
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
      {...cookie,name:"madrasty-ui-locale",value:"de"},
    ]);
    await context.route(url=>url.origin===localOrigin&&/^\/api\/v1\/threads(?:\/|$)/.test(url.pathname),async route=>{
      const request=route.request(),method=request.method();
      if(["GET","HEAD","OPTIONS"].includes(method))return await route.continue();
      browserWrites.push(method+" "+new URL(request.url()).pathname);
      await route.abort();
    });
    if(adapter==="android")cdp=await context.newCDPSession(page);
    const origin="/de/school/messages";
    expect((await page.goto(origin))?.status()).toBe(200);
    await expect(page.locator(".school-shell")).toHaveAttribute("data-platform",adapter);

    async function runOwner(owner:Owner,scope:Locator,surface:Locator,trigger:Locator,required:string[]){
      const group=scope.getByRole("group",{name:owner==="inbox-row"?/^Chat-Aktionen$/:/^Nachrichtenoptionen/});
      const actions=async()=>{
        await expect(group).toHaveCount(1);
        for(const name of required)await expect(group.getByRole("button",{name,exact:true})).toBeVisible();
        return await group.getByRole("button").allTextContents();
      };
      const escaped=async()=>{
        await page.keyboard.press("Escape");
        await expect(group).toHaveCount(0);
        await expect(trigger).toBeFocused();
      };
      const locate=async()=>{
        await surface.scrollIntoViewIfNeeded();
        await expect(surface).toBeVisible();
        const rect=(await surface.boundingBox())!;
        const point={x:Math.round(rect.x+rect.width*.5),y:Math.round(rect.y+rect.height*.5),id:1};
        expect(await surface.evaluate((el,p)=>el.contains(document.elementFromPoint(p.x,p.y)),point)).toBe(true);
        return point;
      };
      const startTrace=()=>scope.evaluate(el=>{
        const old=Reflect.get(el,"__qaLongPress");
        old?.stop();
        const entries:Entry[]=[];
        const listen=new AbortController();
        const add=(event:Event)=>{
          if(event instanceof PointerEvent)entries.push({kind:event.type,time:performance.now(),
            trusted:event.isTrusted,primary:event.isPrimary,pointer:event.pointerType,x:event.clientX,y:event.clientY});
        };
        for(const kind of ["pointerdown","pointermove","pointerup","pointercancel"])el.addEventListener(kind,add,{capture:true,signal:listen.signal});
        let open=!!el.querySelector(".native-anchored-menu");
        const observer=new MutationObserver(()=>{
          const next=!!el.querySelector(".native-anchored-menu");
          if(next&&!open)entries.push({kind:"menu-open",time:performance.now()});
          open=next;
        });
        observer.observe(el,{childList:true,subtree:true});
        Reflect.set(el,"__qaLongPress",{entries,stop:()=>{listen.abort();observer.disconnect();}});
      });
      const trace=()=>scope.evaluate(el=>Reflect.get(el,"__qaLongPress")?.entries as Entry[]??[]);
      const stop=()=>scope.evaluate(el=>Reflect.get(el,"__qaLongPress")?.stop());
      const baseURL=page.url();
      let expectedActions:string[]|undefined;
      if(cdp){
        const send=(type:"touchStart"|"touchMove"|"touchCancel"|"touchEnd",touchPoints:{x:number;y:number;id:number}[])=>
          cdp!.send("Input.dispatchTouchEvent",{type,touchPoints});
        for(const variant of ["movement","second-pointer","cancel","valid-hold"] as const){
          await test.step(`${owner}: trusted Android Web ${variant}`,async()=>{
            await expect(group).toHaveCount(0);
            const point=await locate();
            await startTrace();
            await send("touchStart",[point]);
            try{
              await expect.poll(async()=>(await trace()).some(event=>
                event.kind==="pointerdown"&&event.primary&&event.trusted&&event.pointer==="touch")).toBe(true);
              if(variant==="movement")await send("touchMove",[{...point,x:point.x+11}]);
              if(variant==="second-pointer")await send("touchStart",[point,{x:point.x+17,y:point.y,id:2}]);
              if(variant==="cancel")await send("touchCancel",[]);
              if(variant==="valid-hold"){
                await expect(group).toHaveCount(1,{timeout:3500});
                expectedActions=await actions();
                await expect.poll(async()=>(await trace()).filter(event=>event.kind==="menu-open").length).toBe(1);
                const events=await trace();
                const down=events.find(event=>event.kind==="pointerdown")!;
                const opened=events.find(event=>event.kind==="menu-open")!;
                expect(opened.time-down.time,"menu cannot open before the real 450 ms hold").toBeGreaterThanOrEqual(449);
                evidence.push({owner,path:variant,events,actions:expectedActions});
              }else{
                // Keep the original deadline honest; release/cancel from the
                // test may not mask a wrongly retained gesture timer.
                await page.waitForTimeout(510);
                const events=await trace(),down=events.find(event=>event.kind==="pointerdown")!;
                const interrupted=events.find(event=>event.trusted&&(variant==="movement"?
                  event.kind==="pointermove"&&Math.hypot((event.x??0)-(down.x??0),(event.y??0)-(down.y??0))>10:
                  variant==="second-pointer"?event.kind==="pointerdown"&&event.primary===false:event.kind==="pointercancel"));
                expect(interrupted,"exact trusted interrupt reached the real owner").toBeTruthy();
                expect(interrupted!.time-down.time).toBeLessThan(450);
                expect(events.filter(event=>event.kind==="menu-open")).toEqual([]);
                await expect(group).toHaveCount(0);
                evidence.push({owner,path:variant,events});
              }
            }finally{
              // The explicit cancellation above already ended its pointer.
              // Clean up still-active gestures only after observing the result.
              if(variant!=="cancel")await send(variant==="valid-hold"?"touchEnd":"touchCancel",[]);
              await stop();
            }
            if(variant==="valid-hold"){
              await expect(group).toHaveCount(1);
              const focus=await group.evaluate(menu=>{
                const active=document.activeElement;
                if(active&&menu.contains(active))return "menu";
                if(active?.matches('button[aria-label="Chat-Aktionen"],summary.comms-message-menu-trigger'))return "opener";
                if(active?.matches("a"))return "link";
                if(active===document.body)return "body";
                return "other";
              });
              if(focus==="menu"||focus==="opener"){
                dismissals.push({owner,focus,method:"keyboard-escape"});
                await escaped();
              }else{
                dismissals.push({owner,focus,method:"outside-touch"});
                // A genuine touch dismissal when compatibility focus
                // leaves the menu. The explicit-opener path below still
                // requires natural keyboard Escape and focus restoration.
                const point=await group.evaluate(menu=>{
                  for(const y of [26,104,235,400,560,670,740]){
                    for(const x of [18,Math.round(innerWidth*.5),innerWidth-18]){
                      if(y>=innerHeight)continue;
                      const hit=document.elementFromPoint(x,y);
                      if(hit?.closest(".school-shell")&&!menu.contains(hit)&&
                        !hit.closest("a,button,input,textarea,select,summary,[role=button],[role=link],.native-anchored-menu"))return {x,y};
                    }
                  }
                  return null;
                });
                expect(point,"actual safe app area outside menu").not.toBeNull();
                await page.touchscreen.tap(point!.x,point!.y);
                await expect(group).toHaveCount(0);
              }
            }
            await expect(page).toHaveURL(baseURL);
            expect(browserWrites).toEqual([]);
          });
        }
      }else if(adapter==="web"){
        const point=await locate();
        await startTrace();
        await page.mouse.move(point.x,point.y);
        await page.mouse.down();
        try{
          await page.waitForTimeout(510);
          await expect(group).toHaveCount(0);
          const events=await trace();
          expect(events.some(event=>event.kind==="pointerdown"&&event.trusted&&event.pointer==="mouse")).toBe(true);
          expect(events.filter(event=>event.kind==="menu-open")).toEqual([]);
          evidence.push({owner,path:"desktop-left-hold-ineligible",events});
        }finally{await page.mouse.move(2,2);await page.mouse.up();await stop();}
        // The defensive drag used to release a held link without opening it
        // can select text on a message. Reset that browser state with a real
        // neutral click before testing the separate, unselected context menu.
        if(!await page.evaluate(()=>window.getSelection()?.isCollapsed!==false)){
          const neutral=await page.evaluate(()=>{
            for(const [x,y] of [[2,2],[innerWidth-3,2],[2,innerHeight-3]]){
              const hit=document.elementFromPoint(x,y);
              if(hit&&!hit.closest("a,button,input,textarea,select,summary,[role=button],[role=link],[contenteditable=true]"))return {x,y};
            }
            return null;
          });
          expect(neutral,"a noninteractive point to clear the prior selection").not.toBeNull();
          await page.mouse.click(neutral!.x,neutral!.y);
          await expect.poll(()=>page.evaluate(()=>window.getSelection()?.isCollapsed!==false)).toBe(true);
        }
        // WD keeps the real contextmenu action, distinct from touch holding.
        await surface.click({button:"right"});
        expectedActions=await actions();
        evidence.push({owner,path:"desktop-context-menu",actions:expectedActions});
        await escaped();
      }

      // WI has a real visible accessible UI path, not a purported trusted
      // WebKit/physical long press or synthetic DOM control evidence.
      await expect(trigger).toBeVisible();
      if(adapter==="web"){
        await trigger.focus();
        await trigger.press("Enter");
      }else await trigger.tap();
      const accessible=await actions();
      if(expectedActions)expect(accessible).toEqual(expectedActions);
      evidence.push({owner,path:adapter==="web"?"desktop-keyboard":"visible-tap",actions:accessible});
      await escaped();
      await expect(page).toHaveURL(baseURL);
    }

    const inboxRow=page.locator(".inbox-panel .comms-swipe-row").filter({hasText:preview});
    const inboxLink=inboxRow.locator("a.comms-thread-row");
    await runOwner("inbox-row",inboxRow,inboxLink,inboxRow.getByRole("button",{name:"Chat-Aktionen",exact:true}),["Anheften","Stumm","Archivieren"]);
    // The product suppresses the navigation click briefly after a long hold.
    // Open the exact observed authorized href without reinterpreting a
    // suppressed gesture-tail click as a failure to load this second owner.
    const href=await inboxLink.getAttribute("href");
    expect(href).toBeTruthy();
    const destination=new URL(href!,localOrigin);
    expect(destination.origin).toBe(localOrigin);
    expect(destination.pathname).toBe(origin);
    expect(destination.searchParams.get("thread")).toBe(threadId);
    await page.goto(destination.href);
    await expect(page.locator(".school-shell")).toHaveAttribute("data-platform",adapter);
    const bubble=page.locator(".comms-gesture-message").filter({hasText:preview});
    await expect(bubble).toHaveText(preview);
    const message=page.locator("li.comms-message").filter({has:bubble});
    const trigger=message.locator("summary.comms-message-menu-trigger");
    await expect(trigger).toHaveAccessibleName(/^Nachrichtenoptionen/);
    await runOwner("conversation-bubble",message,bubble,trigger,["Antworten","Text kopieren"]);
    expect(browserWrites).toEqual([]);
    const after=await readThread();
    for(const key of ["lastSequence","readThroughSeq","pinned","muted","archived"] as const)expect(after[key]).toBe(before[key]);
  }finally{
    const report=JSON.stringify({candidate:process.env.GITHUB_SHA??null,fixture:school.run,adapter,evidence,dismissals},null,2);
    await mkdir("qa-artifacts/ui-manifests",{recursive:true});
    await writeFile(`qa-artifacts/ui-manifests/comms-long-press-${adapter}.json`,report);
    await info.attach("comms-long-press-input",{body:report,contentType:"application/json"});
    await school.close();
  }
});

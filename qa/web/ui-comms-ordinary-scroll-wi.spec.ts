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
const desktop=process.env.QA_V3_COMMS_ORDINARY_SCROLL_PROFILE==="web";
const profile=desktop?"WD":"WI";
const fileProfile=desktop?"wd":"wi";
const adapter=desktop?"web":"ios";
test.use({...browserOptionsFor(adapter),viewport:desktop?{width:1280,height:300}:{width:390,height:420},serviceWorkers:"block"});

test(desktop
  ?"UI-T11-03 desktop ordinary wheel leaves signed Inbox and message actions closed"
  :"UI-T11-03 WebKit ordinary scroll leaves Inbox and message actions closed and their visible alternatives usable",async({page,context,browserName})=>{
  test.setTimeout(150_000);
  expect([undefined,"web"]).toContain(process.env.QA_V3_COMMS_ORDINARY_SCROLL_PROFILE);
  expect(browserName).toBe(desktop?"chromium":"webkit");
  const school=schoolFixtures();
  const observations:unknown[]=[];
  let writes=0;
  try{
    await school.seed();
    await setUpCalendar(school,await school.bearer("admin","admin"));
    const token=await school.bearer("guardian-de","guardian");
    const auth={token,persona:"guardian" as const};
    const directory=directoryEntrySchema.array().parse((await fixtureApi(school,"/directory?limit=100",auth)).payload.data);
    const office=directory.find(item=>item.target.kind==="office");
    const teacher=directory.find(item=>item.target.kind==="person"&&item.displayName==="يوسف عبد الرحمن محمود");
    expect(office).toBeTruthy();expect(teacher).toBeTruthy();
    const create=async(target:NonNullable<typeof office>["target"])=>threadReceipt.parse((await fixtureApi(school,"/threads",{
      ...auth,method:"POST",key:randomUUID(),body:{target},status:[200,201],
    })).payload.data).threadId;
    const officeId=await create(office!.target),id=await create(teacher!.target);
    expect(officeId).not.toBe(id);
    async function send(id:string,text:string){
      const clientMessageId=randomUUID();
      await fixtureApi(school,"/threads/"+id+"/messages",{
        ...auth,method:"POST",key:clientMessageId,body:{clientMessageId,body:text},status:201,
      });
    }
    await send(officeId,"QA synthetic second authorized thread");
    const texts=Array.from({length:10},(_,i)=>"QA synthetic scroll message number "+(i+1)+" with a fixed reading target");
    for(const text of texts)await send(id,text);
    const read=async()=>threadDetail.parse((await fixtureApi(school,"/threads/"+id,auth)).payload.data);
    const first=await read();
    if(first.readThroughSeq!==first.lastSequence)await fixtureApi(school,"/threads/"+id+"/state",{
      ...auth,method:"PATCH",body:{readThroughSeq:first.lastSequence},
    });
    const before=await read();
    expect(before.readThroughSeq).toBe(before.lastSequence);
    await context.addCookies([{
      name:performanceProduction?"__Host-madrasty-session":"madrasty-session",value:token,
      url:localOrigin,httpOnly:true,secure:performanceProduction,sameSite:"Lax",
    },{name:"madrasty-ui-locale",value:"de",url:localOrigin}]);
    await context.route(url=>url.origin===localOrigin&&/^\/api\/v1\/threads(?:\/|$)/.test(url.pathname),async route=>{
      if(["GET","HEAD","OPTIONS"].includes(route.request().method()))return route.continue();
      writes++;
      await route.abort();
    });
    async function verify(owner:"inbox"|"conversation",scroller:Locator,surfaces:Locator,delta:number){
      await expect.poll(()=>scroller.evaluate(el=>el.scrollHeight-el.clientHeight)).toBeGreaterThan(30);
      const baseURL=page.url();
      if(desktop){
        const {top,remaining}=await scroller.evaluate(el=>({top:el.scrollTop,remaining:el.scrollHeight-el.clientHeight-el.scrollTop}));
        if(delta>0&&remaining<30)delta=-Math.abs(delta);
        else if(delta<0&&top<30)delta=Math.abs(delta);
      }
      const point=await surfaces.evaluateAll((list)=>{
        for(const candidate of list){
          const rect=candidate.getBoundingClientRect();
          const x=Math.round(rect.left+rect.width*.5),y=Math.round(rect.top+rect.height*.5);
          const hit=document.elementFromPoint(x,y);
          if(hit&&candidate.contains(hit)&&!hit.closest("button,summary,input,textarea,.native-anchored-menu"))return {x,y};
        }
        return null;
      });
      expect(point,"actual rendered Inbox row or message body under the wheel").not.toBeNull();
      const initial=await scroller.evaluate(el=>{
        const state={wheel:[] as {trusted:boolean;deltaY:number}[],actionMounts:0};
        const listening=new AbortController();
        el.addEventListener("wheel",raw=>{
          const event=raw as WheelEvent;
          state.wheel.push({trusted:event.isTrusted,deltaY:event.deltaY});
        },{signal:listening.signal,passive:true,capture:true});
        const action=".native-anchored-menu,.comms-reply-draft";
        const observer=new MutationObserver(records=>{
          for(const record of records)for(const child of record.addedNodes)
            if(child instanceof Element&&(child.matches(action)||child.querySelector(action)))state.actionMounts++;
        });
        observer.observe(document.body,{childList:true,subtree:true});
        Reflect.set(window,"__qaWiG6Wheel",{state,stop:()=>{listening.abort();observer.disconnect();}});
        return el.scrollTop;
      });
      const noAction=async()=>{
        await expect(page.locator(".native-anchored-menu,.comms-reply-draft")).toHaveCount(0);
        await expect(page).toHaveURL(baseURL);
        expect(writes).toBe(0);
      };
      try {
        await page.mouse.move(point!.x,point!.y);
        await page.mouse.wheel(0,delta);
        await expect.poll(async()=>Math.sign(delta)*((await scroller.evaluate(el=>el.scrollTop))-initial)).toBeGreaterThan(15);
        // No claimed touch sequence: wait beyond the app timer as a negative
        // ordinary-scroll observation only, with no manufactured DOM events.
        await page.waitForTimeout(480);
        await noAction();
        const trace=await page.evaluate(()=>Reflect.get(window,"__qaWiG6Wheel").state) as {wheel:{trusted:boolean;deltaY:number}[];actionMounts:number};
        expect(trace.actionMounts).toBe(0);
        expect(trace.wheel.some((event:{trusted:boolean;deltaY:number})=>event.trusted&&Math.sign(event.deltaY)===Math.sign(delta))).toBe(true);
        observations.push({owner,input:desktop?"trusted-desktop-wheel":"trusted-webkit-wheel-fallback",scrollDelta:await scroller.evaluate(el=>el.scrollTop)-initial,
          events:trace.wheel,actionMounts:trace.actionMounts,threadWrites:writes});
      }finally { await page.evaluate(()=>Reflect.get(window,"__qaWiG6Wheel")?.stop()); }
    }
    async function visibleMenu(scope:Locator,trigger:Locator,names:string[],inbox:boolean){
      const baseURL=page.url();
      await trigger.scrollIntoViewIfNeeded();
      await expect(trigger).toBeVisible();
      if(desktop)await trigger.click();else await trigger.tap();
      const menu=scope.getByRole("group",{name:inbox?/^Chat-Aktionen$/:/^Nachrichtenoptionen/});
      await expect(menu).toHaveCount(1);
      for(const name of names)await expect(menu.getByRole("button",{name,exact:true})).toBeVisible();
      await mkdir("qa-artifacts/ui-after",{recursive:true});
      await menu.screenshot({path:`qa-artifacts/ui-after/comms-ordinary-scroll-${fileProfile}-${inbox?"inbox":"conversation"}-menu.png`,animations:"disabled"});
      await page.keyboard.press("Escape");
      await expect(menu).toHaveCount(0);
      await expect(trigger).toBeFocused();
      await expect(page).toHaveURL(baseURL);
      expect(writes).toBe(0);
      observations.push({owner:inbox?"inbox":"conversation",input:"visible-menu-after-wheel",expectedActions:names});
    }
    await page.goto("/de/school/messages");
    await expect(page.locator(".school-shell")).toHaveAttribute("data-platform",adapter);
    const target=page.locator(".inbox-panel .comms-thread-row").filter({hasText:texts.at(-1)!});
    await expect(target).toBeVisible();
    await target.scrollIntoViewIfNeeded();
    await verify("inbox",page.locator("#school-content"),target,150);
    const inboxRow=page.locator(".inbox-panel .comms-swipe-row").filter({hasText:texts.at(-1)!});
    await visibleMenu(inboxRow,inboxRow.getByRole("button",{name:"Chat-Aktionen",exact:true}),["Anheften","Stumm","Archivieren"],true);
    const href=await target.getAttribute("href");
    expect(href).toBeTruthy();
    const destination=new URL(href!,localOrigin);
    expect(destination.origin).toBe(localOrigin);
    expect(destination.pathname).toBe("/de/school/messages");
    expect(destination.searchParams.get("thread")).toBe(id);
    // Exercise the real Inbox link so the live shell owns the route transition.
    await target.click();
    await expect.poll(()=>new URL(page.url()).searchParams.get("thread")).toBe(id);
    const bubbles=page.locator(".comms-gesture-message").filter({hasText:"QA synthetic scroll message number"});
    await expect(bubbles.last()).toBeVisible();
    const area=page.locator(".comms-message-area");
    await expect.poll(()=>area.evaluate(el=>el.scrollTop)).toBeGreaterThan(35);
    await verify("conversation",area,bubbles,-150);
    const message=page.locator("li.comms-message").filter({has:page.getByText(texts.at(-1)!,{exact:true})});
    await expect(message).toHaveCount(1);
    await visibleMenu(message,message.locator("summary.comms-message-menu-trigger"),["Antworten","Text kopieren"],false);
    expect(await read()).toEqual(before);
    await mkdir("qa-artifacts/ui-manifests",{recursive:true});
    await writeFile(`qa-artifacts/ui-manifests/comms-ordinary-scroll-${fileProfile}.json`,JSON.stringify({caseId:"UI-T11-03",profile,locale:"de",touchDragClaim:false,installedIPhoneClaim:false,observations}));
  }finally{await school.close();}
});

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
test.use({...browserOptionsFor("android"),viewport:{width:390,height:420},serviceWorkers:"block"});

type Observation={kind:string,time:number,y?:number,trusted?:boolean,primary?:boolean};
test("UI-T11-03 trusted vertical scroll suppresses Inbox and conversation long press",async({page,context,browserName})=>{
  test.setTimeout(150_000);
  expect(browserName).toBe("chromium");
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
    const cdp=await context.newCDPSession(page);
    const touch=(type:"touchStart"|"touchMove"|"touchCancel"|"touchEnd",touchPoints:{x:number;y:number;id:number}[])=>
      cdp.send("Input.dispatchTouchEvent",{type,touchPoints});

    async function verify(owner:string,scroller:Locator,surfaces:Locator,dir:1|-1){
      await expect.poll(()=>scroller.evaluate(el=>el.scrollHeight-el.clientHeight)).toBeGreaterThan(45);
      const baseURL=page.url();
      // Keep the entire trusted finger path in the actual unobscured content,
      // and use a rendered message/row rather than a synthetic scroll event.
      const point=await surfaces.evaluateAll((list,{dir,scroller})=>{
        const area=document.querySelector(scroller)?.getBoundingClientRect();
        if(!area)return null;
        const top=Math.max(area.top,0)+8,bottom=Math.min(area.bottom,innerHeight)-8;
        for(const el of list){
          const rect=el.getBoundingClientRect();
          const x=Math.round(rect.left+rect.width*.5),y=Math.round(rect.top+rect.height*.5);
          const hit=document.elementFromPoint(x,y);
          if(y>=top&&y<=bottom&&y+dir*60>=top&&y+dir*60<=bottom&&
            hit&&el.contains(hit)&&!hit.closest("button,summary,input,textarea,.native-anchored-menu"))return {x,y,id:1};
        }
        return null;
      },{dir,scroller:owner==="inbox"?"#school-content":".comms-message-area"});
      expect(point,"visible authorized gesture owner with 60px headroom").not.toBeNull();
      const initial=await scroller.evaluate(el=>el.scrollTop);
      await page.evaluate(()=>{
        const entries:Observation[]=[];
        const listen=new AbortController();
        const add=(e:PointerEvent)=>entries.push({kind:e.type,time:performance.now(),
          y:e.clientY,trusted:e.isTrusted,primary:e.isPrimary});
        for(const kind of ["pointerdown","pointermove","pointercancel","pointerup"])
          document.addEventListener(kind,add as EventListener,{capture:true,signal:listen.signal});
        let previous=!!document.querySelector(".native-anchored-menu");
        const observer=new MutationObserver(()=>{
          const visible=!!document.querySelector(".native-anchored-menu");
          if(visible&&!previous)entries.push({kind:"menu-open",time:performance.now()});
          previous=visible;
        });
        observer.observe(document.body,{childList:true,subtree:true});
        Reflect.set(window,"__qaVerticalHold",{entries,close:()=>{listen.abort();observer.disconnect();}});
      });
      const trace=()=>page.evaluate(()=>Reflect.get(window,"__qaVerticalHold")?.entries as Observation[]);
      const noAction=async()=>{
        await expect(page.locator(".native-anchored-menu,.comms-reply-draft")).toHaveCount(0);
        await expect(page).toHaveURL(baseURL);
        expect(writes).toBe(0);
      };
      let active=false;
      try{
        await touch("touchStart",[point!]);active=true;
        for(const dy of [12,25,42,60]){
          await touch("touchMove",[{...point!,y:point!.y+dir*dy}]);
          await page.waitForTimeout(20);
        }
        await expect.poll(async()=>dir*(initial-await scroller.evaluate(el=>el.scrollTop))).toBeGreaterThan(15);
        await page.waitForTimeout(480);
        await noAction();
        await touch("touchEnd",[]);active=false;
        await noAction();
        const events=await trace();
        const down=events.find(e=>e.kind==="pointerdown"&&e.trusted&&e.primary);
        expect(down).toBeTruthy();
        const interrupted=events.find(e=>e.trusted&&(e.kind==="pointercancel"||(e.kind==="pointermove"&&Math.abs((e.y??0)-(down!.y??0))>10)));
        expect(interrupted).toBeTruthy();
        expect(interrupted!.time-down!.time).toBeLessThan(450);
        expect(events.filter(e=>e.kind==="menu-open")).toEqual([]);
        observations.push({owner,scrollDelta:await scroller.evaluate(el=>el.scrollTop)-initial,
          pointerEvents:events.map(({kind,time,trusted})=>({kind,millis:Math.round(time-down!.time),trusted})),
          threadWrites:writes});
      }finally{
        if(active)await touch("touchCancel",[]);
        await page.evaluate(()=>Reflect.get(window,"__qaVerticalHold")?.close());
      }
    }

    await page.goto("/de/school/messages");
    await expect(page.locator(".school-shell")).toHaveAttribute("data-platform","android");
    const target=page.locator(".inbox-panel .comms-thread-row").filter({hasText:texts.at(-1)!});
    await expect(target).toBeVisible();
    await target.scrollIntoViewIfNeeded();
    await verify("inbox",page.locator("#school-content"),target,-1);
    const href=await target.getAttribute("href");
    expect(href).toBeTruthy();
    const destination=new URL(href!,localOrigin);
    expect(destination.origin).toBe(localOrigin);
    expect(destination.pathname).toBe("/de/school/messages");
    expect(destination.searchParams.get("thread")).toBe(id);
    await page.goto(destination.href);
    const bubbles=page.locator(".comms-gesture-message").filter({hasText:"QA synthetic scroll message number"});
    await expect(bubbles.last()).toBeVisible();
    const area=page.locator(".comms-message-area");
    await expect.poll(()=>area.evaluate(el=>el.scrollTop)).toBeGreaterThan(35);
    await verify("conversation",area,bubbles,1);
    expect(await read()).toEqual(before);
    await mkdir("qa-artifacts/ui-manifests",{recursive:true});
    await writeFile("qa-artifacts/ui-manifests/comms-vertical-wa.json",JSON.stringify({caseId:"UI-T11-03",profile:"WA",locale:"de",observations}));
  }finally{await school.close();}
});

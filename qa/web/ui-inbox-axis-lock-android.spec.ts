import {randomUUID} from "node:crypto";
import {writeFileSync} from "node:fs";
import {expect,test} from "@playwright/test";
import {directoryEntrySchema} from "../../packages/contracts/src/account";
import {threadReceipt} from "../../packages/contracts/src/comms/threads";
import {setUpCalendar} from "../fixtures/calendar";
import {schoolFixtures} from "../fixtures/school";
import {fixtureApi} from "../support/api";
import {browserOptionsFor} from "../support/editor-platform";
import {localOrigin,performanceProduction} from "../support/target";
import {activateHostedWindow,hostedChromiumFocus} from "../support/hosted-x11-focus";

// Real Chromium touch and scrolling on the WA adapter. The shorter viewport
// makes an isolated, populated Inbox scrollable without CSS or DOM changes.
test.use({...browserOptionsFor("android"),viewport:{width:390,height:420},serviceWorkers:"block"});

type Observation={type:string;x:number;y:number;primary:boolean;trusted:boolean;row:boolean};
const focusOnly=process.env.QA_V3_INBOX_TRUSTED_BLUR_ONLY==="1";
const osFocus=process.env.QA_V3_INBOX_OS_FOCUS==="1";
if(osFocus&&!focusOnly)throw Error("Hosted X11 focus is only available for the exact blur-only probe");
const title=focusOnly
  ?"UI-T08-09 WA headed Inbox cancels an active drag on real browser focus loss"
  :"UI-T08-09 WA authenticated Inbox locks its axis, yields to native scroll and cancels without mutation";

test(title,async({page:playwrightPage,context:playwrightContext,browserName},info)=>{
  test.skip(browserName!=="chromium","Requires actual Chromium CDP touch; this does not cover WebKit or installed Android.");
  test.setTimeout(100_000);
  const school=schoolFixtures();
  const observed:Observation[]=[];
  let hosted:Awaited<ReturnType<typeof hostedChromiumFocus>>|undefined;
  let focusProvenance:{input:"x11";originWindow:string;controlWindow:string}|undefined;
  try{
    if(osFocus)hosted=await hostedChromiumFocus(browserOptionsFor("android").userAgent!,{width:390,height:420},localOrigin);
    const page=hosted?.page??playwrightPage,context=hosted?.context??playwrightContext;
    const cdp=hosted?.cdp??await context.newCDPSession(page);
    await school.seed();
    const admin=await school.bearer("admin","admin");
    await setUpCalendar(school,admin);
    const token=await school.bearer("guardian-de","guardian");
    const auth={token,persona:"guardian" as const};
    const directory=directoryEntrySchema.array().parse((await fixtureApi(school,"/directory?limit=100",auth)).payload.data);
    const office=directory.find(item=>item.target.kind==="office");
    const teacher=directory.find(item=>item.target.kind==="person"&&item.displayName==="يوسف عبد الرحمن محمود");
    expect(office,"known authorized school office").toBeTruthy();
    expect(teacher,"known authorized assigned teacher").toBeTruthy();
    const previews:string[]=[],ids:string[]=[];
    const choices=[teacher!,office!];
    for(const entry of choices){
      const {threadId}=threadReceipt.parse((await fixtureApi(school,"/threads",{
        ...auth,method:"POST",key:randomUUID(),body:{target:entry.target},status:[200,201],
      })).payload.data);
      const clientMessageId=randomUUID(),body="Synthetische Inbox-Achsensperre "+clientMessageId.slice(0,8);
      await fixtureApi(school,"/threads/"+threadId+"/messages",{
        ...auth,method:"POST",key:clientMessageId,body:{clientMessageId,body},status:201,
      });
      previews.push(body);ids.push(threadId);
    }
    expect(new Set(ids).size).toBe(2);

    await context.addCookies([{
      name:performanceProduction?"__Host-madrasty-session":"madrasty-session",value:token,
      url:localOrigin,httpOnly:true,secure:performanceProduction,sameSite:"Lax",
    },{name:"madrasty-ui-locale",value:"de",url:localOrigin}]);
    const writes:string[]=[];
    context.on("request",request=>{
      const url=new URL(request.url()),method=request.method();
      if(url.origin===localOrigin&&/^\/api\/v1\/threads(?:\/|$)/.test(url.pathname)&&method!=="GET"&&method!=="HEAD"){
        writes.push(method+" "+url.pathname);
      }
    });
    const read=page.waitForResponse(response=>{
      const url=new URL(response.url());
      return url.origin===localOrigin&&url.pathname==="/api/v1/threads"&&response.request().method()==="GET";
    });
    const response=await page.goto(localOrigin+"/de/school/messages");
    expect(response?.status()).toBe(200);
    const threads=await read;
    expect(threads.ok()).toBe(true);
    expect((await threads.json()).data.map((thread:{id:string})=>thread.id)).toEqual(expect.arrayContaining(ids));
    await expect(page.locator(".school-shell")).toHaveAttribute("data-platform","android");
    const scroll=page.locator("#school-content");
    const row=page.locator(".inbox-panel .comms-swipe-row").filter({hasText:previews[1]});
    const foreground=row.locator(".comms-row-main");
    await expect(row).toBeVisible();
    await expect(row).toHaveCSS("touch-action","pan-y pinch-zoom");
    await expect.poll(()=>scroll.evaluate(el=>el.scrollHeight-el.clientHeight)).toBeGreaterThan(45);
    await row.scrollIntoViewIfNeeded();
    const box=(await row.boundingBox())!,bounds=(await scroll.boundingBox())!;
    const start={x:Math.round(box.x+box.width*.48),y:Math.round(box.y+box.height*.62)};
    expect(start.y).toBeGreaterThan(bounds.y+80);
    expect(await row.evaluate((el,p)=>el.contains(document.elementFromPoint(p.x,p.y)),start)).toBe(true);
    const initial=await scroll.evaluate(el=>el.scrollTop);
    expect(await scroll.evaluate(el=>el.scrollHeight-el.clientHeight-el.scrollTop)).toBeGreaterThan(30);

    await page.exposeFunction("recordInboxAxisObservation",(o:Observation)=>observed.push(o));
    await page.evaluate(()=>{
      const report=(event:Event)=>{
        const pointer=event instanceof PointerEvent?event:null;
        const target=event.target;
        const record=(window as Window&{recordInboxAxisObservation?:(o:Observation)=>void}).recordInboxAxisObservation;
        if(!record)throw Error("Missing isolated pointer observation binding");
        record({type:event.type,x:pointer?.clientX??0,y:pointer?.clientY??0,primary:pointer?.isPrimary??false,
          trusted:event.isTrusted,row:target instanceof Element&&!!target.closest(".comms-swipe-row")});
      };
      for(const type of ["pointerdown","pointermove","pointercancel"]){document.addEventListener(type,report,{capture:true,passive:true});}
      window.addEventListener("blur",report);
    });
    const point=(dx=0,dy=0,id=1)=>({x:start.x-dx,y:start.y+dy,id});
    const begin=()=>cdp.send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[point()]});
    const move=(dx:number,dy=0)=>cdp.send("Input.dispatchTouchEvent",{type:"touchMove",touchPoints:[point(dx,dy)]});
    const end=(type:"touchCancel"|"touchEnd"="touchCancel")=>cdp.send("Input.dispatchTouchEvent",{type,touchPoints:[]});
    const moved=async(dx:number,dy=0)=>{
      const from=observed.length;
      await move(dx,dy);
      await expect.poll(()=>observed.slice(from).some(o=>o.type==="pointermove"&&o.trusted&&o.primary&&o.row&&o.x===start.x-dx&&o.y===start.y+dy)).toBe(true);
    };
    const offset=()=>foreground.evaluate(el=>new DOMMatrixReadOnly(getComputedStyle(el).transform).m41);
    const neutral=async()=>{
      await expect(row).not.toHaveAttribute("data-dragging","true");
      await expect(row).not.toHaveAttribute("data-swipe-open","true");
      await expect.poll(offset).toBe(0);
      expect(writes).toEqual([]);
    };
    if(!focusOnly)await test.step("trusted 9 px waits, 10 px locks, and touchcancel rolls back",async()=>{
      await begin();
      await moved(9);
      await neutral();
      await moved(10);
      await expect(row).toHaveAttribute("data-dragging","true");
      await expect.poll(offset).toBe(-10);
      const from=observed.length;
      await end();
      await expect.poll(()=>observed.slice(from).some(o=>o.type==="pointercancel"&&o.trusted&&o.primary)).toBe(true);
      await neutral();
    });
    if(!focusOnly)await test.step("diagonal waits below 1.5 and locks at equality; a genuine second finger cancels",async()=>{
      await begin();
      await moved(14,10);
      await neutral();
      await moved(15,10);
      await expect(row).toHaveAttribute("data-dragging","true");
      await expect.poll(offset).toBe(-15);
      const from=observed.length;
      await cdp.send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[point(15,10),point(0,20,2)]});
      await expect.poll(()=>observed.slice(from).some(o=>o.type==="pointerdown"&&o.trusted&&!o.primary)).toBe(true);
      await neutral();
      await end("touchEnd");
      await neutral();
      expect(await scroll.evaluate(el=>el.scrollTop)).toBe(initial);
    });
    if(!focusOnly)await test.step("native vertical pan owns the scroller and later horizontal travel cannot re-arm the row",async()=>{
      await begin();
      await move(10,-15);
      await neutral();
      for(const dy of [-34,-52,-75])await move(10,dy);
      await expect.poll(()=>scroll.evaluate(el=>el.scrollTop)).toBeGreaterThan(initial+15);
      await move(72,-75);
      await neutral();
      await end("touchEnd");
      await neutral();
      await expect(page).toHaveURL(/\/de\/school\/messages$/);
      await expect(page.getByRole("status",{name:"Aktualisieren"})).toHaveCount(0);
    });

    // A real tab focus transition is not available in all headless builds.
    // Log the trusted event outcome instead of dispatching a synthetic blur
    // or counting unavailable focus interruption as passing evidence.
    await test.step("genuine tab focus interruption when provided by Chromium",async()=>{
      await row.scrollIntoViewIfNeeded();
      const newBox=(await row.boundingBox())!;
      start.x=Math.round(newBox.x+newBox.width*.48);
      start.y=Math.round(newBox.y+newBox.height*.62);
      expect(await row.evaluate((el,p)=>el.contains(document.elementFromPoint(p.x,p.y)),start)).toBe(true);
      if(hosted){
        const id=randomUUID().replaceAll("-","").slice(0,12);
        const originLabel="QA-Inbox-"+id,controlLabel="QA-Control-"+id;
        await page.evaluate(label=>{document.title=label;},originLabel);
        const other=await hosted.control(controlLabel);
        try{
          // Restore content-tab activation before the active pointer exists;
          // during the hold only native X11 focus changes are permitted.
          await page.bringToFront();
          const originWindow=await activateHostedWindow(originLabel);
          await expect.poll(()=>page.evaluate(()=>document.hasFocus())).toBe(true);
          await expect.poll(()=>other.evaluate(()=>document.hasFocus())).toBe(false);
          await begin();
          try{
            await moved(32);
            await expect(row).toHaveAttribute("data-dragging","true");
            const from=observed.length;
            const controlWindow=await activateHostedWindow(controlLabel);
            expect(controlWindow).not.toBe(originWindow);
            focusProvenance={input:"x11",originWindow,controlWindow};
            await expect.poll(()=>other.evaluate(()=>document.hasFocus())).toBe(true);
            await expect.poll(()=>page.evaluate(()=>document.hasFocus())).toBe(false);
            await expect.poll(()=>observed.slice(from).some(o=>o.type==="blur"&&o.trusted)).toBe(true);
            // Do not release input first: the trusted OS focus change must
            // have cleared the actual active drag with no committed action.
            await neutral();
          }finally{await activateHostedWindow(originLabel);await end();}
          await neutral();
        }finally{await other.close();}
        return;
      }
      await page.bringToFront();
      if(focusOnly)await expect.poll(()=>page.evaluate(()=>document.hasFocus())).toBe(true);
      await begin();
      await moved(32);
      await expect(row).toHaveAttribute("data-dragging","true");
      const from=observed.length,newPage=await context.newPage();
      try{
        await newPage.bringToFront();
        if(focusOnly)await expect.poll(()=>page.evaluate(()=>!document.hasFocus()),{timeout:8000}).toBe(true);
        const actualLoss=await page.evaluate(()=>!document.hasFocus());
        if(actualLoss){
          await expect.poll(()=>observed.slice(from).some(o=>o.type==="blur"&&o.trusted)).toBe(true);
          await neutral();
        }else info.annotations.push({type:"not-verified",description:"Headless tab switch did not remove document focus; trusted WA blur not verified."});
      }finally{await newPage.close();await page.bringToFront();await end();}
      await neutral();
    });
    await expect(row.getByRole("button",{name:"Chat-Aktionen",exact:true})).toBeVisible();
    expect(writes).toEqual([]);
  }finally{
    const trace=info.outputPath("trusted-wa-inbox-input.json");
    writeFileSync(trace,JSON.stringify({input:observed,focusProvenance,focusNotVerified:info.annotations.some(a=>a.type==="not-verified")},null,2));
    await info.attach("trusted-wa-inbox-input",{path:trace,contentType:"application/json"});
    try{await hosted?.close();}finally{await school.close();}
  }
});

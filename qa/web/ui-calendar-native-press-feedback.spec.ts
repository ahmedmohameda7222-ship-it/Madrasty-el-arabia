import {mkdir,writeFile} from "node:fs/promises";
import {expect,test,type Locator} from "@playwright/test";
import {setUpCalendar} from "../fixtures/calendar";
import {schoolClock} from "../fixtures/clock";
import {schoolFixtures} from "../fixtures/school";
import {fixtureApi} from "../support/api";
import {browserOptionsFor} from "../support/editor-platform";
import {localOrigin,performanceProduction} from "../support/target";

test.use({...browserOptionsFor("android"),reducedMotion:"no-preference",serviceWorkers:"block"});
type InputMark={type:string;who:string;stamp:number;trusted:boolean;pointer:string};
type Frame={stamp:number;scale:number;active:boolean;duration:number;outerWidth:number;outerHeight:number};

test("UI-T08-04 actual Calendar shared Save press paints promptly, cancels and lets the next action through",async({page,context,browserName})=>{
  test.skip(browserName!=="chromium","This is the actual Android Web Chromium CDP touch path only.");
  test.setTimeout(75_000);
  const school=schoolFixtures();
  const observations:unknown[]=[];
  const record=(phase:string,sample:{inputs:InputMark[];frames:Frame[]})=>{
    const minimum=sample.frames.reduce<Frame|undefined>((min,frame)=>!min||frame.scale<min.scale?frame:min,undefined);
    observations.push({phase,inputs:sample.inputs.slice(0,20),frameCount:sample.frames.length,
      firstFrames:sample.frames.slice(0,10),lastFrame:sample.frames.at(-1),minimum});
  };
  const writes:string[]=[];
  const cdp=await context.newCDPSession(page);
  try{
    await school.seed();
    const admin=await school.bearer("admin","admin");
    const {year}=await setUpCalendar(school,admin);
    const auth={token:admin,persona:"admin" as const};
    const dayPath=`/school/years/${year.id}/days`;
    const before=(await fixtureApi(school,dayPath,auth)).payload.data;
    const prefix=performanceProduction?"__Host-":"";
    const cookie={url:localOrigin,secure:performanceProduction,sameSite:"Lax" as const};
    await context.addCookies([
      {...cookie,name:prefix+"madrasty-session",value:admin,httpOnly:true},
      {...cookie,name:prefix+"madrasty-csrf",value:"a".repeat(64)},
      {...cookie,name:"madrasty-ui-locale",value:"de"},
    ]);
    await context.route(url=>url.origin===localOrigin&&url.pathname.startsWith("/api/v1/school/"),async route=>{
      const request=route.request(),method=request.method();
      if(["GET","HEAD","OPTIONS"].includes(method))return await route.continue();
      writes.push(method+" "+new URL(request.url()).pathname);
      await route.abort();
    });
    const path="/de/school/more/calendar";
    expect((await page.goto(path))?.status()).toBe(200);
    await expect(page.locator(".school-shell")).toHaveAttribute("data-platform","android");
    const date=new Intl.DateTimeFormat("de-DE",{day:"numeric",month:"long",year:"numeric",timeZone:"UTC"})
      .format(new Date(schoolClock.day+"T12:00:00Z"));
    await page.getByRole("button",{name:new RegExp("^"+date.replace(/[.*+?^${}()|[\]\\]/g,"\\$&"))}).tap();
    const reason=page.getByRole("textbox",{name:"Grund / Notiz",exact:true});
    const save=page.getByRole("button",{name:"Änderung speichern",exact:true});
    const dayChoices=page.getByRole("group",{name:"Was soll an diesem Tag gelten?",exact:true});
    const free=dayChoices.getByRole("button",{name:/Unterricht fällt aus$/});
    const teaching=dayChoices.getByRole("button",{name:/Unterricht findet statt$/});
    await expect(reason).toBeVisible();
    await expect(save).toHaveClass(/\bnative-button\b/);
    await expect(save).toBeDisabled();
    await expect(free).toHaveAttribute("aria-pressed","false");
    const point=async(locator:Locator)=>{
      await locator.scrollIntoViewIfNeeded();
      const bounds=(await locator.boundingBox())!;
      const p={x:Math.round(bounds.x+bounds.width/2),y:Math.round(bounds.y+bounds.height/2),id:1};
      expect(await locator.evaluate((el,p)=>el.contains(document.elementFromPoint(p.x,p.y)),p)).toBe(true);
      return p;
    };
    const positionPair=async(first:Locator,second:Locator)=>{
      // Scrolling to the adjacent control may move the first in a compact
      // viewport; remeasure and hit-test both on the same displayed screen.
      await second.scrollIntoViewIfNeeded();
      const a=await point(first),b=(await second.boundingBox())!;
      const pointB={x:Math.round(b.x+b.width/2),y:Math.round(b.y+b.height/2),id:1};
      expect(await second.evaluate((el,p)=>el.contains(document.elementFromPoint(p.x,p.y)),pointB)).toBe(true);
      return [a,pointB] as const;
    };
    const send=(type:"touchStart"|"touchEnd"|"touchCancel",p?:{x:number;y:number;id:number})=>
      cdp.send("Input.dispatchTouchEvent",{type,touchPoints:p?[p]:[]});
    const trace=()=>save.evaluate(el=>Reflect.get(el,"__qaPressTrace")?.snapshot() as {inputs:InputMark[];frames:Frame[]});
    const stop=()=>save.evaluate(el=>Reflect.get(el,"__qaPressTrace")?.stop());
    const start=()=>save.evaluate(el=>{
      Reflect.get(el,"__qaPressTrace")?.stop();
      const form=el.closest("form"),label=el.querySelector(":scope > span:last-child");
      if(!form||!label)throw Error("actual shared Calendar button label not found");
      const inputs:InputMark[]=[],frames:Frame[]=[];
      const listeners=new AbortController();
      function capture(event:Event){
        if(!(event instanceof PointerEvent))return;
        const who=event.target instanceof Element?event.target.closest("button"):null;
        inputs.push({type:event.type,who:who===el?"save":who?.textContent?.trim()??"",stamp:performance.now(),
          trusted:event.isTrusted,pointer:event.pointerType});
      }
      for(const type of ["pointerdown","pointerup","pointercancel"])form!.addEventListener(type,capture,{capture:true,signal:listeners.signal});
      let id=0;
      const frame=()=>{
        if(frames.length>=240)return;
        const style=getComputedStyle(label!),b=el.getBoundingClientRect();
        frames.push({stamp:performance.now(),scale:new DOMMatrixReadOnly(style.transform).a,
          active:el.matches(":active"),duration:parseFloat(style.transitionDuration)*1000,outerWidth:b.width,outerHeight:b.height});
        id=requestAnimationFrame(frame);
      };
      frame();
      Reflect.set(el,"__qaPressTrace",{snapshot:()=>({inputs:[...inputs],frames:[...frames]}),
        stop:()=>{listeners.abort();cancelAnimationFrame(id);}});
    });

    await test.step("disabled button does not animate or submit under real input",async()=>{
      const p=await point(save);
      await start();
      await send("touchStart",p);
      try{
        await page.waitForTimeout(170);
        const sample=await trace();
        expect(sample.frames.length).toBeGreaterThan(2);
        expect(sample.frames.every(frame=>Math.abs(frame.scale-1)<.001)).toBe(true);
        record("disabled",sample);
      }finally{await send("touchEnd");await stop();}
      await expect(save).toBeDisabled();
      expect(writes).toEqual([]);
    });

    const draft="Synthetischer QA-Entwurf ohne Speichern";
    await reason.fill(draft);
    await reason.blur();
    await expect(save).toBeEnabled();

    await test.step("trust-measured native shared press paints by 100 ms; cancel does not block the next action",async()=>{
      const [a,b]=await positionPair(save,free);
      await start();
      await send("touchStart",a);
      try{
        // The computed, painted transform is the acceptance signal.
        // Chromium has returned false from el.matches(":active") while
        // applying the active selector; keep that bit only as diagnostics.
        await expect.poll(async()=>(await trace()).frames.some(frame=>Math.abs(frame.scale-.98)<.0008),
          {message:"while the real WA contact is held, the label must reach the frozen .98 scale"}).toBe(true);
        const held=await trace();
        const down=held.inputs.find(event=>event.type==="pointerdown"&&event.who==="save");
        expect(down?.trusted).toBe(true);
        expect(down?.pointer).toBe("touch");
        const first=held.frames.find(frame=>frame.stamp>=down!.stamp&&frame.scale<.999);
        expect(first,"a visible transform was sampled while actually active").toBeTruthy();
        expect(first!.stamp-down!.stamp).toBeLessThanOrEqual(100);
        expect(first!.duration).toBe(90);
        const initially=held.frames[0]!;
        expect(Math.abs(first!.outerWidth-initially.outerWidth)).toBeLessThanOrEqual(1);
        expect(Math.abs(first!.outerHeight-initially.outerHeight)).toBeLessThanOrEqual(1);
      }catch(error){
        record("normal-held-failed",await trace());
        throw error;
      }finally{await send("touchCancel");}
      // Issue the independent second interaction immediately, not after
      // waiting for the first control's 140 ms release animation to finish.
      await send("touchStart",b);
      await send("touchEnd");
      await expect(free).toHaveAttribute("aria-pressed","true");
      await expect(reason).toHaveValue(draft);
      const handoff=await trace();
      const cancel=handoff.inputs.find(event=>event.type==="pointercancel"&&event.who==="save");
      const next=handoff.inputs.find(event=>event.type==="pointerdown"&&event.who.includes("Unterricht fällt aus"));
      expect(cancel?.trusted).toBe(true);
      expect(next?.trusted).toBe(true);
      expect(next!.stamp-cancel!.stamp).toBeLessThanOrEqual(140);
      await expect.poll(async()=>(await trace()).frames.some(frame=>frame.stamp>=cancel!.stamp&&frame.duration===140)).toBe(true);
      await expect.poll(async()=>(await trace()).frames.at(-1)?.scale).toBe(1);
      record("normal-cancel-and-next",await trace());
      await stop();
      expect(writes).toEqual([]);
    });

    await test.step("reduced motion avoids scale without suppressing real button input",async()=>{
      await page.emulateMedia({reducedMotion:"reduce"});
      const [a,b]=await positionPair(save,teaching);
      await start();
      await send("touchStart",a);
      try{
        await page.waitForTimeout(140);
        const sample=await trace();
        const down=sample.inputs.find(event=>event.type==="pointerdown"&&event.who==="save"&&event.trusted);
        expect(down?.pointer).toBe("touch");
        const frames=sample.frames.filter(frame=>frame.stamp>=down!.stamp);
        expect(frames.length).toBeGreaterThan(2);
        expect(frames.every(frame=>frame.scale===1&&frame.duration===0)).toBe(true);
      }catch(error){
        record("reduced-held-failed",await trace());
        throw error;
      }finally{await send("touchCancel");}
      await send("touchStart",b);
      await send("touchEnd");
      await expect(teaching).toHaveAttribute("aria-pressed","true");
      await expect(reason).toHaveValue(draft);
      record("reduced-cancel-and-next",await trace());
      await stop();
    });

    await expect(page).toHaveURL(new URL(path,localOrigin).href);
    expect(writes).toEqual([]);
    expect((await fixtureApi(school,dayPath,auth)).payload.data).toEqual(before);
  }finally{
    try{
      const evidence=JSON.stringify({candidate:process.env.GITHUB_SHA??null,fixture:school.run,
        adapter:"android",observations,writeAttempts:writes.length});
      if(Buffer.byteLength(evidence)>12*1024)throw Error("Calendar press evidence exceeded its safe bound");
      await mkdir("qa-artifacts/ui-manifests",{recursive:true});
      await writeFile("qa-artifacts/ui-manifests/calendar-native-press-android.json",evidence);
    }finally{await school.close();}
  }
});

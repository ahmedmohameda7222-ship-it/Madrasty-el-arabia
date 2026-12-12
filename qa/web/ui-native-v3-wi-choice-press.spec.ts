import {execFileSync} from "node:child_process";
import {mkdirSync,writeFileSync} from "node:fs";
import {join} from "node:path";
import {expect,test} from "@playwright/test";
import {schoolFixtures} from "../fixtures/school";
import {fixtureApi} from "../support/api";
import {browserOptionsFor} from "../support/editor-platform";
import {localOrigin,performanceProduction} from "../support/target";

type PressSample={
  feedbackMs:number; clickToVisibleMs:number; frameGapsMs:number[]; anchorShiftPx:number;
  focusKept:boolean; visibleStall:boolean; addedRequests:number; duplicateReads:number; writes:number;
  trustedTouch:boolean; trustedClick:boolean; sameDocument:boolean;
};
type Probe={
  down:number|null; click:number|null; visible:number|null; gaps:number[];
  pointerTouch:boolean; touchStart:boolean; touchEnd:boolean; trustedClick:boolean; done:boolean; timeOrigin:number;
};
const exactBase="1821d9f47fffa7729badf8465ed875225d442163";
const warmupsRequired=3,samplesRequired=20;
const title="CR-10 WI trusted touch opens the actual Guardian child choice without moving authorized scope";

if(process.env.QA_V3_WI_CHOICE_PRESS==="1")test(title,async({browser,browserName})=>{
  test.setTimeout(180_000);
  expect(performanceProduction,"this measures the compiled application").toBe(true);
  expect(browserName).toBe("webkit");
  const destination=process.env.QA_WI_CHOICE_REPORT_DIR;
  expect(Boolean(destination),"bounded diagnostic artifact directory supplied by the runner").toBe(true);
  const sha=execFileSync("git",["rev-parse","HEAD"],{encoding:"utf8"}).trim();
  const os=execFileSync("uname",["-srm"],{encoding:"utf8"}).trim();
  const preset=browserOptionsFor("ios");
  const context=await browser.newContext({...preset,isMobile:true,serviceWorkers:"block",reducedMotion:"no-preference",
    colorScheme:"light",locale:"ar-EG",baseURL:localOrigin});
  const fixture=schoolFixtures(),samples:PressSample[]=[];
  let warmups=0,refreshIntervalMs:number|null=null,loaded=0,reportedTouchPoints:number|null=null;
  try{
    const ids=await fixture.seed();
    const token=await fixture.bearer("guardian-ar","guardian");
    const asserted=(await fixtureApi(fixture,"/me/children?limit=100",{token,persona:"guardian"})).payload.data as {id:string;displayName:string}[];
    expect(asserted.map(row=>row.id).sort()).toEqual([ids.ahmed,ids.omar].sort());
    await context.addCookies([{name:"__Host-madrasty-session",value:token,url:localOrigin,httpOnly:true,secure:true,sameSite:"Lax"}]);
    const page=await context.newPage();
    await page.goto("/ar/school/children");
    if(sha!==exactBase)await expect(page.locator(".school-shell")).toHaveAttribute("data-platform","ios");
    await expect(page.locator("html")).toHaveAttribute("dir","rtl");
    expect(page.viewportSize()).toEqual({width:390,height:844});
    const pointer=await page.evaluate(()=>({
      coarse:matchMedia("(pointer:coarse)").matches,reportedTouchPoints:navigator.maxTouchPoints,
    }));
    expect(pointer.coarse).toBe(true);
    // Headless WPE can report zero hardware touch points while Playwright
    // produces actual trusted touch input for a coarse virtual viewport.
    // The test separately requires browser-authenticated events per sample.
    reportedTouchPoints=pointer.reportedTouchPoints;
    const trigger=page.locator(".guardian-child-trigger"),popup=page.locator(".guardian-child-options");
    const choices=popup.locator(".guardian-child-choice");
    await expect(trigger).toBeEnabled();
    await expect(trigger).toBeVisible();
    const original=await trigger.locator("bdi").innerText();
    expect(asserted.map(row=>row.displayName)).toContain(original);
    const selectedChoice=popup.locator('.guardian-child-choice[aria-pressed="true"]');
    const origin=await page.evaluate(()=>performance.timeOrigin);
    const initialURL=page.url();
    let measuring=false,addedRequests=0,writes=0;
    const seen=new Map<string,number>();
    page.on("request",request=>{
      if(!measuring)return;
      const url=new URL(request.url());
      if(url.origin!==localOrigin||!(url.pathname.startsWith("/api/v1/")||request.headers().rsc==="1"))return;
      addedRequests++;
      if(request.method()!=="GET")writes++;
      else{
        const key=url.pathname+url.search;
        seen.set(key,(seen.get(key)??0)+1);
      }
    });
    refreshIntervalMs=await page.evaluate(()=>new Promise<number>(resolve=>{
      let previous=0;
      const gaps:number[]=[];
      const tick=(now:number)=>{
        if(previous)gaps.push(now-previous);
        previous=now;
        if(gaps.length===30)resolve([...gaps].sort((a,b)=>a-b)[14]);
        else requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    }));
    expect(refreshIntervalMs).toBeGreaterThan(1);

    for(let i=0;i<warmupsRequired+samplesRequired;i++){
      await expect(trigger).toHaveAttribute("aria-expanded","false");
      await expect(popup).toHaveCount(0);
      await trigger.scrollIntoViewIfNeeded();
      const anchors=()=>trigger.evaluate(el=>{
        const shell=el.closest("main");
        if(!shell)throw Error("actual scroll owner missing");
        return {main:shell.scrollTop,document:window.scrollY,top:el.getBoundingClientRect().top};
      });
      const before=await anchors();
      await trigger.evaluate(el=>{
        const state:Probe={down:null,click:null,visible:null,gaps:[],pointerTouch:false,touchStart:false,touchEnd:false,
          trustedClick:false,done:false,timeOrigin:performance.timeOrigin};
        Reflect.set(window,"__qaWIChoice",state);
        el.addEventListener("pointerdown",event=>{
          if(event.isTrusted&&event instanceof PointerEvent&&event.pointerType==="touch"){
            state.pointerTouch=true;
            state.down??=performance.now();
          }
        },{capture:true,once:true,passive:true});
        el.addEventListener("touchstart",event=>{
          if(event.isTrusted&&event instanceof TouchEvent){
            state.touchStart=true;
            state.down??=performance.now();
          }
        },{capture:true,once:true,passive:true});
        el.addEventListener("touchend",event=>{
          state.touchEnd=event.isTrusted&&event instanceof TouchEvent;
        },{capture:true,once:true,passive:true});
        el.addEventListener("click",event=>{
          state.click=performance.now();
          state.trustedClick=event.isTrusted;
          let last=0;
          const frame=(now:number)=>{
            if(last)state.gaps.push(now-last);
            if(state.visible===null&&el.getAttribute("aria-expanded")==="true"){
              const open=el.parentElement?.querySelector(".guardian-child-options");
              const box=open?.getBoundingClientRect();
              if(open&&box&&box.width>0&&box.height>0&&box.top<window.innerHeight&&box.bottom>0&&
                 getComputedStyle(open).visibility==="visible"&&Number(getComputedStyle(open).opacity)>0)
                state.visible=performance.now();
            }
            last=now;
            if(state.gaps.length===12)state.done=true;
            else requestAnimationFrame(frame);
          };
          requestAnimationFrame(frame);
        },{once:true,capture:true});
      });
      seen.clear();addedRequests=0;writes=0;measuring=true;
      await trigger.tap();
      await page.waitForFunction(()=>Reflect.get(window,"__qaWIChoice")?.done===true,undefined,{timeout:10_000});
      const proof=await page.evaluate(()=>Reflect.get(window,"__qaWIChoice") as Probe);
      const trustedTouch=proof.pointerTouch&&proof.touchStart&&proof.touchEnd;
      expect(trustedTouch,"WebKit must report trusted pointer-touch and touchstart/end, not a mouse or DOM event").toBe(true);
      expect(proof.trustedClick).toBe(true);
      expect([proof.down,proof.click,proof.visible].every(x=>typeof x==="number")).toBe(true);
      expect(proof.down!).toBeLessThanOrEqual(proof.click!);
      expect(proof.click!).toBeLessThanOrEqual(proof.visible!);
      expect(proof.timeOrigin).toBe(origin);
      await expect(popup).toBeVisible();
      await expect(choices).toHaveCount(2);
      expect((await choices.locator("bdi").allTextContents()).sort()).toEqual(asserted.map(row=>row.displayName).sort());
      loaded=await choices.count();
      await expect(selectedChoice).toHaveCount(1);
      await expect(selectedChoice.locator("bdi")).toHaveText(original);
      // The exact approved Escape/dismiss path exists on both revisions.
      // It proves focus return, but is not included in the opening latency.
      const hadVisibleChoiceFocus=await choices.evaluateAll(options=>options.includes(document.activeElement!));
      await page.keyboard.press("Escape");
      await expect(popup).toHaveCount(0);
      await expect(trigger).toBeFocused();
      const after=await anchors();
      expect(page.url()).toBe(initialURL);
      expect(await page.evaluate(()=>performance.timeOrigin)).toBe(origin);
      await expect(trigger.locator("bdi")).toHaveText(original);
      measuring=false;
      const sample={
        feedbackMs:proof.visible!-proof.down!,clickToVisibleMs:proof.visible!-proof.click!,frameGapsMs:proof.gaps,
        anchorShiftPx:Math.max(Math.abs(before.main-after.main),Math.abs(before.document-after.document),Math.abs(before.top-after.top)),
        focusKept:hadVisibleChoiceFocus&&await trigger.evaluate(el=>document.activeElement===el),
        visibleStall:proof.gaps.some(gap=>gap>=250),addedRequests,writes,
        duplicateReads:[...seen.values()].reduce((sum,n)=>sum+Math.max(0,n-1),0),
        trustedTouch,trustedClick:proof.trustedClick,sameDocument:proof.timeOrigin===origin,
      };
      // Keep every sample; the independent paired verifier determines pass.
      if(i<warmupsRequired)warmups++;
      else samples.push(sample);
    }
    expect(samples).toHaveLength(samplesRequired);
  }finally{
    await context.close();
    if(destination){
      mkdirSync(destination,{recursive:true});
      writeFileSync(join(destination,"wi-choice-press-diagnostic.json"),JSON.stringify({
        phase:"diagnostic-not-paired",sha,loaded,warmups,refreshIntervalMs,reportedTouchPoints,samples,
        environment:{profile:"wi-guardian-child-choice-trusted-press",platform:"webkit",locale:"ar",theme:"light",width:390,height:844,
          os,browserVersion:browser.version(),revisionClass:"production",records:2,latencyProfile:"loopback",
          fixtureShape:"wi-v1: two real authorized guardian children; trusted touchstart to first visible overlay frame; exact same scope and document",
          powerProfile:"default runner"},
      },null,2)+"\n");
    }
    await fixture.close();
  }
});

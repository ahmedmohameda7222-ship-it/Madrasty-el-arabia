import {execFileSync} from "node:child_process";
import {mkdirSync,writeFileSync} from "node:fs";
import {join} from "node:path";
import {expect,test} from "@playwright/test";
import {createDenseRoster,denseRosterRecords} from "../fixtures/dense-roster";
import {schoolFixtures} from "../fixtures/school";
import {localOrigin,performanceProduction} from "../support/target";

type ScopeSample={
  feedbackMs:number;frameGapsMs:number[];anchorShiftPx:number;focusKept:boolean;visibleStall:boolean;
  addedRequests:number;duplicateReads:number;writes:number;
  touchDownToFrameMs?:number;
};
const active=process.env.QA_V3_DENSE_ROSTER==="1";
if(active)test("G5 measures real populated gradebook scroll and retained edit focus on the compiled app",async({browser,browserName})=>{
  test.setTimeout(240_000);
  expect(performanceProduction,"this measures the compiled application").toBe(true);
  expect(browserName).toBe("chromium");
  const destination=process.env.QA_G5_REPORT_DIR;
  expect(Boolean(destination),"bounded diagnostic artifact directory supplied by the runner").toBe(true);
  const os=execFileSync("uname",["-srm"],{encoding:"utf8"}).trim();
  const sha=execFileSync("git",["rev-parse","HEAD"],{encoding:"utf8"}).trim();
  const records=denseRosterRecords;
  const profile=process.env.QA_G5_ROSTER_PROFILE??"compact-wheel";
  expect(["compact-wheel","desktop-web","android-web"]).toContain(profile);
  const desktop=profile==="desktop-web",touch=profile==="android-web";
  const viewportSize=desktop?{width:1280,height:900}:{width:390,height:844};
  const androidAgent="Mozilla/5.0 (Linux; Android 15; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Mobile Safari/537.36";
  const school=schoolFixtures();
  const context=await browser.newContext({baseURL:localOrigin,serviceWorkers:"block",viewport:viewportSize,hasTouch:touch,isMobile:touch,...(touch?{userAgent:androidAgent}:{}),
    colorScheme:"light",reducedMotion:"reduce"});
  const samples:ScopeSample[]=[];
  let warmups=0,refreshIntervalMs:number|null=null,loaded=0;
  try{
    await school.seed();
    const {token,work,pupilNames}=await createDenseRoster(school);
    await context.addCookies([
      {name:"__Host-madrasty-session",value:token,url:localOrigin,httpOnly:true,secure:true,sameSite:"Lax"},
      {name:"madrasty-ui-locale",value:"de",url:localOrigin,secure:true,sameSite:"Lax"},
    ]);
    const page=await context.newPage();
    await page.goto("/de/school/more/grading");
    if(desktop){
      expect(page.viewportSize()).toEqual({width:1280,height:900});
      expect(await page.evaluate(()=>matchMedia("(pointer:fine)").matches&&navigator.maxTouchPoints===0)).toBe(true);
      // The pinned baseline predates the adapter marker. It receives the
      // identical actual desktop browser profile, not a forged DOM marker.
      if(sha!=="1821d9f47fffa7729badf8465ed875225d442163")
        await expect(page.locator(".school-shell")).toHaveAttribute("data-platform","web");
    }else if(touch){
      expect(page.viewportSize()).toEqual({width:390,height:844});
      expect(await page.evaluate(()=>matchMedia("(pointer:coarse)").matches&&navigator.maxTouchPoints>0)).toBe(true);
      if(sha!=="1821d9f47fffa7729badf8465ed875225d442163")
        await expect(page.locator(".school-shell")).toHaveAttribute("data-platform","android");
    }
    await page.getByRole("button",{name:new RegExp(work.title)}).click();
    const fields=page.getByRole("textbox",{name:/Punkte von 20/});
    const more=page.getByRole("button",{name:"Weitere anzeigen",exact:true});
    await expect(fields).toHaveCount(35,{timeout:30000});
    for(let pageIndex=2;pageIndex<=4;pageIndex++){
      await more.click();
      await expect(fields).toHaveCount(pageIndex*35,{timeout:30000});
    }
    await expect(more).toHaveCount(0);
    loaded=await fields.count();
    expect(loaded).toBe(records);
    const input=page.getByRole("textbox",{name:pupilNames[55]+" · Punkte von 20",exact:true});
    await input.scrollIntoViewIfNeeded();
    await input.click();
    await page.keyboard.type("7");
    await expect(input).toHaveValue("7");
    await expect(input).toBeFocused();
    const viewport=page.getByRole("main");
    const box=await viewport.boundingBox();
    expect(box).toBeTruthy();
    const x=box!.x+Math.round(box!.width/2),y=Math.min(440,box!.y+Math.round(box!.height/2));
    if(!touch)await page.mouse.move(x,Math.min(460,box!.y+Math.round(box!.height/2)));
    const inputChannel=touch?await context.newCDPSession(page):undefined;
    async function scroll(distance:number){
      if(!inputChannel){await page.mouse.wheel(0,distance);return;}
      const delta=-distance;
      await inputChannel.send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[{x,y}]});
      for(let step=1;step<=12;step++){
        await new Promise(resolve=>setTimeout(resolve,30));
        await inputChannel.send("Input.dispatchTouchEvent",{type:"touchMove",touchPoints:[{x,y:y+delta*step/12}]});
      }
      // Preserve the actual compositor scroll and disallow fling noise by
      // holding the last real point. This does not set scrollTop directly.
      await new Promise(resolve=>setTimeout(resolve,200));
      await inputChannel.send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});
    }
    const mainClass=await viewport.evaluate(main=>main.classList.contains("school-content"));
    expect(mainClass).toBe(true);
    const gradePath="/api/v1/academics/homework/"+work.id+"/grades";
    const seen=new Map<string,number>();
    let counting=false,addedRequests=0,writes=0;
    page.on("request",request=>{
      if(!counting)return;
      const p=new URL(request.url());
      if(p.origin!==localOrigin||!p.pathname.startsWith(gradePath))return;
      addedRequests++;
      if(request.method()==="GET"){
        const key=p.pathname+p.search;
        seen.set(key,(seen.get(key)??0)+1);
      }else if(p.pathname.startsWith(gradePath))writes++;
    });
    refreshIntervalMs=await viewport.evaluate(()=>new Promise<number>(resolve=>{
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
    for(let iteration=0;iteration<23;iteration++){
      const anchor=await viewport.evaluate((main,{touchProfile,sampleIndex})=>{
        if(main.scrollTop<200||main.scrollHeight-main.clientHeight-main.scrollTop<300){
          const style=getComputedStyle(main);
          const input=document.activeElement?.getBoundingClientRect();
          throw Error("Measured roster anchor must have scroll travel in both directions: "+JSON.stringify({
            sampleIndex,scrollTop:main.scrollTop,scrollHeight:main.scrollHeight,clientHeight:main.clientHeight,
            documentTop:document.scrollingElement?.scrollTop,windowTop:window.scrollY,overflowY:style.overflowY,
            inputFocused:main.contains(document.activeElement),focusTop:input?.top,focusBottom:input?.bottom
          }));
        }
        let last=0,down:number|undefined;
        const state={feedback:null as number|null,touchDownToFrameMs:null as number|null,gaps:[] as number[],done:false,validInput:false};
        Reflect.set(window,"__qaG5Scroll",state);
        const initial=main.scrollTop;
        if(touchProfile)main.addEventListener("touchstart",event=>{
          if(event.isTrusted)down=performance.now();
        },{once:true,capture:true,passive:true});
        function authenticateInput(event:Event){
          // A held finger is not yet a scroll command. Measure the first
          // trusted movement through actual browser presentation; keep the
          // separately observed down-to-frame interval as raw context.
          const started=performance.now();
          state.validInput=event.isTrusted&&
            (touchProfile?event.type==="touchmove"&&down!==undefined&&main.scrollTop===initial:event.type==="wheel");
          const frames=(now:number)=>{
            if(last)state.gaps.push(now-last);
            if(state.feedback===null&&main.scrollTop!==initial){
              const visible=performance.now();
              state.feedback=visible-started;
              if(down!==undefined)state.touchDownToFrameMs=visible-down;
            }
            last=now;
            if(state.gaps.length===12)state.done=true;
            else requestAnimationFrame(frames);
          };
          requestAnimationFrame(frames);
        }
        main.addEventListener(touchProfile?"touchmove":"wheel",authenticateInput,{once:true,capture:true,passive:true});
        return initial;
      },{touchProfile:touch,sampleIndex:iteration});
      seen.clear();addedRequests=0;writes=0;counting=true;
      await scroll(180);
      await page.waitForFunction(()=>Reflect.get(window,"__qaG5Scroll")?.done===true,undefined,{timeout:10000});
      const result=await page.evaluate(()=>Reflect.get(window,"__qaG5Scroll") as {feedback:number|null;touchDownToFrameMs:number|null;gaps:number[];validInput:boolean});
      expect(result.validInput,"sample starts from the actual configured browser input type").toBe(true);
      expect(result.feedback,"input must visibly move the document scroll owner").not.toBeNull();
      if(touch){
        expect(result.touchDownToFrameMs).not.toBeNull();
        expect(result.touchDownToFrameMs!).toBeGreaterThanOrEqual(result.feedback!);
      }
      const forwarded=await viewport.evaluate(main=>main.scrollTop);
      expect(forwarded).toBeGreaterThan(anchor);
      await scroll(-180);
      await expect.poll(()=>viewport.evaluate(main=>main.scrollTop)).toBeCloseTo(anchor,0);
      const finalAnchor=await viewport.evaluate(main=>main.scrollTop);
      const retained=await input.evaluate(field=>document.activeElement===field&&(field as HTMLInputElement).value==="7");
      const duplicateReads=[...seen.values()].reduce((sum,count)=>sum+Math.max(0,count-1),0);
      counting=false;
      const sample={feedbackMs:result.feedback!,...(touch?{touchDownToFrameMs:result.touchDownToFrameMs!}:{}),frameGapsMs:result.gaps,anchorShiftPx:Math.abs(finalAnchor-anchor),
        focusKept:retained,addedRequests,duplicateReads,writes,visibleStall:result.gaps.some(gap=>gap>=250)};
      if(iteration<3)warmups++;
      else samples.push(sample);
    }
    expect(samples).toHaveLength(20);
    expect(samples.every(row=>row.focusKept&&row.anchorShiftPx<=1)).toBe(true);
    expect(samples.every(row=>!row.writes&&!row.addedRequests)).toBe(true);
  }finally{
    await context.close();
    if(destination){
      mkdirSync(destination,{recursive:true});
      writeFileSync(join(destination,"dense-roster-diagnostic.json"),JSON.stringify({
        phase:"diagnostic-not-paired",sha,loaded,warmups,refreshIntervalMs,samples,
        environment:{profile:desktop?"dense-roster-wd":touch?"dense-roster-wa":"dense-roster",platform:"chromium",locale:"de",theme:"light",...viewportSize,os,
          browserVersion:browser.version(),revisionClass:"production",records,latencyProfile:"loopback",
          fixtureShape:touch?"g5-v2:140 actual students, same class role, first trusted touchmove to rendered scroll":
            "g5-v1:140 actual students, four 35-row pages, same class role, same scroll input",powerProfile:"default runner"},
      },null,2)+"\n");
    }
    await school.close();
  }
});

import {devices,expect,test,type Page} from "@playwright/test";
import {randomUUID} from "node:crypto";
import {existsSync,writeFileSync} from "node:fs";
import {join,relative} from "node:path";
import {schoolFixtures} from "../fixtures/school";
import {setUpCalendar} from "../fixtures/calendar";
import {chatMessage} from "../../packages/contracts/src/comms/messages";
import {fixtureApi} from "../support/api";
import {fixtureEmail,localOrigin,performanceProduction} from "../support/target";

async function signInForVoice(page:Page,school:ReturnType<typeof schoolFixtures>,principal:"guardian-ar"|"teacher"){
  await page.goto("/de/account/sign-in");
  await page.locator('input[name="email"]').fill(fixtureEmail(school.run,principal));
  await page.locator('input[name="password"]').fill(school.password);
  await page.getByRole("button",{name:"Anmelden",exact:true}).click();
  await expect(page).toHaveURL(/\/de\/school\/home(?:\?.*)?$/,{timeout:30000});
}

const explicitUploadDiscard=process.env.QA_NATIVE_V3_UPLOAD_DISCARD==="1";
const heldUploadExpiry=process.env.QA_NATIVE_V3_UPLOAD_EXPIRY==="1";
const interruptedUpload=explicitUploadDiscard||heldUploadExpiry;
test(heldUploadExpiry?"expired session hides active voice upload before release":explicitUploadDiscard?"explicitly discards an active signed voice upload without sending":"controlled microphone PCM preview pauses, resumes, plays and discards",async({browser,browserName},info)=>{
  test.setTimeout(180000);
  const httpsDelivery=!!process.env.QA_NATIVE_VOICE_BROWSER;
  const historyGuard=process.env.QA_NATIVE_V3_RECORDING_BACK==="1";
  const heldUploadGuard=process.env.QA_NATIVE_V3_UPLOAD_BACK==="1"&&!interruptedUpload;
  if(interruptedUpload)expect(httpsDelivery).toBe(true);
  const profile=process.env.QA_NATIVE_VOICE_PROFILE||"";
  expect(["","android-web","desktop-web"]).toContain(profile);
  const optionCaptureProfile=profile==="desktop-web"?"desktop":profile==="android-web"?"android":browserName==="webkit"?"ios":undefined;
  const guardThreadOptions=heldUploadGuard&&!!optionCaptureProfile;
  const platform=profile==="android-web"?"android":profile==="desktop-web"?"web":"ios";
  const browserProfile=profile==="android-web"
    ?{viewport:{width:390,height:844},hasTouch:true,isMobile:true,userAgent:"Mozilla/5.0 (Linux; Android 15; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Mobile Safari/537.36"}
    :profile==="desktop-web"?{viewport:{width:1280,height:900}}
    :{...devices["iPhone 13"],viewport:{width:393,height:852}};
  // Direct local dev origin preserves Next HMR transport; signed Storage remains real HTTPS.
  const origin=localOrigin;
  const school=schoolFixtures();
  try{
    await school.seed();
    // This lane executes after finance/navigation; use a school-wide directory
    // target without creating academic records or overwriting school settings.
    const token=await school.bearer("guardian-ar","guardian");
    if(httpsDelivery)await setUpCalendar(school,await school.bearer("admin","admin"));
    const apiSchool={...school,origin};
    const contacts=(await fixtureApi(apiSchool,"/directory",{token,persona:"guardian"})).payload.data;
    const target=httpsDelivery?contacts.find((item:{displayName:string})=>item.displayName==="يوسف عبد الرحمن محمود")?.target:contacts.find((item:{target?:{kind:string}})=>item.target?.kind==="office")?.target??contacts[0]?.target;
    expect(target,"authorized fixture contact").toBeTruthy();
    const opened=await fixtureApi(apiSchool,"/threads",{token,persona:"guardian",method:"POST",key:randomUUID(),body:{target},status:[200,201]});
    const id=opened.payload.data.threadId;
    const context=await browser.newContext({...browserProfile,deviceScaleFactor:1,baseURL:origin,colorScheme:"light"});
    try{
      const page=await context.newPage();
      let titleHydrationWarnings=0;
      page.on("console",message=>{
        if(message.type()==="error"&&/hydrat/i.test(message.text())&&/data-shell-large-title|data-shell-title-kind/.test(message.text()))titleHydrationWarnings++;
      });
      if(httpsDelivery)await signInForVoice(page,school,"guardian-ar");
      else await context.addCookies([{name:performanceProduction?"__Host-madrasty-session":"madrasty-session",value:token,url:origin,httpOnly:true,secure:performanceProduction,sameSite:"Lax"}]);
      let recipientToken:string|undefined;
      let siblingId:string|undefined;
      const siblingPreview="Zweite Unterhaltung für den Navigationsschutz";
      const sibling=page.locator(".comms-split-sidebar .comms-thread-row").filter({hasText:siblingPreview});
      const root="/threads/"+id;
      if(httpsDelivery){
        recipientToken=await school.bearer("teacher","teacher");
        for(const [actor,persona,body] of [[token,"guardian","Guten Morgen"],[recipientToken,"teacher","Guten Tag"]] as const){
          const key=randomUUID();
          await fixtureApi(apiSchool,root+"/messages",{token:actor,persona,method:"POST",key,status:201,body:{clientMessageId:key,body}});
        }
        if(profile==="desktop-web"&&heldUploadGuard){
          const siblingTarget=contacts.find((item:{target?:{kind:string;id:string}})=>item.target?.kind==="office"&&item.target.id==="student_affairs")?.target;
          expect(siblingTarget,"a distinct authorized office contact").toBeTruthy();
          const other=await fixtureApi(apiSchool,"/threads",{token,persona:"guardian",method:"POST",key:randomUUID(),body:{target:siblingTarget},status:[200,201]});
          siblingId=other.payload.data.threadId;
          expect(siblingId).not.toBe(id);
          const key=randomUUID();
          await fixtureApi(apiSchool,"/threads/"+siblingId+"/messages",{token,persona:"guardian",method:"POST",key,status:201,body:{clientMessageId:key,body:siblingPreview}});
        }
        await page.goto("/de/school/messages");
        const row=page.locator(".comms-thread-row").filter({hasText:"Guten Tag"});
        await expect(row).toBeVisible({timeout:30000});
        if(!heldUploadExpiry)await page.screenshot({path:info.outputPath("populated-inbox.png"),animations:"disabled"});
        const readState=page.waitForResponse(response=>response.url().endsWith(`/api/v1${root}/state`)&&response.request().method()==="PATCH"&&response.ok(),{timeout:30000});
        await row.click();
        await expect(page).toHaveURL(url=>url.searchParams.get("thread")===id);
        await expect(page.locator(".school-shell")).toHaveAttribute("data-platform",platform);
        await expect(page.locator(".comms-message[data-own=true]").filter({hasText:"Guten Morgen"})).toBeVisible();
        await expect(page.locator(".comms-message[data-own=false]").filter({hasText:"Guten Tag"})).toBeVisible();
        await expect(page.locator(".school-nav")).toBeHidden();
        await readState;
        if(!heldUploadExpiry)await page.screenshot({path:info.outputPath("populated-conversation.png"),animations:"disabled"});
        if(profile==="desktop-web"){
          // Frozen mobile wallpaper and bottom anchoring are explicitly under
          // max-width:1023. Check the real desktop split and retained order.
          await expect(page.locator(".comms-split")).toHaveAttribute("data-wide","true");
          await expect(page.locator(".comms-split-sidebar")).toBeVisible();
          await expect.poll(()=>page.locator(".comms-message-area").evaluate(area=>{
            const first=area.querySelector(".comms-message[data-own=true]");
            const second=area.querySelector(".comms-message[data-own=false]");
            const input=area.parentElement?.querySelector(".comms-composer");
            if(!first||!second||!input)return false;
            const a=area.getBoundingClientRect(),f=first.getBoundingClientRect(),s=second.getBoundingClientRect(),b=input.getBoundingClientRect();
            return f.top>=a.top-1&&f.bottom<=s.top&&s.bottom<=a.bottom+1&&a.bottom<=b.top+1;
          })).toBe(true);
        }else{
          // Compact conversation anchors its short timeline at the composer,
          // without changing the owner of long scrolling content.
          await expect.poll(()=>page.locator(".comms-message-area").evaluate(area=>{
            const timeline=area.querySelector(".comms-timeline");
            if(!timeline)return false;
            const box=area.getBoundingClientRect(),tail=timeline.getBoundingClientRect();
            return area.scrollHeight<=area.clientHeight+1&&box.bottom-tail.bottom>=0&&box.bottom-tail.bottom<=24&&getComputedStyle(area).backgroundImage!=="none";
          })).toBe(true);
        }
      }else if(historyGuard){
        const key=randomUUID();
        await fixtureApi(apiSchool,root+"/messages",{token,persona:"guardian",method:"POST",key,status:201,body:{clientMessageId:key,body:"Testnachricht für die Rücknavigation"}});
        await page.goto("/de/school/messages");
        const row=page.locator(".comms-thread-row").filter({hasText:"Testnachricht für die Rücknavigation"});
        await expect(row).toBeVisible({timeout:30000});
        await page.evaluate(()=>{Reflect.set(window,"__qaRecordingHistoryDocument","same-document");});
        await row.click();
        await expect(page).toHaveURL(url=>url.searchParams.get("thread")===id);
        expect(await page.evaluate(()=>Reflect.get(window,"__qaRecordingHistoryDocument"))).toBe("same-document");
      }else await page.goto("/de/school/messages?thread="+id);
      const composer=page.locator(".comms-composer"),mic=composer.getByRole("button",{name:"Sprachnachricht aufnehmen",exact:true});
      const protectedExit=profile==="desktop-web"
        ?page.locator(".comms-split-sidebar").getByRole("link",{name:"Neue Nachricht",exact:true})
        :page.getByRole("link",{name:"Zurück zu den Chats",exact:true});
      await expect(mic).toBeEnabled({timeout:30000});
      // Replace only the physical microphone boundary with a real, non-silent
      // Web Audio stream. Actual application AudioContext, worklet, WAV encoder,
      // preview object URL and HTML audio remain unmocked.
      await page.evaluate(()=>{
        const state={opened:0,stopped:0};
        const trace:string[]=[];
        // Retain every acquired track and observe native stop through the interface,
        // not an expando on a potentially recreated WebKit DOM wrapper.
        const acquired=new Map<string,MediaStreamTrack>();
        const releaseSource=new Map<string,()=>void>();
        const nativeStop=MediaStreamTrack.prototype.stop;
        MediaStreamTrack.prototype.stop=function(){
          nativeStop.call(this);
          const release=releaseSource.get(this.id);
          if(release){releaseSource.delete(this.id);state.stopped++;release();}
        };
        Object.defineProperty(window,"__qaVoiceTracks",{value:acquired,configurable:true});
        let sourceClosing:Promise<void>=Promise.resolve();
        Object.defineProperty(window,"__qaVoiceTrace",{value:trace,configurable:true});
        const note=(stage:string,problem:unknown)=>trace.push(stage+":"+(problem instanceof Error?problem.name+" "+problem.message:String(problem)));
        Object.defineProperty(window,"__qaControlledMic",{value:state,configurable:true});
        // Install on the interface prototype and retain the actual wrapper.
        // WebKit may recreate/collect a DOM wrapper; an own expando alone can
        // disappear and unexpectedly invoke the real headless microphone.
        const devices=navigator.mediaDevices;
        const controlled=async()=>{
          trace.push("controlled microphone requested");
          try{
          const source=new AudioContext(),oscillator=source.createOscillator(),gain=source.createGain(),sink=source.createMediaStreamDestination();
          trace.push("controlled source created:"+source.state);
          oscillator.frequency.value=440;gain.gain.value=.18;
          oscillator.connect(gain).connect(sink);oscillator.start();await source.resume();state.opened++;
          for(const track of sink.stream.getTracks()){
            acquired.set(track.id,track);
            releaseSource.set(track.id,()=>{trace.push("controlled track stopped:"+track.readyState);oscillator.stop();sourceClosing=source.close().then(()=>{trace.push("controlled source closed");},problem=>note("controlled source close",problem));});
          }
          trace.push("controlled microphone opened");return sink.stream;
          }catch(problem){note("controlled microphone",problem);throw problem;}
        };
        Object.defineProperty(Object.getPrototypeOf(devices),"getUserMedia",{configurable:true,writable:true,value:controlled});
        Object.defineProperty(devices,"getUserMedia",{configurable:true,writable:true,value:controlled});
        Object.defineProperty(window,"__qaVoiceBoundary",{value:{devices,controlled},configurable:true});
        Object.defineProperty(window,"__qaVoiceSourceClosed",{value:()=>sourceClosing,configurable:true});
        // Trace the real browser pipeline; do not mock AudioContext/worklet behavior.
        const resume=AudioContext.prototype.resume,addModule=AudioWorklet.prototype.addModule;
        AudioContext.prototype.resume=async function(){try{await resume.call(this);trace.push("context resumed");}catch(problem){note("context resume",problem);throw problem;}};
        AudioWorklet.prototype.addModule=async function(...args:Parameters<AudioWorklet["addModule"]>){try{await addModule.apply(this,args);trace.push("worklet module loaded");}catch(problem){note("worklet module",problem);throw problem;}};
      });
      const assertBoundary=async()=>expect(await page.evaluate(()=>{
        const boundary=Reflect.get(window,"__qaVoiceBoundary");
        return !!boundary&&navigator.mediaDevices.getUserMedia===boundary.controlled;
      }),"controlled physical acquisition boundary must remain installed").toBe(true);
      await assertBoundary();
      await mic.click();
      const recorder=composer.locator(".comms-recording-panel");
      try{await expect(recorder).toHaveAttribute("data-recording-state","recording",{timeout:30000});}catch(problem){console.error("VOICE_START_DIAGNOSTICS",await page.evaluate(()=>({trace:Reflect.get(window,"__qaVoiceTrace"),state:Reflect.get(window,"__qaControlledMic"),alert:document.querySelector(".comms-composer [role=alert]")?.textContent})));throw problem;}
      await expect(composer.locator("textarea")).toHaveCount(0);
      await expect.poll(()=>recorder.locator(".chat-voice-wave span").count()).toBeGreaterThan(0);
      if(interruptedUpload){
        const before=chatMessage.array().parse((await fixtureApi(apiSchool,root+"/messages?mediaOnly=true&limit=100",{token,persona:"guardian"})).payload.data);
        const gate=process.env.QA_V3_VOICE_DISCARD_DIR;
        expect(gate,"trusted loopback fixture host owns the signed PUT hold").toBeTruthy();
        const privatePath=relative(process.env.RUNNER_TEMP!,gate!);
        expect(privatePath).toMatch(/^madrasty-native-auth-[A-Za-z0-9]+\/browser-voice-discard$/);
        const ready=join(gate!,"ready"),release=join(gate!,"release");
        await page.evaluate(()=>{
          let aborted=0;
          const original=XMLHttpRequest.prototype.abort;
          XMLHttpRequest.prototype.abort=function(){aborted++;return original.call(this);};
          Object.defineProperty(window,"__qaVoiceUploadAbortCount",{value:()=>aborted});
        });
        try{
          await page.waitForTimeout(1200); // capture a nonzero voice sample
          await recorder.getByRole("button",{name:"Aufnahme senden",exact:true}).click();
          await expect.poll(()=>existsSync(ready),{timeout:30000}).toBe(true);
          if(heldUploadExpiry){
            const auth=(await context.cookies(origin)).find(cookie=>cookie.name==="madrasty-session");
            expect(Boolean(auth),"own synthetic browser session must exist").toBe(true);
            await school.expireSession(auth!.value);
            const rejected=page.waitForResponse(response=>new URL(response.url()).pathname==="/api/v1/auth/session"&&[401,403].includes(response.status()));
            await page.evaluate(()=>window.dispatchEvent(new Event("focus")));
            await rejected;
            await expect(page).toHaveURL(/\/account\/sign-in(?:\?.*)?$/);
            await expect(page.locator(".school-shell")).toHaveCount(0);
            await expect(composer).toHaveCount(0);
            await expect(page.locator('input[name="password"]')).toBeVisible();
            const after=chatMessage.array().parse((await fixtureApi(apiSchool,root+"/messages?mediaOnly=true&limit=100",{token,persona:"guardian"})).payload.data);
            expect(after.map(row=>row.id).sort()).toEqual(before.map(row=>row.id).sort());
            await page.screenshot({path:info.outputPath("expired-voice-sign-in.png")});
            return;
          }

          const discard=composer.getByRole("button",{name:"Anhang aus Entwurf entfernen",exact:true});
          await expect(discard).toBeEnabled();
          await page.screenshot({path:info.outputPath("held-upload-discard.png")});
          const cancelled=page.waitForResponse(response=>{
            const request=response.request();
            return new URL(response.url()).pathname.startsWith("/api/v1"+root+"/uploads/")&&request.method()==="POST"&&request.postDataJSON()?.action==="cancel";
          },{timeout:30000});
          await discard.click();
          const response=await cancelled;
          expect(response.ok()).toBe(true);
          expect((await response.json()).data.state).toBe("cancelled");
          await expect.poll(()=>page.evaluate(()=>Reflect.get(window,"__qaVoiceUploadAbortCount")())).toBe(1);
          await expect(discard).toHaveCount(0);
          await expect(mic).toBeEnabled();
          await page.screenshot({path:info.outputPath("upload-discarded.png")});
          const after=chatMessage.array().parse((await fixtureApi(apiSchool,root+"/messages?mediaOnly=true&limit=100",{token,persona:"guardian"})).payload.data);
          expect(after.map(row=>row.id).sort()).toEqual(before.map(row=>row.id).sort());
          await page.getByRole("link",{name:"Zurück zu den Chats",exact:true}).click();
          await expect(page).toHaveURL(url=>!url.searchParams.has("thread"));
        }finally{
          if(existsSync(ready))writeFileSync(release,"",{flag:"wx",mode:0o600});
        }
        return;
      }
      async function guardInternalProfile(){
        const current=page.url();
        await page.getByRole("button",{name:"Chat-Optionen",exact:true}).click();
        const options=page.getByRole("dialog",{name:"Chat-Optionen",exact:true});
        await expect(options).toBeVisible();
        await options.getByRole("link",{name:"Profil",exact:true}).click();
        await expect(page).toHaveURL(current);
        await expect(composer.getByText("Schließe den Versand ab oder entferne den Anhang, bevor du den Chat verlässt.",{exact:true})).toBeVisible();
        return options;
      }
      if(historyGuard){
        const opened=page.url();
        // A canceled history traversal does not produce a document load.
        // Start the real browser history action without waiting for one.
        await page.evaluate(()=>window.history.back());
        await expect(page).toHaveURL(opened);
        await expect(page.getByText("Schließe den Versand ab oder entferne den Anhang, bevor du den Chat verlässt.",{exact:true})).toBeVisible();
        await expect(recorder).toHaveAttribute("data-recording-state","recording");
        expect(await page.evaluate(()=>Reflect.get(window,"__qaControlledMic").stopped)).toBe(0);
      }
      if(heldUploadGuard){
        const opened=page.url();
        await expect(page.getByRole("button",{name:"Profil",exact:true})).toHaveCount(0);
        await protectedExit.click();
        await expect(page).toHaveURL(opened);
        if(siblingId){
          await sibling.click();
          await expect(page).toHaveURL(opened);
        }
        await expect(page.getByText("Schließe den Versand ab oder entferne den Anhang, bevor du den Chat verlässt.",{exact:true})).toBeVisible();
        await expect(recorder).toHaveAttribute("data-recording-state","recording");
        expect(await page.evaluate(()=>Reflect.get(window,"__qaControlledMic").stopped)).toBe(0);
        if(guardThreadOptions){
          const options=await guardInternalProfile();
          if(await options.isVisible())await options.getByRole("button",{name:"Schließen",exact:true}).click();
          await expect(recorder).toHaveAttribute("data-recording-state","recording");
          expect(await page.evaluate(()=>Reflect.get(window,"__qaControlledMic").stopped)).toBe(0);
        }
      }
      await page.waitForTimeout(1200); // capture a nonzero duration, not a UI synchronization sleep
      await page.screenshot({path:info.outputPath("recording.png")});
      await recorder.getByRole("button",{name:"Pause",exact:true}).click();
      await expect(recorder).toHaveAttribute("data-recording-state","paused");
      const player=recorder.locator("audio");
      await expect(player).toHaveCount(1);
      const pcm=async()=>{
        let deadline:ReturnType<typeof setTimeout>|undefined;
        try{
          return await Promise.race([player.evaluate(async el=>{
        const src=(el as HTMLAudioElement).src;
        // Bound browser body reads too: a locator timeout only bounds the wait
        // for its element, not a pending Promise inside evaluate().
        const response=await fetch(src,{signal:AbortSignal.timeout(3000)});
        if(!response.ok)throw new Error("Paused PCM blob was not readable: "+response.status);
        const v=new DataView(await response.arrayBuffer());
        let nonzero=0;for(let i=44;i<v.byteLength;i+=2)if(v.getInt16(i,true)!==0)nonzero++;
        return {size:v.byteLength,nonzero,rate:v.getUint32(24,true),duration:v.getUint32(40,true)/v.getUint32(28,true)};
          },undefined,{timeout:4000}),new Promise<never>((_,reject)=>{
            deadline=setTimeout(()=>reject(new Error("Reading paused WAV exceeded the 5s host deadline")),5000);
          })]);
        }finally{if(deadline)clearTimeout(deadline);}
      };
      const phase=(name:string)=>console.info("VOICE_QA_PHASE "+name);
      phase("first-paused");
      const first=await test.step("Read the first paused WAV",pcm);expect(first.rate).toBe(16000);expect(first.nonzero).toBeGreaterThan(0);expect(first.duration).toBeGreaterThan(0);
      await recorder.getByRole("button",{name:"Vorschau abspielen",exact:true}).click();
      await expect.poll(()=>player.evaluate(el=>(el as HTMLAudioElement).currentTime)).toBeGreaterThan(0);
      await page.screenshot({path:info.outputPath("paused-preview.png")});
      phase("first-preview-played");
      await recorder.getByRole("button",{name:"Fortsetzen",exact:true}).click({timeout:8000});
      await expect(recorder).toHaveAttribute("data-recording-state","recording");
      await expect(recorder.locator("audio")).toHaveCount(0);
      phase("resumed");
      await page.waitForTimeout(1200);
      await recorder.getByRole("button",{name:"Pause",exact:true}).click({timeout:8000});
      await expect(recorder).toHaveAttribute("data-recording-state","paused");
      phase("second-paused");
      await test.step("Verify the resumed WAV actually gained PCM",async()=>{
        await expect.poll(async()=>(await pcm()).duration,{message:"Second paused WAV must be readable and longer after resuming"}).toBeGreaterThan(first.duration);
      });
      phase("second-pcm-longer");
      expect(titleHydrationWarnings,"Shell must not mutate a streamed heading before hydration").toBe(0);
      await recorder.getByRole("button",{name:"Aufnahme verwerfen",exact:true}).click({timeout:8000});
      phase("discard-activated");
      await expect(mic).toBeEnabled();
      await expect(composer.locator("textarea")).toBeVisible();
      const assertReleased=async(count:number)=>{
        try{
          await expect.poll(()=>page.evaluate(()=>({
            ...Reflect.get(window,"__qaControlledMic"),
            states:Array.from((Reflect.get(window,"__qaVoiceTracks") as Map<string,MediaStreamTrack>).values(),track=>track.readyState)
          }))).toEqual({opened:count,stopped:count,states:Array(count).fill("ended")});
          await page.evaluate(()=>Reflect.get(window,"__qaVoiceSourceClosed")());
        }catch(problem){
          console.error("VOICE_RELEASE_DIAGNOSTICS",await page.evaluate(()=>({trace:Reflect.get(window,"__qaVoiceTrace"),state:Reflect.get(window,"__qaControlledMic"),tracks:Array.from((Reflect.get(window,"__qaVoiceTracks") as Map<string,MediaStreamTrack>).values(),track=>({state:track.readyState,enabled:track.enabled}))})));
          throw problem;
        }
      };
      await assertReleased(1);
      if(historyGuard){
        await page.goBack();
        await expect(page).toHaveURL(url=>!url.searchParams.has("thread"));
      }
      if(httpsDelivery&&recipientToken){
        const prior=chatMessage.array().parse((await fixtureApi(apiSchool,root+"/messages?mediaOnly=true&limit=100",{token,persona:"guardian"})).payload.data);
        await page.evaluate(()=>Reflect.get(window,"__qaVoiceSourceClosed")());
        await assertBoundary();
        await mic.click();
        try{await expect(recorder).toHaveAttribute("data-recording-state","recording",{timeout:30000});}catch(problem){console.error("VOICE_RESTART_DIAGNOSTICS",await page.evaluate(()=>({trace:Reflect.get(window,"__qaVoiceTrace"),state:Reflect.get(window,"__qaControlledMic"),alert:document.querySelector(".comms-composer [role=alert]")?.textContent})));throw problem;}
        await expect.poll(()=>recorder.locator(".chat-voice-wave span").count()).toBeGreaterThan(0);
        await page.waitForTimeout(1200);
        await recorder.getByRole("button",{name:"Pause",exact:true}).click();
        await expect(recorder).toHaveAttribute("data-recording-state","paused");
        const sentPcm=await pcm();
        expect(sentPcm.nonzero).toBeGreaterThan(0);
        const uploadUrl=(target:URL)=>target.origin==="https://127.0.0.1:55425"&&target.pathname.startsWith("/storage/v1/object/upload/sign/");
        const signedPut=page.waitForResponse(response=>uploadUrl(new URL(response.url()))&&response.request().method()==="PUT"&&response.ok(),{timeout:60000});
        // Hold one real loopback transport at its normal authorized boundary.
        // Never fulfill it with a synthetic success or expose the signed URL.
        let releaseUpload=()=>{};
        const uploadHold=new Promise<void>(resolve=>{releaseUpload=resolve;});
        const uploadStarted=heldUploadGuard?page.waitForRequest(request=>uploadUrl(new URL(request.url()))&&request.method()==="PUT",{timeout:30000}):undefined;
        if(heldUploadGuard){
          await context.route(uploadUrl,async route=>{
            if(route.request().method()==="PUT")await uploadHold;
            await route.continue();
          });
        }
        try{
          await recorder.getByRole("button",{name:"Aufnahme senden",exact:true}).click();
          if(uploadStarted){
            await uploadStarted;
            if(guardThreadOptions){
              const options=await guardInternalProfile();
              if(!await options.isVisible())await page.getByRole("button",{name:"Chat-Optionen",exact:true}).click();
              await options.getByRole("button",{name:"Geteilte Medien",exact:true}).click();
              const gallery=page.getByRole("dialog",{name:"Geteilte Medien",exact:true});
              await expect(gallery).toBeVisible();
              await expect(page).toHaveURL(url=>url.searchParams.get("thread")===id);
              await page.screenshot({path:info.outputPath(`${optionCaptureProfile}-media-overlay-upload-held.png`)});
              await gallery.getByRole("button",{name:"Schließen",exact:true}).click();
              if(await options.isVisible())await options.getByRole("button",{name:"Schließen",exact:true}).click();
              await expect(composer).toBeVisible();
            }
            await protectedExit.click();
            await expect(page).toHaveURL(url=>url.searchParams.get("thread")===id);
            if(siblingId){
              await sibling.click();
              await expect(page).toHaveURL(url=>url.searchParams.get("thread")===id);
              await expect(page.locator(".comms-message-area").getByText("Guten Tag",{exact:true})).toBeVisible();
              await expect(page.locator(".comms-message-area").getByText(siblingPreview,{exact:true})).toHaveCount(0);
              await page.screenshot({path:info.outputPath("desktop-sibling-exit-blocked.png")});
            }
            await expect(composer.getByText("Schließe den Versand ab oder entferne den Anhang, bevor du den Chat verlässt.",{exact:true})).toBeVisible();
            const during=chatMessage.array().parse((await fixtureApi(apiSchool,root+"/messages?mediaOnly=true&limit=100",{token,persona:"guardian"})).payload.data);
            expect(during.map(row=>row.id).sort()).toEqual(prior.map(row=>row.id).sort());
          }
        }finally{releaseUpload();}
        await signedPut;
        let delivered:ReturnType<typeof chatMessage.parse>|undefined;
        await expect.poll(async()=>{
          const rows=chatMessage.array().parse((await fixtureApi(apiSchool,root+"/messages?mediaOnly=true&limit=100",{token,persona:"guardian"})).payload.data);
          const fresh=rows.filter(row=>!prior.some(old=>old.id===row.id)&&row.own&&row.attachments.some(media=>media.kind==="voice"));
          if(fresh.length===1)delivered=fresh[0];
          return fresh.length;
        },{timeout:60000}).toBe(1);
        const sent=delivered!;
        const media=sent.attachments.find(item=>item.kind==="voice")!;
        expect(media.contentType).toBe("audio/wav");
        expect(media.durationMs).toBeGreaterThan(0);
        expect(media.bytes).toBe(sentPcm.size);
        await assertReleased(2);
        if(heldUploadGuard){
          if(siblingId){
            await sibling.click();
            await expect(page).toHaveURL(url=>url.searchParams.get("thread")===siblingId);
            await expect(page.locator(".comms-message-area").getByText(siblingPreview,{exact:true})).toBeVisible();
          }
          await page.getByRole("link",{name:"Zurück zu den Chats",exact:true}).click();
          await expect(page).toHaveURL(url=>!url.searchParams.has("thread"));
        }
        const receiver=await browser.newContext({...browserProfile,deviceScaleFactor:1,baseURL:origin,colorScheme:"dark"});
        try{
          const received=await receiver.newPage();
          await signInForVoice(received,school,"teacher");
          const rows=chatMessage.array().parse((await fixtureApi(apiSchool,root+"/messages?mediaOnly=true&limit=100",{token:recipientToken,persona:"teacher"})).payload.data);
          const copy=rows.filter(row=>row.id===sent.id);
          expect(copy).toHaveLength(1);expect(copy[0].own).toBe(false);expect(copy[0].attachments).toEqual(sent.attachments);
          await received.goto("/de/school/messages?thread="+id);
          const bubble=received.locator(".comms-message[data-own=false]").filter({has:received.locator('audio[src*="'+media.id+'"]')});
          await expect(bubble).toBeVisible({timeout:30000});
          await bubble.getByRole("button",{name:"Sprachnachricht abspielen",exact:true}).click();
          await expect.poll(()=>bubble.locator("audio").evaluate(el=>(el as HTMLAudioElement).currentTime)).toBeGreaterThan(0);
          await expect(bubble.locator(".chat-voice-track")).toHaveAttribute("data-wave","true");
          await received.screenshot({path:info.outputPath("recipient-playback-dark.png"),animations:"disabled"});
          await fixtureApi(apiSchool,root+"/media/"+media.id,{token:await school.bearer("guardian-other","guardian"),persona:"guardian",status:404});
        }finally{await receiver.close();}
      }
    }finally{await context.close();}
  }finally{await school.close();}
});

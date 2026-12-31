import {randomUUID} from "node:crypto";
import {mkdir,mkdtemp,rm,writeFile} from "node:fs/promises";
import {chromium,expect,test,type BrowserContext,type Page} from "@playwright/test";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {schoolFixtures} from "../fixtures/school";
import {setUpCalendar} from "../fixtures/calendar";
import {fixtureApi} from "../support/api";
import {browserOptionsFor} from "../support/editor-platform";
import {localOrigin,performanceProduction} from "../support/target";

const adapter=process.env.QA_V3_MIC_PERMISSION_ADAPTER??"android";
const origin=new URL(localOrigin).origin;
const labels={
  de:{mic:"Sprachnachricht aufnehmen",alert:"Erlaube den Zugriff auf das Mikrofon in den Geräte- oder Browsereinstellungen. Du kannst eine Textnachricht schreiben und senden.",
    send:"Senden",attachments:"Anhang hinzufügen",photo:"Foto auswählen",close:"Schließen"},
  ar:{mic:"تسجيل رسالة صوتية",alert:"اسمح بالميكروفون في إعدادات جهازك أو المتصفح. يمكنك متابعة الكتابة وإرسال رسالة نصية.",
    send:"إرسال",attachments:"إضافة مرفق",photo:"اختيار صورة",close:"إغلاق"},
} as const;

// A separate same-origin capability page runs the genuine browser API from a
// trusted tap. It never substitutes navigator.mediaDevices, getUserMedia,
// AudioContext, permissions, or the real signed application document.
const probePath="/__isolated-native-qa-mic-permission";
const microphonePolicy="microphone=()";
const browserEvidenceControl="full-chromium-synthetic-input-and-document-policy";

// Browser fake *input* is a disposable PCM signal, NOT a permission/prompt flag.
// The trusted click exercises unmodified browser capture and Web Audio. Require
// real, non-silent samples, not merely a stream-shaped object or permission query.
function makeCaptureSignal(){
  const sampleRate=48000,frames=sampleRate*2,dataBytes=frames*2;
  const wav=Buffer.alloc(44+dataBytes);
  wav.write("RIFF",0);wav.writeUInt32LE(36+dataBytes,4);wav.write("WAVEfmt ",8);
  wav.writeUInt32LE(16,16);wav.writeUInt16LE(1,20);wav.writeUInt16LE(1,22);
  wav.writeUInt32LE(sampleRate,24);wav.writeUInt32LE(sampleRate*2,28);
  wav.writeUInt16LE(2,32);wav.writeUInt16LE(16,34);
  wav.write("data",36);wav.writeUInt32LE(dataBytes,40);
  for(let i=0;i<frames;i++)wav.writeInt16LE(Math.round(10000*Math.sin(i*2*Math.PI*440/sampleRate)),44+i*2);
  return wav;
}

const probeHtml=(checkSamples:boolean)=>`<!doctype html><meta charset="utf-8"><button>Probe</button><script>
document.querySelector("button").onclick=async event=>{
  const data=document.documentElement.dataset;
  data.trusted=String(event.isTrusted);
  let stream,context;
  try{
    if(${checkSamples}){context=new AudioContext();await context.resume();}
    stream=await navigator.mediaDevices.getUserMedia({audio:${checkSamples}?{channelCount:1,
      echoCancellation:false,autoGainControl:false,noiseSuppression:false}:{channelCount:1},video:false});
    if(!context){data.result="unexpected-grant";return;}
    const track=stream.getAudioTracks()[0];
    const source=context.createMediaStreamSource(stream), analyser=context.createAnalyser();
    source.connect(analyser);
    const waveform=new Float32Array(analyser.fftSize);
    let varying=false;
    for(let i=0;i<25;i++){
      await new Promise(resolve=>setTimeout(resolve,80));
      analyser.getFloatTimeDomainData(waveform);
      const average=waveform.reduce((sum,value)=>sum+value,0)/waveform.length;
      const variance=waveform.reduce((sum,value)=>sum+(value-average)**2,0)/waveform.length;
      if(variance>0.0001){varying=true;break;}
    }
    data.result=track?.readyState==="live"&&varying?"live-synthetic-signal":"no-live-synthetic-signal";
  }catch(error){data.result=error instanceof DOMException?error.name:"not-native-dom-exception";}
  finally{stream?.getTracks().forEach(track=>track.stop());if(context)await context.close();}
};
</script>`;

// This hook adds only the policy header on one Chromium network response.
// Unlike route.fetch()+fulfill(), it neither clones the signed request via
// Node nor replays/consumes the App Router streaming HTML or its trailers.
async function installSignedDocumentPolicy(ctx:BrowserContext,page:Page,documentUrl:string){
  const cdp=await ctx.newCDPSession(page);
  let applied=0,unexpected=0;
  cdp.on("Fetch.requestPaused",async event=>{
    try{
      const headers=event.responseHeaders;
      if(event.request.url!==documentUrl||event.request.method!=="GET"||event.resourceType!=="Document"||
        event.responseErrorReason||event.responseStatusCode!==200||!headers||
        !headers.some(header=>header.name.toLowerCase()==="content-type"&&header.value.includes("text/html"))||
        headers.some(header=>header.name.toLowerCase()==="permissions-policy")){
        unexpected++;
        await cdp.send("Fetch.failRequest",{requestId:event.requestId,errorReason:"Failed"});
        return;
      }
      await cdp.send("Fetch.continueResponse",{requestId:event.requestId,responseCode:event.responseStatusCode,
        responsePhrase:event.responseStatusText,responseHeaders:[...headers,{name:"Permissions-Policy",value:microphonePolicy}]});
      applied++;
    }catch{
      unexpected++;
      await cdp.send("Fetch.failRequest",{requestId:event.requestId,errorReason:"Failed"}).catch(()=>{});
    }
  });
  const urlPattern=documentUrl.replace(/[?*\\]/g,"\\$&");
  await cdp.send("Fetch.enable",{patterns:[{urlPattern,resourceType:"Document",requestStage:"Response"}]});
  return {snapshot:()=>({applied,unexpected}),close:()=>cdp.detach()};
}

async function probeCapability(ctx:BrowserContext,expected:RegExp,policyAllowed?:boolean){
  const probe=await ctx.newPage();
  try{
    const response=await probe.goto(origin+probePath);
    const environment=await probe.evaluate(async()=>({
      secure:isSecureContext,
      native:typeof navigator.mediaDevices?.getUserMedia==="function"&&
        Function.prototype.toString.call(navigator.mediaDevices.getUserMedia).includes("[native code]"),
      permission:await navigator.permissions.query({name:"microphone" as PermissionName}).then(value=>value.state,()=>null),
      policyAllowed:(document as Document&{featurePolicy?:{allowsFeature(name:string):boolean}})
        .featurePolicy?.allowsFeature("microphone"),
    }));
    expect(environment.secure&&environment.native).toBe(true);
    if(policyAllowed!==undefined){
      expect(environment.policyAllowed).toBe(policyAllowed);
      expect(response?.headers()["permissions-policy"]??null).toBe(policyAllowed?null:microphonePolicy);
      if(policyAllowed)expect(environment.permission,"A genuinely granted control is required").toBe("granted");
    }
    const button=probe.getByRole("button",{name:"Probe",exact:true});
    if(adapter==="web")await button.click();else await button.tap();
    await expect(probe.locator("html"),"Real native result is required; grant, prompt timeout or missing capture device are not accepted as denial")
      .toHaveAttribute("data-result",expected,{timeout:10_000});
    await expect(probe.locator("html")).toHaveAttribute("data-trusted","true");
    return await probe.locator("html").getAttribute("data-result");
  }finally{await probe.close();}
}

test("UI-T11-09 actual browser microphone denial preserves the authorized composer and localized fallback",async({browser,browserName})=>{
  // This fixture runs a real granted control and two independent cold localized documents.
  test.setTimeout(240_000);
  expect(browserName).toBe(adapter==="ios"?"webkit":"chromium");
  const isChromium=browserName==="chromium";
  const runDir=isChromium?await mkdtemp(join(tmpdir(),"madrasty-synthetic-mic-")):null;
  let activeBrowser=browser;
  const school=schoolFixtures();
  try{
    if(runDir){
      const input=join(runDir,"isolated-input.wav");
      await writeFile(input,makeCaptureSignal(),{mode:0o600});
      // No fake-UI-for-media-stream or auto-permission command-line flags.
      // channel=chromium explicitly selects bundled full Chromium/new headless,
      // not the old chrome-headless-shell binary used by the normal fixture.
      activeBrowser=await chromium.launch({channel:"chromium",headless:true,args:[
        "--use-fake-device-for-media-stream",
        "--use-file-for-fake-audio-capture="+input,
      ]});
      const control=await activeBrowser.newContext({...browserOptionsFor(adapter),baseURL:origin,serviceWorkers:"block"});
      try{
        await control.grantPermissions(["microphone"],{origin});
        await control.route(origin+probePath,route=>route.fulfill({
          status:200,contentType:"text/html; charset=utf-8",body:probeHtml(true),
        }));
        await probeCapability(control,/^live-synthetic-signal$/,true);
      }finally{await control.close();}
    }
    await school.seed();
    await setUpCalendar(school,await school.bearer("admin","admin"));
    const guardian=await school.bearer("guardian-ar","guardian");
    const api={token:guardian,persona:"guardian"} as const;
    const contacts=(await fixtureApi(school,"/directory",api)).payload.data;
    const target=contacts.find((item:{displayName:string})=>item.displayName==="يوسف عبد الرحمن محمود")?.target;
    expect(target).toBeTruthy();
    const thread=(await fixtureApi(school,"/threads",{...api,method:"POST",key:randomUUID(),body:{target},status:[200,201]})).payload.data.threadId;
    const messagePath="/threads/"+thread+"/messages";
    const original="QA staged authorized transcript";
    const messageId=randomUUID();
    await fixtureApi(school,messagePath,{...api,method:"POST",key:messageId,body:{clientMessageId:messageId,body:original},status:201});
    const read=async()=> (await fixtureApi(school,messagePath+"?limit=30",api)).payload.data;
    const baseline=await read();
    expect(baseline).toHaveLength(1);
    expect(baseline[0].body).toBe(original);
    await mkdir("qa-artifacts/ui-after",{recursive:true});
    const observations=[];
    for(const locale of ["de","ar"] as const){
      console.info("W30 browser locale phase: "+locale+" context");
      const ctx=await activeBrowser.newContext({...browserOptionsFor(adapter),baseURL:origin,serviceWorkers:"block"});
      let release=()=>{};
      const hold=new Promise<void>(resolve=>{release=resolve;});
      let documentPolicy:Awaited<ReturnType<typeof installSignedDocumentPolicy>>|undefined;
      try{
        const page=await ctx.newPage();
        // A separate browser context starts with the same origin-scoped grant;
        // the response header alone supplies the enforced denial. This does not
        // claim browser-prompt/user rejection or OS privacy-toggle coverage.
        if(isChromium)await ctx.grantPermissions(["microphone"],{origin});
        const documentUrl=new URL("/"+locale+"/school/messages?thread="+thread,origin).href;
        let writes=0,obtained=false,forwarded=0;
        let nominated=false,released=false,heldCompanions=0,resumedCompanions=0;
        await ctx.route(()=>true,async route=>{
          const request=route.request(),u=new URL(request.url());
          if(u.origin===origin&&u.pathname===probePath){
            await route.fulfill({status:200,contentType:"text/html; charset=utf-8",body:probeHtml(false),
              ...(isChromium?{headers:{"permissions-policy":microphonePolicy}}:{})});return;
          }
          if(!["GET","HEAD","OPTIONS"].includes(request.method())&&
            ((u.origin===origin&&u.pathname.startsWith("/api/v1/"))||u.pathname.startsWith("/storage/v1/"))){
            writes++;await route.abort("failed");return;
          }
          if(u.origin===origin&&u.pathname==="/api/v1"+messagePath&&request.method()==="GET"){
            if(!nominated){
              // Claim the one evidence response before any async provider read.
              // A concurrently arriving real GET must not replace the witness
              // or show the protected transcript before we release it.
              nominated=true;
              const response=await route.fetch({maxRedirects:0});
              expect(response.status()).toBe(200);
              const messages=(await response.json()).data;
              expect(messages.filter((item:{body:string})=>item.body===original)).toHaveLength(1);
              obtained=true;
              await hold;
              await route.fulfill({response});
              forwarded++;
              return;
            }
            if(!released){
              heldCompanions++;
              await hold;
              await route.continue();
              resumedCompanions++;
              return;
            }
          }
          await route.continue();
        });
        const denial=await probeCapability(ctx,isChromium?/^NotAllowedError$/:/^(?:NotAllowedError|SecurityError)$/,
          isChromium?false:undefined);

        await ctx.addCookies([{name:performanceProduction?"__Host-madrasty-session":"madrasty-session",value:guardian,url:origin,
          httpOnly:true,secure:performanceProduction,sameSite:"Lax"},{name:"madrasty-ui-locale",value:locale,url:origin}]);
        const hydration={scriptsOk:0,scriptsFailed:0,pageErrors:0};
        const shell=page.locator(".school-shell"),composer=page.locator(".comms-composer");
        if(isChromium){
          page.on("pageerror",()=>{hydration.pageErrors++;});
          page.on("response",response=>{
            if(response.request().resourceType()==="script"&&new URL(response.url()).origin===origin){
              if(response.ok())hydration.scriptsOk++;else hydration.scriptsFailed++;
            }
          });
          page.on("requestfailed",request=>{
            if(request.resourceType()==="script"&&new URL(request.url()).origin===origin)hydration.scriptsFailed++;
          });
          documentPolicy=await installSignedDocumentPolicy(ctx,page,documentUrl);
        }
        try{
          const navigation=await page.goto(documentUrl,{waitUntil:"domcontentloaded",timeout:30_000});
          if(isChromium){
            expect(navigation?.status()).toBe(200);
            // Playwright's Response snapshot can predate the CDP header
            // update. Assert actual document enforcement, not its snapshot.
            await expect.poll(()=>documentPolicy?.snapshot()).toEqual({applied:1,unexpected:0});
            expect(await page.evaluate(()=>(document as Document&{featurePolicy?:{allowsFeature(name:string):boolean}})
              .featurePolicy?.allowsFeature("microphone"))).toBe(false);
          }
          await expect(shell).toHaveAttribute("data-platform",adapter,{timeout:isChromium?15_000:5_000});
        }catch(error){
          if(isChromium)console.error("Chromium signed document: "+JSON.stringify({
            ...documentPolicy?.snapshot(),...hydration,signedShell:await shell.getAttribute("data-persona",{timeout:1000}).then(value=>value==="guardian",()=>false),
          }));
          throw error;
        }
        await expect(shell).toHaveAttribute("data-persona","guardian");
        await expect(shell).toHaveAttribute("data-view","thread");
        await expect.poll(()=>obtained).toBe(true);
        // WD keeps a genuine authorized Inbox sidebar whose latestPreview is
        // the same text. It is not a Conversation timeline message or proof
        // the held signed message-list response has reached the timeline.
        const area=page.locator(".comms-split-thread .comms-message-area");
        const message=area.locator("[id="+JSON.stringify("message-"+baseline[0].id)+"]");
        const transcript=message.getByText(original,{exact:true});
        await expect(area).toHaveCount(1);
        await expect(area.locator(".comms-timeline .comms-message")).toHaveCount(0);
        await expect(transcript).toHaveCount(0);
        let authorizedSiblingPreview=false;
        if(adapter==="web"){
          const sidebarPreview=page.locator(".comms-split-sidebar .comms-thread-row[aria-current=page] small");
          await expect(sidebarPreview).toHaveText(original);
          authorizedSiblingPreview=true;
        }
        expect(forwarded).toBe(0);
        expect(resumedCompanions).toBe(0);
        released=true;
        release();
        await expect.poll(()=>forwarded).toBe(1);
        await expect.poll(()=>resumedCompanions).toBe(heldCompanions);
        await expect(area.locator(".comms-timeline .comms-message")).toHaveCount(1);
        await expect(transcript).toBeVisible();

        console.info("W30 browser locale phase: "+locale+" verified transcript, before microphone");
        const localeCopy=labels[locale],mic=composer.getByRole("button",{name:localeCopy.mic,exact:true});
        const activate=async(control:typeof mic)=>adapter==="web"?await control.click({timeout:10_000}):await control.tap({timeout:10_000});
        const capture=async(stage:string)=>await page.screenshot({path:"qa-artifacts/ui-after/browser-mic-denied-"+adapter+"-"+locale+"-"+stage+".png",animations:"disabled",timeout:10_000});
        await expect(mic).toBeEnabled();
        await capture("ready");
        await activate(mic);
        await expect(composer.getByRole("alert")).toHaveText(localeCopy.alert);
        console.info("W30 browser locale phase: "+locale+" verified denied alert");
        await expect(mic).toBeEnabled();
        await expect(composer.locator(".comms-recording-panel, audio")).toHaveCount(0);
        await expect(page).toHaveURL(url=>url.searchParams.get("thread")===thread);
        await capture("denied");

        const input=composer.locator("textarea");
        await input.fill("QA unsent text fallback");
        await expect(composer.getByRole("button",{name:localeCopy.send,exact:true})).toBeEnabled();
        await activate(composer.getByRole("button",{name:localeCopy.attachments,exact:true}));
        const sheet=composer.locator(".comms-attachment-sheet");
        await expect(sheet.getByRole("button",{name:localeCopy.photo,exact:true})).toBeVisible();
        await activate(sheet.getByRole("button",{name:localeCopy.close,exact:true}));
        await expect(sheet).toBeHidden();
        await expect(input).toHaveValue("QA unsent text fallback");
        await expect(composer.getByRole("button",{name:localeCopy.send,exact:true})).toBeEnabled();
        await capture("text-fallback");
        console.info("W30 browser locale phase: "+locale+" verified text fallback");
        expect(writes).toBe(0);
        expect(await read()).toEqual(baseline);
        observations.push({locale,engine:browserName,denial,control:isChromium?browserEvidenceControl:"unmodified-headless-engine",
          ...(isChromium?{viableControl:true,documentPolicyDenied:true,userPromptDenied:false,osPermissionDenied:false}:{}),
          heldRead:true,forwarded,heldCompanions,resumedCompanions,writes,nativeApi:true,trustedProbeTap:true,
          textAndPhotoFallback:true,physicalDevice:false,authorizedSiblingPreview,exactHeldTimeline:true});
      }finally{
        release();
        try{await documentPolicy?.close();}finally{await ctx.close();}
      }
    }
    await mkdir("qa-artifacts/ui-manifests",{recursive:true});
    await writeFile("qa-artifacts/ui-manifests/browser-mic-denied-"+adapter+".json",JSON.stringify({
      caseId:"UI-T11-09",candidate:process.env.GITHUB_SHA??null,fixture:school.run,profile:adapter,observations,
    }));
  }finally{
    try{await school.close();}
    finally{
      try{if(activeBrowser!==browser)await activeBrowser.close();}
      finally{if(runDir)await rm(runDir,{recursive:true,force:true});}
    }
  }
});

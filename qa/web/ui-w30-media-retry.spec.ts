import {devices,expect,test,type Page,type BrowserContext} from "@playwright/test";
import {randomUUID,createHash} from "node:crypto";
import {writeFileSync} from "node:fs";
import {schoolFixtures} from "../fixtures/school";
import {setUpCalendar} from "../fixtures/calendar";
import {chatMessage} from "../../packages/contracts/src/comms/messages";
import {fixtureApi} from "../support/api";
import {fixtureEmail,localOrigin,performanceProduction} from "../support/target";

async function signIn(page:Page,school:ReturnType<typeof schoolFixtures>,principal:"guardian-ar"|"teacher"){
  await page.goto("/de/account/sign-in");
  await page.locator('input[name="email"]').fill(fixtureEmail(school.run,principal));
  await page.locator('input[name="password"]').fill(school.password);
  await page.getByRole("button",{name:"Anmelden",exact:true}).click();
  await expect(page).toHaveURL(/\/de\/school\/home(?:\?.*)?$/,{timeout:30000});
}
const hash=(value:string)=>createHash("sha256").update(value).digest("hex");
// This lane tests media, not login. WebKit cold Next development login
// has repeatedly reloaded Home during the next navigation. Use the genuine
// session/csrf fixture bootstrap already used by the signed text retry lane.
async function installCurrentSession(context:BrowserContext,token:string){
  const csrf=randomUUID().replaceAll("-","")+randomUUID().replaceAll("-","");
  const prefix=performanceProduction?"__Host-":"";
  const cookie={url:localOrigin,secure:performanceProduction,sameSite:"Lax" as const};
  await context.addCookies([
    {...cookie,name:prefix+"madrasty-session",value:token,httpOnly:true},
    {...cookie,name:prefix+"madrasty-csrf",value:csrf},
    {...cookie,name:"madrasty-ui-locale",value:"de"},
  ]);
}


test("W30 actual signed voice PUT and message interruptions preserve exact retry and recipient playback",async({browser,browserName},info)=>{
  test.setTimeout(180000);
  expect(localOrigin).toMatch(/^https?:\/\/127\.0\.0\.1:430[01]$/);
  const school=schoolFixtures();
  try{
    await school.seed();
    await setUpCalendar(school,await school.bearer("admin","admin"));
    const sender={token:await school.bearer("guardian-ar","guardian"),persona:"guardian"} as const;
    const recipient={token:await school.bearer("teacher","teacher"),persona:"teacher"} as const;
    const contacts=(await fixtureApi(school,"/directory",sender)).payload.data;
    const target=contacts.find((item:{displayName:string})=>item.displayName==="يوسف عبد الرحمن محمود")?.target;
    expect(target).toBeTruthy();
    const id=(await fixtureApi(school,"/threads",{...sender,method:"POST",key:randomUUID(),body:{target},status:[200,201]})).payload.data.threadId;
    const root="/threads/"+id;
    const read=async(actor:typeof sender|typeof recipient=sender)=>chatMessage.array().parse((await fixtureApi(school,root+"/messages?mediaOnly=true&limit=100",actor)).payload.data);
    const prior=(await read()).map(row=>row.id).sort();
    const profile=browserName==="webkit"?{...devices["iPhone 13"],viewport:{width:393,height:852}}:{viewport:{width:390,height:844},hasTouch:true,isMobile:true};
    const context=await browser.newContext({...profile,deviceScaleFactor:1,baseURL:localOrigin,colorScheme:"light",serviceWorkers:"block"});
    try{
      const page=await context.newPage();
      if(browserName==="webkit")await installCurrentSession(context,sender.token);
      else await signIn(page,school,"guardian-ar");
      await page.goto("/de/school/messages?thread="+id);
      await expect(page.locator(".school-shell")).toHaveAttribute("data-persona","guardian");
      const composer=page.locator(".comms-composer"),mic=composer.getByRole("button",{name:"Sprachnachricht aufnehmen",exact:true});
      await expect(mic).toBeEnabled({timeout:30000});
      // Deterministic non-silent synthetic physical acquisition boundary only; real encoder and transport.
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
      await mic.click();
      const recorder=composer.locator(".comms-recording-panel");
      await expect(recorder).toHaveAttribute("data-recording-state","recording",{timeout:30000});
      await expect.poll(()=>recorder.locator(".chat-voice-wave span").count()).toBeGreaterThan(0);
      await page.waitForTimeout(1400);
      await recorder.getByRole("button",{name:"Pause",exact:true}).click();
      await expect(recorder).toHaveAttribute("data-recording-state","paused");
      const pcm=await recorder.locator("audio").evaluate(async el=>{
        const raw=new DataView(await (await fetch((el as HTMLAudioElement).src,{signal:AbortSignal.timeout(3000)})).arrayBuffer());
        let nonzero=0;for(let i=44;i<raw.byteLength;i+=2)if(raw.getInt16(i,true)!==0)nonzero++;
        return {size:raw.byteLength,nonzero,rate:raw.getUint32(24,true)};
      });
      expect(pcm.nonzero).toBeGreaterThan(0);expect(pcm.rate).toBe(16000);
      let uploadId:string|undefined,putAttempts=0,actualPuts=0,postAttempts=0,actualPosts=0;
      const finals:string[]=[];
      let command:{key:string;body:string}|undefined;
      const signedVoice=(url:URL)=>url.origin==="https://127.0.0.1:55425"&&/^\/storage\/v1\/object\/upload\/sign\/madrasty-chat-voice-staging\/[a-f0-9-]{36}\.wav$/.test(url.pathname);
      await context.route(signedVoice,async route=>{
        if(route.request().method()!=="PUT"){await route.continue();return;}
        const url=new URL(route.request().url()),next=url.pathname.split("/").at(-1)!.slice(0,-4);
        expect(Boolean(url.searchParams.get("token"))).toBe(true);
        putAttempts++;
        if(putAttempts===1){uploadId=next;await route.abort("failed");return;}
        expect(putAttempts).toBe(2);expect(next).toBe(uploadId);await expect.poll(()=>finals).toEqual(["staged"]);
        await route.continue();
      });
      const endpoint=localOrigin+"/api/v1"+root+"/messages";
      await context.route(endpoint,async route=>{
        const request=route.request();
        if(request.method()!=="POST"){await route.continue();return;}
        await expect.poll(()=>finals).toEqual(["staged","ready"]);expect(actualPuts).toBe(1);
        const body=request.postDataJSON();
        expect(body.attachmentIds).toEqual([uploadId]);expect(body.body??"").toBe("");
        const key=await request.headerValue("idempotency-key");expect(key===body.clientMessageId).toBe(true);
        const observed={key:hash(key!),body:hash(request.postData()!)};
        postAttempts++;
        if(postAttempts===1){command=observed;await route.abort("failed");return;}
        expect(postAttempts).toBe(2);expect(observed).toEqual(command);await route.continue();
      });
      page.on("response",async response=>{
        const url=new URL(response.url()),method=response.request().method();
        if(signedVoice(url)&&method==="PUT"&&response.ok())actualPuts++;
        if(method==="POST"&&url.pathname==="/api/v1"+root+"/uploads/"+uploadId&&response.ok()){
          const result=(await response.json()).data;finals.push(result.state);
          if(result.state==="ready")expect(result.mediaId).toBe(uploadId);
        }
        if(method==="POST"&&response.url()===endpoint&&response.status()===201)actualPosts++;
      });
      await recorder.getByRole("button",{name:"Aufnahme senden",exact:true}).click();
      await expect(composer.getByText("Der Anhang konnte nicht zum Senden vorbereitet werden. Du kannst es erneut versuchen.",{exact:true})).toBeVisible({timeout:60000});
      expect((await read()).map(row=>row.id).sort()).toEqual(prior);
      await expect.poll(()=>finals).toEqual(["staged"]);
      await page.screenshot({path:info.outputPath("upload-failure.png")});
      await composer.getByRole("button",{name:"Anhang erneut hochladen",exact:true}).click();
      await expect(page.locator(".comms-message-area .comms-pending").getByText("Nachricht konnte nicht gesendet werden. Der Entwurf ist hier verfügbar.",{exact:true})).toBeVisible({timeout:60000});
      await expect(composer.getByText("Anhang ist sendebereit",{exact:true})).toHaveCount(0);
      expect((await read()).map(row=>row.id).sort()).toEqual(prior);
      await page.screenshot({path:info.outputPath("send-failure.png")});
      await composer.getByRole("button",{name:"Erneut senden",exact:true}).click();
      await expect.poll(()=>actualPosts,{timeout:60000}).toBe(1);
      const fresh=(await read()).filter(row=>!prior.includes(row.id));
      expect(fresh).toHaveLength(1);
      const sent=fresh[0];expect(sent.own).toBe(true);expect(sent.attachments).toHaveLength(1);
      const media=sent.attachments[0];expect(media).toMatchObject({id:uploadId,kind:"voice",contentType:"audio/wav",bytes:pcm.size});
      expect(media.durationMs).toBeGreaterThan(0);
      expect([putAttempts,actualPuts,postAttempts,actualPosts]).toEqual([2,1,2,1]);
      await page.screenshot({path:info.outputPath("voice-sent.png")});
      const receiver=await browser.newContext({...profile,deviceScaleFactor:1,baseURL:localOrigin,colorScheme:"dark"});
      try{
        const received=await receiver.newPage();
        if(browserName==="webkit")await installCurrentSession(receiver,recipient.token);
        else await signIn(received,school,"teacher");
        const copy=(await read(recipient)).filter(row=>row.id===sent.id);
        expect(copy).toHaveLength(1);expect(copy[0].own).toBe(false);expect(copy[0].attachments).toEqual(sent.attachments);
        await received.goto("/de/school/messages?thread="+id);
        await expect(received.locator(".school-shell")).toHaveAttribute("data-persona","teacher");
        const bubble=received.locator(".comms-message[data-own=false]").filter({has:received.locator('audio[src*="'+media.id+'"]')});
        await expect(bubble).toBeVisible({timeout:30000});
        await bubble.getByRole("button",{name:"Sprachnachricht abspielen",exact:true}).click();
        await expect.poll(()=>bubble.locator("audio").evaluate(el=>(el as HTMLAudioElement).currentTime)).toBeGreaterThan(0);
        await expect(bubble.locator(".chat-voice-track")).toHaveAttribute("data-wave","true");
        await received.screenshot({path:info.outputPath("recipient-playback.png")});
        await fixtureApi(school,root+"/media/"+media.id,{token:await school.bearer("guardian-other","guardian"),persona:"guardian",status:404});
      }finally{await receiver.close();}
      writeFileSync(info.outputPath("w30-media-retry-witness.json"),JSON.stringify({putAttempts,actualPuts,postAttempts,actualPosts,finals,exactRetry:true,recipientPlayback:true,outsiderDenied:true}));
    }finally{await context.close();}
  }finally{await school.close();}
});

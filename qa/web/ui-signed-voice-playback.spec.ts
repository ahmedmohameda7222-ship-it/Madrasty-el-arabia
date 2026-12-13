import {createHash,randomUUID} from "node:crypto";
import {open,rename,writeFile} from "node:fs/promises";
import {expect,test,type Browser,type TestInfo,type Request as BrowserRequest} from "@playwright/test";
import {chatMessage,deliveryAckInput,deliveryAckReceipt,threadReaderState} from "../../packages/contracts/src/comms/messages";
import {mediaUploadGrant,mediaUploadState} from "../../packages/contracts/src/comms/chatMedia";
import {setUpCalendar} from "../fixtures/calendar";
import {schoolFixtures} from "../fixtures/school";
import {fixtureApi} from "../support/api";
import {browserOptionsFor} from "../support/editor-platform";
import {localOrigin} from "../support/target";

const adapter=process.env.QA_V3_SIGNED_VOICE_PLAYBACK_ADAPTER??"web";
const storageOrigin="https://127.0.0.1:55425";
const firstPartyOnly=process.env.QA_V3_WI_RETEST_ORACLE_ONLY==="1";
const rate=16_000,seconds=8,frames=rate*seconds;
const title="QA synthetischer Testton";
const fmt=(n:number)=>"0:"+String(Math.floor(n)).padStart(2,"0");
const copy={
  de:{play:"Sprachnachricht abspielen",pause:"Sprachnachricht pausieren",seek:"Wiedergabeposition"},
  ar:{play:"تشغيل الرسالة الصوتية",pause:"إيقاف التشغيل مؤقتًا",seek:"موضع التشغيل"},
};
const hash=(data:Buffer)=>createHash("sha256").update(data).digest("hex");

function pcm(){
  const raw=Buffer.alloc(44+frames*2);
  raw.write("RIFF",0);raw.writeUInt32LE(raw.length-8,4);
  raw.write("WAVEfmt ",8);raw.writeUInt32LE(16,16);
  raw.writeUInt16LE(1,20);raw.writeUInt16LE(1,22);
  raw.writeUInt32LE(rate,24);raw.writeUInt32LE(rate*2,28);
  raw.writeUInt16LE(2,32);raw.writeUInt16LE(16,34);
  raw.write("data",36);raw.writeUInt32LE(raw.length-44,40);
  for(let i=0;i<frames;i++){
    const amplitude=i<frames/2?4000:18000;
    raw.writeInt16LE(Math.round(amplitude*Math.sin(2*Math.PI*440*i/rate)),44+2*i);
  }
  return raw;
}

async function signedVoice({browser,browserName}:{browser:Browser;browserName:string},info:TestInfo,compareStartup=false){
  test.setTimeout(compareStartup?230_000:150_000);
  expect(["web","android","ios"]).toContain(adapter);
  expect(browserName).toBe(adapter==="ios"?"webkit":"chromium");
  expect(localOrigin).toBe("http://127.0.0.1:4300");
  if(!process.env.NODE_EXTRA_CA_CERTS||process.env.NODE_TLS_REJECT_UNAUTHORIZED==="0"){
    throw Error("The isolated trusted Web voice runner's CA is required");
  }
  const school=schoolFixtures();
  try{
    await school.seed();
    await setUpCalendar(school,await school.bearer("admin","admin"));
    const sender={token:await school.bearer("guardian-ar","guardian"),persona:"guardian"} as const;
    const recipient={token:await school.bearer("teacher","teacher"),persona:"teacher"} as const;
    const contacts=(await fixtureApi(school,"/directory",sender)).payload.data;
    const target=contacts.find((item:{displayName:string})=>item.displayName==="يوسف عبد الرحمن محمود")?.target;
    expect(target).toBeTruthy();
    const id=(await fixtureApi(school,"/threads",{...sender,method:"POST",key:randomUUID(),
      body:{target},status:[200,201]})).payload.data.threadId;
    const thread="/threads/"+id,raw=pcm();
    // Set up exactly one deterministic record through the normal isolated signed
    // grant + Storage PUT + finalize + message protocol. The tested browser
    // session only reads and never creates, uploads, edits, or sends.
    const grant=mediaUploadGrant.parse((await fixtureApi(school,thread+"/uploads",{...sender,method:"POST",
      key:randomUUID(),body:{mediaKind:"voice",mime:"audio/wav",bytes:raw.length},status:201})).payload.data);
    const url=new URL(grant.url);
    if(url.origin!==storageOrigin||url.username||url.password||url.hash||
      url.pathname!=="/storage/v1/object/upload/sign/madrasty-chat-voice-staging/"+grant.uploadId+".wav"||!url.searchParams.get("token")){
      throw Error("Signed upload was not confined to the isolated voice bucket");
    }
    const uploaded=await fetch(url,{method:"PUT",body:new Uint8Array(raw),headers:{"content-type":"audio/wav"},
      redirect:"error",signal:AbortSignal.timeout(20_000)}).catch(()=>{throw Error("Isolated signed voice setup transfer failed");});
    expect(uploaded.ok).toBe(true);
    await uploaded.body?.cancel();
    const finalized=mediaUploadState.parse((await fixtureApi(school,thread+"/uploads/"+grant.uploadId,{...sender,method:"POST",
      key:grant.uploadId,body:{action:"finalize"}})).payload.data);
    expect(finalized).toEqual({state:"ready",mediaId:grant.uploadId});
    const key=randomUUID();
    const sent=chatMessage.parse((await fixtureApi(school,thread+"/messages",{...sender,method:"POST",key,status:201,
      body:{clientMessageId:key,body:title,attachmentIds:[grant.uploadId]}})).payload.data);
    expect(sent.attachments).toHaveLength(1);
    expect(sent.attachments[0]).toMatchObject({id:grant.uploadId,kind:"voice",contentType:"audio/wav",durationMs:seconds*1000,bytes:raw.length});
    const read=async(actor:typeof recipient|typeof sender=recipient)=>chatMessage.array().parse(
      (await fixtureApi(school,thread+"/messages?limit=30&timeline=true",actor)).payload.data);
    // Record the legitimate delivery acknowledgement through the real provider
    // once before measuring playback. The app can repeat this idempotently for a
    // freshly mounted incoming Timeline; it is not a content/media mutation.
    const ack=deliveryAckReceipt.parse((await fixtureApi(school,thread+"/delivery-acks",{...recipient,method:"POST",
      body:{messageIds:[sent.id]}})).payload.data);
    expect(ack.accepted).toBe(1);
    // Seed existing authorized read-through once so playing need not emit a
    // chat-receipt PATCH; this is never accomplished by mocking a response.
    const reader=threadReaderState.parse((await fixtureApi(school,thread+"/state",{...recipient,method:"PATCH",
      body:{readThroughSeq:sent.sequence}})).payload.data);
    expect(reader.readThroughSeq).toBe(sent.sequence);
    const baseline=await read();
    expect(baseline).toHaveLength(1);
    expect(baseline[0]).toMatchObject({id:sent.id,own:false,attachments:sent.attachments});
    const senderBaseline=await read(sender);
    expect(senderBaseline).toHaveLength(1);
    expect(senderBaseline[0]).toMatchObject({id:sent.id,counterpartDelivered:true,counterpartRead:true});
    const ackPath="/api/v1"+thread+"/delivery-acks";
    const mediaPath="/api/v1"+thread+"/media/"+grant.uploadId;
    const independent=await fetch(localOrigin+mediaPath,{headers:{authorization:"Bearer "+recipient.token,"x-school-persona":"teacher"},
      redirect:"error",signal:AbortSignal.timeout(12_000)});
    expect(independent.status).toBe(200);
    expect(independent.headers.get("content-type")).toBe("audio/wav");
    const downloaded=Buffer.from(await independent.arrayBuffer());
    expect(downloaded.length).toBe(raw.length);
    expect(hash(downloaded)).toBe(hash(raw));
    expect(downloaded.readUInt32LE(40)/(downloaded.readUInt32LE(24)*2)).toBe(seconds);
    const wire=adapter==="ios"&&process.env.QA_V3_WI_AUDIO_WIRE==="1";
    const wireTarget=process.env.QA_WI_AUDIO_WIRE_TARGET,wireLog=process.env.QA_WI_AUDIO_WIRE_LOG;
    const setWirePhase=async(phase:string)=>{
      if(!wire||!wireTarget)return;
      try{
        const marker=wireTarget+".next";
        await writeFile(marker,createHash("sha256").update(mediaPath).digest("hex")+" "+phase+"\n",{mode:0o600});
        await rename(marker,wireTarget);
      }catch{console.error("WI transport trace unavailable: could not mark synthetic phase.");}
    };
    const serverWire=async()=>{
      if(!wireLog)return [];
      try{
        const h=await open(wireLog,"r");
        try{
          const bytes=Buffer.alloc(16*1024);
          const {bytesRead}=await h.read(bytes,0,bytes.length,0);
          return bytes.subarray(0,bytesRead).toString("utf8").split("\n").flatMap(row=>{
            try{
              const v=JSON.parse(row);
              if(!["de-original","ar-original","de-controls","ar-controls","de-fresh-mouse","ar-fresh-mouse","de-direct-node","ar-direct-node","de-fresh-clone","ar-fresh-clone","de-app-capture","ar-app-capture","de-wave-delay","ar-wave-delay","de-wave-immediate","ar-wave-immediate"].includes(v.phase)||
                !["audio","empty","video","other","absent"].includes(v.type)||!["single","other","none"].includes(v.range)||
                !["flushed-to-os","closed-before-finish"].includes(v.terminal)||!["chunked","identity","other","absent"].includes(v.transfer))return [];
              const numeric=(n:unknown)=>typeof n==="number"&&Number.isSafeInteger(n)&&n>=0?n:null;
              return [{n:numeric(v.n),phase:v.phase,type:v.type,range:v.range,started:numeric(v.started),finished:numeric(v.finished),
                terminal:v.terminal,bodyBytes:numeric(v.bodyBytes),status:numeric(v.status),length:numeric(v.length),
                metaLength:numeric(v.metaLength),transfer:v.transfer}];
            }catch{return [];}
          });
        }finally{await h.close();}
      }catch{return [];}
    };

    // Diagnostic only, after the real signed WI player has failed its unchanged
    // oracle. No app content, authorized route, cookie, player source, or
    // provider response is modified. The comparison pages are inert.
    // First-party player stays untouched. This comparator runs only after a
    // real failure; it cannot provide acceptance evidence or replace the player.
    async function compareWebKitInApp(page:import("@playwright/test").Page,selector:string){
      const samples=await page.evaluate(async ({path,selector})=>{
        const actual=document.querySelector(selector)?.querySelector("audio");
        if(!actual||new URL(actual.src).pathname!==path)return {stage:"original-missing"};
        const trace=Reflect.get(window,"__qaWiAppAudioTrace");
        const parent=actual.parentElement!;
        const root= document.createElement("section");
        root.dataset.qaWiAudioComparator="true";
        root.style.cssText="position:fixed;inset:10px auto auto 10px;z-index:2147483647;background:white;color:black;padding:8px";
        document.body.appendChild(root);
        const events:{mode:string;event:string;t:number;at:number;duration:number;position:number;error:number|null;bytes?:number}[]=[];
        const active:HTMLAudioElement[]=[];
        for(const mode of ["touch","mouse"] as const){
          const hidden=true,wave=true;
          const audio=document.createElement("audio"), button=document.createElement("button");
          audio.preload=actual.preload;audio.hidden=hidden;audio.src=path;button.textContent="WI comparator "+mode;
          // Visible controls do not deliberately expose the hidden probe.
          // All comparisons use the existing protected address and ambient sign-in.
          parent.appendChild(audio);
          root.appendChild(button);active.push(audio);
          const sample=(event:string,bytes?:number)=>{
            if(events.filter(row=>row.mode===mode).length<20)events.push({mode,event,t:performance.now(),at:Date.now(),
              duration:audio.duration,position:audio.currentTime,error:audio.error?.code??null,bytes});
          };
          for(const event of ["loadstart","loadedmetadata","durationchange","playing","timeupdate","ended","stalled","error"])
            audio.addEventListener(event,()=>sample(event));
          button.addEventListener("click",event=>{
            event.stopPropagation();
            sample(event.isTrusted?"trusted-click":"untrusted-click");
            for(const other of active)if(other!==audio)other.pause();
            void audio.play().then(async()=>{
              sample("play-resolved");
              if(wave){
                const response=await fetch(path,{cache:"no-store",credentials:"same-origin",signal:AbortSignal.timeout(5_000)});
                const buffer=await response.arrayBuffer();
                sample("wave-finished",buffer.byteLength);
              }
            }).catch(()=>sample("play-or-wave-rejected"));
          });
        }
        Reflect.set(window,"__qaWiAudioComparators",{events,active,root});
        return {stage:"ready",originalTrace:trace?.entries??[],originalNodeStillMounted:trace?.original===actual,
          originalHidden:actual.hidden,originalPreload:actual.preload,
          originalVisibility:document.visibilityState,originalAttached:actual.isConnected};
      },{path:mediaPath,selector});
      try{
        if(samples.stage==="ready")for(const mode of ["touch","mouse"]){
          const control=page.getByRole("button",{name:"WI comparator "+mode,exact:true});
          if(mode==="touch")await control.tap({timeout:2000});else await control.click({timeout:2000});
          await page.waitForTimeout(750);
        }
      }finally{
        const result=await page.evaluate(()=>{
          const probe=Reflect.get(window,"__qaWiAudioComparators");if(!probe)return [];
          for(const audio of probe.active){audio.pause();audio.remove();}
          probe.root.remove();
          return probe.events;
        }).catch(()=>[]);
        console.error("WI same-document native comparison: "+JSON.stringify({samples,result}));
      }
    }
    const observations=[];
    let actualTouchPlayingFailed=false;
    async function checkLocale(locale:"de"|"ar",inputDiagnostic?:"mouse"|"touch"|"direct-node"|"fresh-clone"|"app-capture"|"wave-delay"|"wave-immediate",startup?:"heavy"|"passive"){
      const ctx=await browser.newContext({...browserOptionsFor(adapter),baseURL:localOrigin,serviceWorkers:"block"});
      let writes=0,successfulMediaReads=0,allowedAckRequests=0,successfulAcks=0,ackFailures=0;
      const unexpectedWrites:string[]=[];
      const mediaResponses:Array<{status:number;range:boolean;length:number|null;metaLength:number|null;encoding:string}>=[];
      let mediaRequestsFailed=0;
      try{
        await ctx.addCookies([{name:"madrasty-session",value:recipient.token,url:localOrigin,httpOnly:true,sameSite:"Lax"},
          {name:"madrasty-ui-locale",value:locale,url:localOrigin},
          {name:"madrasty-csrf",value:randomUUID().replaceAll("-","").repeat(2),url:localOrigin,sameSite:"Lax"}]);
        await ctx.route(()=>true,async route=>{
          const request=route.request(),u=new URL(request.url());
          if(!["GET","HEAD","OPTIONS"].includes(request.method())&&
            ((u.origin===localOrigin&&u.pathname.startsWith("/api/v1/"))||u.pathname.startsWith("/storage/v1/"))){
            let ackBody:unknown;
            if(u.origin===localOrigin&&u.pathname===ackPath&&request.method()==="POST"){
              try{ackBody=request.postDataJSON();}catch{/* Fail closed below. */}
            }
            const parsed=deliveryAckInput.safeParse(ackBody);
            if(parsed.success&&parsed.data.messageIds.length===1&&parsed.data.messageIds[0]===sent.id&&
              request.headers()["x-school-persona"]==="teacher"&&allowedAckRequests===0){
              allowedAckRequests++;
              await route.continue();
              return;
            }
            const family=u.pathname===ackPath?"delivery-ack":u.pathname==="/api/v1/auth/session"?"session":
              u.pathname===("/api/v1"+thread+"/state")?"thread-state":u.pathname.startsWith("/storage/v1/")?"storage":"other-api";
            unexpectedWrites.push(request.method()+":"+family);
            writes++;await route.abort("failed");return;
          }
          await route.continue();
        });
        const page=await ctx.newPage();
        const wireRows:object[]=[];
        if(wire){
          const requestIds=new WeakMap<BrowserRequest,{n:number;kind:string;range:string}>();
          let sequence=0;
          const add=(request:BrowserRequest,event:string,data:object={})=>{
            if(wireRows.length>=96||request.method()!=="GET")return;
            const u=new URL(request.url());
            if(u.origin!==localOrigin||u.pathname!==mediaPath||u.search)return;
            let info=requestIds.get(request);
            if(!info){
              const type=request.resourceType(),h=request.headers().range;
              info={n:++sequence,kind:["media","fetch","xhr","other"].includes(type)?type:"other",
                range:/^bytes=\d{1,8}-\d{0,8}$/.test(h??"")?"single":h?"other":"none"};
              requestIds.set(request,info);
            }
            wireRows.push({...info,event,at:Date.now(),...data});
          };
          const size=(n:string|undefined)=>/^\d{1,8}$/.test(n??"")?Number(n):null;
          page.on("request",r=>add(r,"start"));
          page.on("response",p=>{
            const h=p.headers(),te=h["transfer-encoding"];
            add(p.request(),"response",{status:p.status(),length:size(h["content-length"]),metaLength:size(h["media-content-length"]),
              transfer:te==="chunked"||te==="identity"?te:te?"other":"absent"});
          });
          page.on("requestfinished",r=>add(r,"finish"));
          page.on("requestfailed",r=>add(r,"fail"));
          await setWirePhase(locale+(inputDiagnostic?(inputDiagnostic==="mouse"?"-fresh-mouse":inputDiagnostic==="touch"?"-original":"-"+inputDiagnostic):"-original"));
        }

        page.on("requestfailed",request=>{
          const u=new URL(request.url());
          if(u.origin===localOrigin&&u.pathname===mediaPath&&request.method()==="GET")mediaRequestsFailed++;
        });
        page.on("response",async response=>{
          const u=new URL(response.url());
          if(u.origin===localOrigin&&u.pathname===ackPath&&response.request().method()==="POST"){
            try{
              const receipt=deliveryAckReceipt.parse((await response.json()).data);
              if(response.status()===200&&receipt.accepted===1)successfulAcks++;else ackFailures++;
            }catch{ackFailures++;}
          }
          if(u.origin===localOrigin&&u.pathname===mediaPath&&response.request().method()==="GET"){
            if([200,206].includes(response.status()))successfulMediaReads++;
            if(mediaResponses.length<8){
              const h=response.headers(),requested=response.request().headers();
              const size=(raw:string|undefined)=>typeof raw==="string"&&/^\d{1,8}$/.test(raw)?Number(raw):null;
              const encoding=h["content-encoding"]??"absent";
              mediaResponses.push({status:response.status(),range:!!requested.range,
                length:size(h["content-length"]),metaLength:size(h["media-content-length"]),
                encoding:["absent","identity","gzip","br","deflate"].includes(encoding)?encoding:"other"});
            }
          }
        });
        await page.goto("/"+locale+"/school/messages?thread="+id,{waitUntil:"domcontentloaded"});
        const shell=page.locator(".school-shell");
        await expect(shell).toHaveAttribute("data-platform",adapter,{timeout:20_000});
        await expect(shell).toHaveAttribute("data-persona","teacher");
        await expect(shell).toHaveAttribute("data-view","thread");
        const bubble=page.locator(".comms-message-area .comms-message[data-own=false][id="+JSON.stringify("message-"+sent.id)+"]");
        await expect(bubble.getByText(title,{exact:true})).toBeVisible();
        const playerSelector=".comms-message-area .comms-message[data-own=false][id="+JSON.stringify("message-"+sent.id)+"] .chat-voice-preview";
        const player=bubble.locator(".chat-voice-preview");
        const controls=copy[locale];
        const play=player.getByRole("button",{name:controls.play,exact:true});
        const pause=player.getByRole("button",{name:controls.pause,exact:true});
        const seek=player.getByRole("slider",{name:controls.seek,exact:true});
        const audio=player.locator("audio");
        await expect(audio).toHaveCount(1);
        expect(await audio.evaluate((el,expectedPath)=>new URL((el as HTMLAudioElement).src).pathname===expectedPath,mediaPath)).toBe(true);
        if(inputDiagnostic==="wave-delay"||inputDiagnostic==="wave-immediate"){
          if(!wire||successfulMediaReads!==0)throw Error("Cold WI waveform timing diagnostic needs an untouched signed document");
          await player.evaluate((panel,{path,holdMs})=>{
            const original=panel.querySelector("audio");
            if(!original||!original.paused||original.readyState!==0)throw Error("Original cold media missing");
            const realFetch=window.fetch;
            const events:object[]=[];
            let observed=0,release:(()=>void)|undefined;
            let timer=0;
            const trace=(kind:string)=>{
              if(events.length<28)events.push({kind,at:Date.now(),duration:original.duration,
                time:original.currentTime,ended:original.ended,ready:original.readyState});
            };
            for(const name of ["loadstart","durationchange","loadedmetadata","canplay","playing","timeupdate","ended","stalled","error"])
              original.addEventListener(name,()=>trace(name));
            const testFetch:typeof fetch=function(this:Window,...args:Parameters<typeof fetch>){
              const [target,options]=args;
              if(typeof target==="string"&&options?.cache==="no-store"&&options.credentials==="same-origin"&&
                (!options.method||options.method.toUpperCase()==="GET")){
                const parsed=new URL(target,location.href);
                if(parsed.origin===location.origin&&parsed.pathname===path&&!parsed.search&&++observed===1){
                  trace(holdMs?"wave-request-start-held":"wave-request-start-immediate");
                  if(!holdMs)return Reflect.apply(realFetch,this,args) as ReturnType<typeof fetch>;
                  return new Promise<void>(resolve=>{
                    release=resolve;
                    timer=window.setTimeout(resolve,holdMs);
                  }).then(()=>{
                    trace("wave-request-released");
                    return Reflect.apply(realFetch,this,args) as ReturnType<typeof fetch>;
                  });
                }
              }
              return Reflect.apply(realFetch,this,args) as ReturnType<typeof fetch>;
            };
            window.fetch=testFetch;
            Reflect.set(window,"__qaWiWaveDelay",()=>{
              window.clearTimeout(timer);release?.();
              if(window.fetch===testFetch)window.fetch=realFetch;
              return {events,observed,duration:original.duration,time:original.currentTime,ended:original.ended};
            });
          },{path:mediaPath,holdMs:inputDiagnostic==="wave-delay"?500:0});
          let observation:unknown;
          try{
            await play.tap({timeout:3000});
            await page.waitForTimeout(950);
          }finally{
            observation=await page.evaluate(()=>Reflect.get(window,"__qaWiWaveDelay")?.());
            console.error("WI waveform hold diagnostic: "+JSON.stringify({
              locale,inputDiagnostic,observation,browser:wireRows,server:await serverWire(),
            }));
          }
          return; // the original first-party failure remains authoritative
        }
        if(inputDiagnostic==="direct-node"||inputDiagnostic==="fresh-clone"||inputDiagnostic==="app-capture"){
          if(!wire||successfulMediaReads!==0)throw Error("Cold WI probe needs an untouched signed document");
          await player.evaluate((panel,{variant,name})=>{
            const original=panel.querySelector("audio");
            if(!original||!original.paused||original.readyState!==0)throw Error("Original cold media missing");
            const candidate=variant==="fresh-clone"?original.cloneNode(false) as HTMLAudioElement:original;
            if(candidate!==original)original.parentElement!.append(candidate);
            const existing=[...panel.querySelectorAll("button")].find(node=>node.getAttribute("aria-label")===name);
            const button=variant==="app-capture"?existing:document.createElement("button");
            if(!button)throw Error("Exact original app Play missing");
            if(variant!=="app-capture"){
              button.type="button";button.textContent="WI cold diagnostic Play";
              button.style.cssText="position:fixed;inset:10px auto auto 10px;z-index:2147483647";
              document.body.append(button);
            }
            const events:object[]=[];
            let trusted=false;
            const trace=(kind:string)=>{
              if(events.length>=30)return;
              events.push({kind,at:Date.now(),duration:candidate.duration,time:candidate.currentTime,
                ready:candidate.readyState,network:candidate.networkState,paused:candidate.paused,ended:candidate.ended,
                error:candidate.error?.code??null});
            };
            for(const event of ["loadstart","durationchange","loadedmetadata","canplay","playing","timeupdate","seeked","pause","ended","stalled","error"])
              candidate.addEventListener(event,()=>trace(event));
            button.addEventListener("click",event=>{
              trusted=event.isTrusted;
              trace(trusted?"trusted-press":"untrusted-press");
              if(variant==="app-capture")event.stopImmediatePropagation();
              // Keep native button default focus and the real control geometry.
              // Only this diagnostic bypasses the application's delegated callback.
              const activated=Reflect.apply(HTMLMediaElement.prototype.play,candidate,[]) as Promise<void>;
              void activated.then(()=>trace("play-resolved"),()=>trace("play-rejected"));
            },{once:true,capture:variant==="app-capture"});
            Reflect.set(window,"__qaWiColdNode",()=>({events,trusted,same:candidate===original,
              attached:candidate.isConnected&&original.isConnected,duration:candidate.duration,time:candidate.currentTime,
              ended:candidate.ended,usable:candidate.readyState>=2}));
          },{variant:inputDiagnostic,name:controls.play});
          try{
            const trigger=inputDiagnostic==="app-capture"?play:page.getByRole("button",{name:"WI cold diagnostic Play",exact:true});
            await trigger.tap({timeout:3000});
            await page.waitForFunction(()=>{const state=Reflect.get(window,"__qaWiColdNode")?.();return state?.ended||state?.time>=.8;},
              null,{timeout:3500}).catch(()=>undefined);
          }finally{
            const node=await page.evaluate(()=>Reflect.get(window,"__qaWiColdNode")?.());
            console.error("WI cold mounted-node observation: "+JSON.stringify({
              locale,inputDiagnostic,node,browser:wireRows,server:await serverWire(),
            }));
          }
          return; // diagnostics can never produce a passed locale or acceptance manifest
        }
        const passiveStartup=adapter==="ios"&&(startup?startup==="passive":
          !inputDiagnostic&&process.env.QA_V3_WI_PASSIVE_STARTUP==="1");
        if(passiveStartup||startup){
          expect(successfulMediaReads).toBe(0);
          expect(await audio.evaluate(node=>{
            const el=node as HTMLAudioElement;
            return el.paused&&el.readyState===0;
          })).toBe(true);
          await play.evaluate((button,usePassive)=>{
            const original=button.closest(".chat-voice-preview")!.querySelector("audio")!;
            const proof={tap:false,click:false};
            button.addEventListener("touchstart",event=>{proof.tap=event.isTrusted;},{passive:true,capture:true,once:true});
            button.addEventListener("click",event=>{proof.click=event.isTrusted;},{passive:true,capture:true,once:true});
            Reflect.set(window,"__qaVoiceStartupProof",proof);
            if(!usePassive)return;
            type Outcome="progress"|"ended"|"error"|"timed-out";
            let settled=false,resolve!:(outcome:Outcome)=>void;
            const threshold=new Promise<Outcome>(done=>{resolve=done;});
            const stop=(outcome:Outcome)=>{
              if(settled)return;
              settled=true;
              original.removeEventListener("timeupdate",tick);
              original.removeEventListener("ended",ended);
              original.removeEventListener("error",failed);
              resolve(outcome);
            };
            function tick(){if(original.currentTime>=.7)stop("progress");}
            function ended(){stop("ended");}
            function failed(){stop("error");}
            original.addEventListener("timeupdate",tick,{passive:true});
            original.addEventListener("ended",ended,{once:true});
            original.addEventListener("error",failed,{once:true});
            Reflect.set(window,"__qaVoiceStartupGate",(ms:number)=>new Promise<Outcome>(done=>{
              const timer=window.setTimeout(()=>stop("timed-out"),ms);
              void threshold.then(outcome=>{window.clearTimeout(timer);done(outcome);});
            }));
          },passiveStartup);
        }
        const readEvents=async()=>await page.evaluate(()=>
          Reflect.get(window,"__qaSignedVoiceSeekEvents") as {inputs:number;trusted:number;last:number|null;seeking:number;seeked:number;loads:number;emptied:number;sameElement:boolean});
        await player.evaluate((panel,wi)=>{
          if(wi){
            const original=panel.querySelector("audio")!;
            const entries:unknown[]=[];
            const log=(event:string)=>{
              if(entries.length>=60)return;
              const audio=panel.querySelector("audio");
              const track=panel.querySelector(".chat-voice-track");
              entries.push({event,t:performance.now(),at:Date.now(),original:audio===original,connected:original.isConnected,
                visibility:document.visibilityState,duration:original.duration,position:original.currentTime,
                wave:track?.getAttribute("data-wave")==="true",network:original.networkState,ready:original.readyState});
            };
            for(const event of ["loadstart","loadedmetadata","loadeddata","canplay","play","playing","timeupdate","pause",
              "durationchange","ended","seeking","seeked","stalled","suspend","error","abort","emptied"])
                original.addEventListener(event,()=>log(event));
            panel.addEventListener("click",event=>log(event.isTrusted?"trusted-click":"other-click"),true);
            panel.addEventListener("pointerdown",event=>{
              const type=event.pointerType;
              log("pointerdown:"+(event.isTrusted?"trusted:":"other:")+(
                type==="mouse"||type==="touch"||type==="pen"?type:"unknown"));
            },true);
            panel.addEventListener("touchstart",event=>log(event.isTrusted?"trusted-touchstart":"other-touchstart"),true);
            new MutationObserver(records=>{
              for(const record of records){
                const element=record.target as HTMLElement;
                if(record.type==="attributes")log("changed:"+record.attributeName);
                else if([...record.addedNodes,...record.removedNodes].some(node=>
                  node===original||(node instanceof Element&&node.matches("audio,.chat-voice-wave"))))
                  log(element.tagName==="DIV"?"player-child-change":"audio-child-change");
              }
            }).observe(panel,{childList:true,subtree:true,attributes:true,attributeFilter:["src","hidden","preload","data-wave"]});
            Reflect.set(window,"__qaWiAppAudioTrace",{original,entries});log("attached");
          }

          const input=panel.querySelector<HTMLInputElement>("input[type=range]")!;
          const audio=panel.querySelector("audio")!;
          const events={inputs:0,trusted:0,last:null as number|null,seeking:0,seeked:0,loads:0,emptied:0,
            get sameElement(){return audio.isConnected&&panel.querySelector("audio")===audio;}};
          audio.addEventListener("loadstart",()=>{events.loads++;});
          audio.addEventListener("emptied",()=>{events.emptied++;});
          input.addEventListener("input",event=>{
            events.inputs++;
            if(event.isTrusted){events.trusted++;events.last=input.valueAsNumber;}
          });
          audio.addEventListener("seeking",()=>{events.seeking++;});
          audio.addEventListener("seeked",()=>{events.seeked++;});
          Reflect.set(window,"__qaSignedVoiceSeekEvents",events);
        },adapter==="ios"&&!passiveStartup);
        type Sample={t:number;actual:number;duration:number;position:number;max:number;said:string;label:string;
          paused:boolean;seeking:boolean;seekableEnd:number;bufferedEnd:number;networkState:number;readyState:number;ended:boolean;mediaError:number|null;bars:number;lit:number;muted:number;low:number;high:number;playedStyle:boolean};
        const sample=():Promise<Sample>=>player.evaluate(panel=>{
          const a=panel.querySelector("audio")!,r=panel.querySelector<HTMLInputElement>("input[type=range]")!;
          const bars=Array.from(panel.querySelectorAll<HTMLElement>(".chat-voice-wave span"));
          const lit=bars.filter(bar=>bar.dataset.played==="true");
          const muted=bars.filter(bar=>bar.dataset.played==="false");
          return {t:performance.now(),actual:a.currentTime,duration:a.duration,position:r.valueAsNumber,max:Number(r.max),
            said:r.getAttribute("aria-valuetext")??"",label:panel.querySelector(".chat-voice-time")?.textContent??"",
            paused:a.paused,seeking:a.seeking,seekableEnd:a.seekable.length?a.seekable.end(a.seekable.length-1):0,
            bufferedEnd:a.buffered.length?a.buffered.end(a.buffered.length-1):0,networkState:a.networkState,
            readyState:a.readyState,ended:a.ended,mediaError:a.error?.code??null,bars:bars.length,lit:lit.length,muted:muted.length,
            low:bars.slice(4,16).reduce((sum,bar)=>sum+bar.getBoundingClientRect().height,0)/12,
            high:bars.slice(24,36).reduce((sum,bar)=>sum+bar.getBoundingClientRect().height,0)/12,
            playedStyle:!!lit[0]&&!!muted[0]&&getComputedStyle(lit[0]).opacity==="1"&&
              Number(getComputedStyle(muted[0]).opacity)<1&&getComputedStyle(lit[0]).color!==getComputedStyle(muted[0]).color};
        });
        function agrees(s:Sample,tolerance=.13){
          const expected=Math.ceil(s.bars*s.position/seconds);
          const time=fmt(s.position)+" / "+fmt(seconds);
          return Math.abs(s.duration-seconds)<.03&&s.max===seconds&&Math.abs(s.actual-s.position)<=tolerance&&
            s.said===time&&s.label===time&&s.bars===40&&Math.abs(s.lit-expected)<=1&&s.lit+s.muted===40&&
            s.high>s.low*3&&s.playedStyle;
        }
        const readPhase=async(phase:string,predicate:(s:Sample)=>boolean,startupDeadline?:number)=>{
          let result:Sample|undefined;
          try{
            if(startupDeadline!==undefined){
              const until=startupDeadline-Date.now();
              const gate=until>0?await page.evaluate(ms=>Reflect.get(window,"__qaVoiceStartupGate")(ms),until):"timed-out";
              if(gate!=="progress"){
                result=await sample();
                expect(gate,"Exact original signed audio must genuinely reach the existing playing threshold").toBe("progress");
              }
            }
            await expect.poll(async()=>{result=await sample();return agrees(result)&&predicate(result);},
              {timeout:startupDeadline===undefined?8_000:Math.max(1,startupDeadline-Date.now()),intervals:[50,100,150]}).toBe(true);
          }catch(error){
            console.error("Signed voice phase "+locale+"/"+(startup?"observer-"+startup+"/":inputDiagnostic?"fresh-"+inputDiagnostic+"/":"primary/")+phase+": "+JSON.stringify({
              state:result,events:await readEvents(),mediaResponses,mediaRequestsFailed,unexpectedWrites:unexpectedWrites.slice(0,5),allowedAckRequests,successfulAcks,ackFailures,
            }));
            if(adapter==="ios"&&phase==="playing"&&!startup&&!passiveStartup&&!inputDiagnostic&&!firstPartyOnly){
              actualTouchPlayingFailed=true;
              await setWirePhase(locale+"-controls");
              await compareWebKitInApp(page,playerSelector).catch(()=>{});
            }
            if(inputDiagnostic&&phase==="playing"){
              const native=await page.evaluate(()=>Reflect.get(window,"__qaWiAppAudioTrace")?.entries??[]);
              console.error("WI real signed fresh "+inputDiagnostic+" failed: "+JSON.stringify(native));
            }
            if(wire)console.error("WI protected synthetic HTTP observation: "+JSON.stringify({
              locale,inputDiagnostic:inputDiagnostic??"touch",phase,browser:wireRows,server:await serverWire(),
            }));
            throw error;
          }
          return result!;
        };
        // A final native timeupdate can arrive shortly after pause. Establish
        // exact cursor/time/bin convergence before measuring a frozen period.
        const fullyPaused=(s:Sample)=>s.paused&&!s.seeking&&Math.abs(s.actual-s.position)<.035&&
          s.lit===Math.ceil(s.bars*s.actual/seconds);
        const activate=async(control:typeof play)=>adapter==="web"||inputDiagnostic==="mouse"?await control.click():await control.tap();
        await activate(play);
        const running=await readPhase("playing",s=>!s.paused&&s.actual>=.7&&s.actual<2.8,passiveStartup?Date.now()+8_000:undefined);
        if(startup||passiveStartup)expect(await page.evaluate(()=>Reflect.get(window,"__qaVoiceStartupProof"))).toEqual({tap:true,click:true});
        if(startup)console.error("WI signed observer startup "+locale+"/"+startup+": "+JSON.stringify({
          duration:running.duration,actual:running.actual,ready:running.readyState,ended:running.ended,
        }));
        if(inputDiagnostic){
          const native=await page.evaluate(()=>Reflect.get(window,"__qaWiAppAudioTrace")?.entries??[]);
          expect(native.some((entry:{event:string})=>entry.event==="pointerdown:trusted:"+inputDiagnostic||(inputDiagnostic==="touch"&&entry.event==="trusted-touchstart"))).toBe(true);
          await expect.poll(()=>successfulAcks).toBe(1);
          expect(allowedAckRequests).toBe(1);
          expect(ackFailures).toBe(0);
          expect(unexpectedWrites).toEqual([]);
          expect(writes).toBe(0);
          expect(await read()).toEqual(baseline);
          expect(await read(sender)).toEqual(senderBaseline);
          console.error("WI real signed fresh "+inputDiagnostic+" reaches original 8s playing predicate (diagnostic only): "+
            JSON.stringify({running,native}));
          return;
        }
        await activate(pause);
        const paused=await readPhase("settled-pause",s=>fullyPaused(s)&&s.actual>=running.actual-.05&&s.actual<3);
        // A measured wall-time observation, not an app-state synchronization sleep.
        await page.waitForTimeout(300);
        const still=await readPhase("stable-pause",fullyPaused);
        expect(still.t-paused.t).toBeGreaterThanOrEqual(250);
        expect(Math.abs(still.actual-paused.actual)).toBeLessThan(.035);
        expect(still.lit).toBe(paused.lit);
        const shot=async(stage:string)=>startup?undefined:player.screenshot({
          path:info.outputPath("signed-voice-"+adapter+"-"+locale+"-"+stage+".png"),animations:"disabled",
        });
        await shot("paused");
        await seek.scrollIntoViewIfNeeded();
        const preSeek=await readEvents();
        const box=await seek.boundingBox();
        expect(box&&box.width>44).toBeTruthy();
        const position={x:box!.width*.66,y:box!.height/2};
        if(adapter==="web")await seek.click({position});else await seek.tap({position});
        // Mobile engines map the same physical drag/tap to different range
        // values because the painted native thumb and logical track differ.
        // Lock the oracle to the actual trusted input value, not invented
        // percent-to-seconds geometry. Require a clear, interior seek with
        // real seek completion and room for the subsequent resume observation.
        const sought=await readPhase("seeked",s=>fullyPaused(s)&&s.actual>=seconds*.5&&s.actual<=seconds*.83);
        const seekEvents=await readEvents();
        expect(seekEvents.trusted).toBeGreaterThan(preSeek.trusted);
        expect(seekEvents.seeking).toBeGreaterThan(preSeek.seeking);
        expect(seekEvents.seeked).toBeGreaterThan(preSeek.seeked);
        expect(typeof seekEvents.last).toBe("number");
        expect(Math.abs(seekEvents.last!-sought.actual)).toBeLessThan(.035);
        expect(sought.actual-still.actual).toBeGreaterThan(2);
        expect(sought.lit).toBeGreaterThan(still.lit+10);
        await shot("seeked");
        await activate(play);
        const resumed=await readPhase("resumed",s=>!s.paused&&s.actual>sought.actual+.45&&s.lit>sought.lit);
        await activate(pause);
        const stopped=await readPhase("resumed-position",s=>fullyPaused(s)&&s.actual>=resumed.actual-.05);
        await shot("resumed-position");
        if(adapter==="ios"){
          const endEvents=await readEvents();
          expect(endEvents.sameElement).toBe(true);
          expect(endEvents.loads,"Seeking and resuming must not reinitialize native media").toBe(preSeek.loads);
          expect(endEvents.emptied).toBe(preSeek.emptied);
        }
        expect(successfulMediaReads).toBeGreaterThan(0);
        await expect.poll(()=>successfulAcks).toBe(1);
        expect(allowedAckRequests).toBe(1);
        expect(ackFailures).toBe(0);
        expect(unexpectedWrites.slice(0,5),"No writes apart from the exact idempotent recipient delivery ACK").toEqual([]);
        expect(writes).toBe(0);
        expect(await read()).toEqual(baseline);
        expect(await read(sender)).toEqual(senderBaseline);
        const round=(n:number)=>Math.round(n*1000)/1000;
        const trace=[running,paused,still,sought,resumed,stopped].map(s=>({
          tMs:Math.round(s.t-running.t),actual:round(s.actual),position:round(s.position),duration:round(s.duration),
          bars:s.bars,lit:s.lit,paused:s.paused,playedStyle:s.playedStyle,
        }));
        observations.push({locale,trace,successfulMediaReads,browserWrites:writes,
          idempotentDeliveryAcks:successfulAcks,trustedSeek:true});
      }finally{await ctx.close();}
    }
    if(compareStartup){
      for(const [locale,order] of [["de",["heavy","passive"]],["ar",["passive","heavy"]]] as const){
        for(const mode of order){
          try{
            await checkLocale(locale,undefined,mode);
            console.error("WI signed observer A/B "+locale+"/"+mode+": full strict journey passed (diagnostic only)");
          }catch(error){
            console.error("WI signed observer A/B "+locale+"/"+mode+": strict journey not verified ("+
              (error instanceof Error?error.name:"unknown")+")");
          }
        }
      }
      return; // diagnostics are never an acceptance screenshot or manifest producer.
    }
    for(const locale of ["de","ar"] as const){
      try{await checkLocale(locale);}
      catch(originalFailure){
        if(adapter==="ios"&&actualTouchPlayingFailed){
          if(wire){
            if(process.env.QA_V3_WI_COMPARE_WAVE_DELAY==="1"){
              for(const [lang,modes] of [["de",["wave-immediate","wave-delay"]],["ar",["wave-delay","wave-immediate"]]] as const)
                for(const mode of modes){
                  try{await checkLocale(lang,mode);}
                  catch(error){console.error("WI cold "+mode+" inconclusive: "+(error instanceof Error?error.name:"unknown"));}
                }
              throw originalFailure;
            }
            // Distinct cold documents; neither direct node nor clone can
            // substitute for the original first-party trusted control above.
            const modes=process.env.QA_V3_WI_DELAY_WAVE_ONLY==="1"?["wave-delay"] as const:
              process.env.QA_V3_WI_APP_BUTTON_CAPTURE==="1"?["app-capture"] as const:["direct-node","fresh-clone"] as const;
            for(const mode of modes){
              try{await checkLocale(locale,mode);}
              catch(error){console.error("WI cold "+mode+" inconclusive: "+(error instanceof Error?error.name:"unknown"));}
            }
            throw originalFailure;
          }
          // New context/document, identical protected source and routing, trusted
          // mouse only. Report observations but never replace WI touch evidence.
          let mouseReachedFullPlayback=false;
          try{await checkLocale(locale,"mouse");mouseReachedFullPlayback=true;}
          catch(error){console.error("WI fresh mouse comparator outcome: "+(error instanceof Error?error.name:"unknown"));}
          if(mouseReachedFullPlayback){
            // Distinguish mouse from a provider that became warm after the
            // original request. A second touch observation is diagnostic only.
            try{await checkLocale(locale,"touch");}
            catch(error){console.error("WI fresh warm-order touch comparator: "+(error instanceof Error?error.name:"unknown"));}
          }
        }
        throw originalFailure;
      }
    }
    await writeFile(info.outputPath("signed-voice-"+adapter+".json"),JSON.stringify({
      caseId:"UI-T11-09",candidate:process.env.GITHUB_SHA??null,fixture:school.run,adapter,scope:"signed-recipient-known-pcm-playback",durationMs:8000,frames,rate,
      fixturePcmSha256:hash(raw),browserName,recordingExercised:false,physicalDevice:false,observations,
    }));
  }finally{await school.close();}
}
test("UI-T11-09 signed known-duration voice can pause, seek and render real playback progression",
  async({browser,browserName},info)=>signedVoice({browser,browserName},info));
test("WI signed original playback startup observer A/B diagnostic only",async({browser,browserName},info)=>{
  test.skip(adapter!=="ios"||process.env.QA_V3_WI_COMPARE_STARTUP!=="1");
  await signedVoice({browser,browserName},info,true);
});

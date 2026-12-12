import {createHash,randomUUID} from "node:crypto";
import {writeFile} from "node:fs/promises";
import {expect,test} from "@playwright/test";
import {chatMessage,threadReaderState} from "../../packages/contracts/src/comms/messages";
import {mediaUploadGrant,mediaUploadState} from "../../packages/contracts/src/comms/chatMedia";
import {setUpCalendar} from "../fixtures/calendar";
import {schoolFixtures} from "../fixtures/school";
import {fixtureApi} from "../support/api";
import {browserOptionsFor} from "../support/editor-platform";
import {localOrigin} from "../support/target";

const adapter=process.env.QA_V3_SIGNED_VOICE_PLAYBACK_ADAPTER??"web";
const storageOrigin="https://127.0.0.1:55425";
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

test("UI-T11-09 signed known-duration voice can pause, seek and render real playback progression",async({browser,browserName},info)=>{
  test.setTimeout(150_000);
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
    const read=async()=>chatMessage.array().parse((await fixtureApi(school,thread+"/messages?limit=30&timeline=true",recipient)).payload.data);
    // Seed existing authorized read-through once so playing need not emit a
    // chat-receipt PATCH; this is never accomplished by mocking a response.
    const reader=threadReaderState.parse((await fixtureApi(school,thread+"/state",{...recipient,method:"PATCH",
      body:{readThroughSeq:sent.sequence}})).payload.data);
    expect(reader.readThroughSeq).toBe(sent.sequence);
    const baseline=await read();
    expect(baseline).toHaveLength(1);
    expect(baseline[0]).toMatchObject({id:sent.id,own:false,attachments:sent.attachments});
    const mediaPath="/api/v1"+thread+"/media/"+grant.uploadId;
    const independent=await fetch(localOrigin+mediaPath,{headers:{authorization:"Bearer "+recipient.token,"x-school-persona":"teacher"},
      redirect:"error",signal:AbortSignal.timeout(12_000)});
    expect(independent.status).toBe(200);
    expect(independent.headers.get("content-type")).toBe("audio/wav");
    const downloaded=Buffer.from(await independent.arrayBuffer());
    expect(downloaded.length).toBe(raw.length);
    expect(hash(downloaded)).toBe(hash(raw));
    expect(downloaded.readUInt32LE(40)/(downloaded.readUInt32LE(24)*2)).toBe(seconds);
    const observations=[];
    for(const locale of ["de","ar"] as const){
      const ctx=await browser.newContext({...browserOptionsFor(adapter),baseURL:localOrigin,serviceWorkers:"block"});
      let writes=0,successfulMediaReads=0;
      try{
        await ctx.addCookies([{name:"madrasty-session",value:recipient.token,url:localOrigin,httpOnly:true,sameSite:"Lax"},
          {name:"madrasty-ui-locale",value:locale,url:localOrigin}]);
        await ctx.route(()=>true,async route=>{
          const request=route.request(),u=new URL(request.url());
          if(!["GET","HEAD","OPTIONS"].includes(request.method())&&
            ((u.origin===localOrigin&&u.pathname.startsWith("/api/v1/"))||u.pathname.startsWith("/storage/v1/"))){
            writes++;await route.abort("failed");return;
          }
          await route.continue();
        });
        const page=await ctx.newPage();
        page.on("response",response=>{
          const u=new URL(response.url());
          if(u.origin===localOrigin&&u.pathname===mediaPath&&[200,206].includes(response.status())&&response.request().method()==="GET")successfulMediaReads++;
        });
        await page.goto("/"+locale+"/school/messages?thread="+id,{waitUntil:"domcontentloaded"});
        const shell=page.locator(".school-shell");
        await expect(shell).toHaveAttribute("data-platform",adapter,{timeout:20_000});
        await expect(shell).toHaveAttribute("data-persona","teacher");
        await expect(shell).toHaveAttribute("data-view","thread");
        const bubble=page.locator(".comms-message-area .comms-message[data-own=false][id="+JSON.stringify("message-"+sent.id)+"]");
        await expect(bubble.getByText(title,{exact:true})).toBeVisible();
        const player=bubble.locator(".chat-voice-preview");
        const controls=copy[locale];
        const play=player.getByRole("button",{name:controls.play,exact:true});
        const pause=player.getByRole("button",{name:controls.pause,exact:true});
        const seek=player.getByRole("slider",{name:controls.seek,exact:true});
        const audio=player.locator("audio");
        await expect(audio).toHaveCount(1);
        expect(await audio.evaluate((el,expectedPath)=>new URL((el as HTMLAudioElement).src).pathname===expectedPath,mediaPath)).toBe(true);
        type Sample={t:number;actual:number;duration:number;position:number;max:number;said:string;label:string;
          paused:boolean;seeking:boolean;bars:number;lit:number;muted:number;low:number;high:number;playedStyle:boolean};
        const sample=():Promise<Sample>=>player.evaluate(panel=>{
          const a=panel.querySelector("audio")!,r=panel.querySelector<HTMLInputElement>("input[type=range]")!;
          const bars=Array.from(panel.querySelectorAll<HTMLElement>(".chat-voice-wave span"));
          const lit=bars.filter(bar=>bar.dataset.played==="true");
          const muted=bars.filter(bar=>bar.dataset.played==="false");
          return {t:performance.now(),actual:a.currentTime,duration:a.duration,position:r.valueAsNumber,max:Number(r.max),
            said:r.getAttribute("aria-valuetext")??"",label:panel.querySelector(".chat-voice-time")?.textContent??"",
            paused:a.paused,seeking:a.seeking,bars:bars.length,lit:lit.length,muted:muted.length,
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
        const readPhase=async(predicate:(s:Sample)=>boolean)=>{
          let result:Sample|undefined;
          await expect.poll(async()=>{result=await sample();return agrees(result)&&predicate(result);},
            {timeout:8_000,intervals:[50,100,150]}).toBe(true);
          return result!;
        };
        const activate=async(control:typeof play)=>adapter==="web"?await control.click():await control.tap();
        await activate(play);
        const running=await readPhase(s=>!s.paused&&s.actual>=.7&&s.actual<2.8);
        await activate(pause);
        const paused=await readPhase(s=>s.paused&&!s.seeking&&s.actual>=running.actual-.05&&s.actual<3);
        // A measured wall-time observation, not an app-state synchronization sleep.
        await page.waitForTimeout(300);
        const still=await readPhase(s=>s.paused&&!s.seeking);
        expect(still.t-paused.t).toBeGreaterThanOrEqual(250);
        expect(Math.abs(still.actual-paused.actual)).toBeLessThan(.035);
        expect(still.lit).toBe(paused.lit);
        const shot=async(stage:string)=>player.screenshot({
          path:info.outputPath("signed-voice-"+adapter+"-"+locale+"-"+stage+".png"),animations:"disabled",
        });
        await shot("paused");
        const box=await seek.boundingBox();
        expect(box&&box.width>44).toBeTruthy();
        const position={x:box!.width*.66,y:box!.height/2};
        if(adapter==="web")await seek.click({position});else await seek.tap({position});
        const sought=await readPhase(s=>s.paused&&!s.seeking&&s.actual>=4.5&&s.actual<=6.0);
        expect(sought.lit).toBeGreaterThan(still.lit+10);
        await shot("seeked");
        await activate(play);
        const resumed=await readPhase(s=>!s.paused&&s.actual>sought.actual+.45&&s.lit>sought.lit);
        await activate(pause);
        const stopped=await readPhase(s=>s.paused&&!s.seeking&&s.actual>=resumed.actual-.05);
        await shot("resumed-position");
        expect(successfulMediaReads).toBeGreaterThan(0);
        expect(writes).toBe(0);
        expect(await read()).toEqual(baseline);
        const round=(n:number)=>Math.round(n*1000)/1000;
        const trace=[running,paused,still,sought,resumed,stopped].map(s=>({
          tMs:Math.round(s.t-running.t),actual:round(s.actual),position:round(s.position),duration:round(s.duration),
          bars:s.bars,lit:s.lit,paused:s.paused,playedStyle:s.playedStyle,
        }));
        observations.push({locale,trace,successfulMediaReads,browserWrites:writes});
      }finally{await ctx.close();}
    }
    await writeFile(info.outputPath("signed-voice-"+adapter+".json"),JSON.stringify({
      caseId:"UI-T11-09",adapter,scope:"signed-recipient-known-pcm-playback",durationMs:8000,frames,rate,
      fixturePcmSha256:hash(raw),browserName,recordingExercised:false,physicalDevice:false,observations,
    }));
  }finally{await school.close();}
});

import {devices,expect,test} from "@playwright/test";
import {randomUUID} from "node:crypto";
import {schoolFixtures} from "../fixtures/school";
import {fixtureApi} from "../support/api";
import {localOrigin,performanceProduction} from "../support/target";

test("controlled microphone PCM preview pauses, resumes, plays and discards",async({browser},info)=>{
  test.setTimeout(120000);
  const school=schoolFixtures();
  try{
    await school.seed();
    // This lane executes after finance/navigation; use a school-wide directory
    // target without creating academic records or overwriting school settings.
    const token=await school.bearer("guardian-ar","guardian");
    const contacts=(await fixtureApi(school,"/directory",{token,persona:"guardian"})).payload.data;
    const target=contacts.find((item:{target?:{kind:string}})=>item.target?.kind==="office")?.target??contacts[0]?.target;
    expect(target,"authorized fixture contact").toBeTruthy();
    const opened=await fixtureApi(school,"/threads",{token,persona:"guardian",method:"POST",key:randomUUID(),body:{target},status:[200,201]});
    const id=opened.payload.data.threadId;
    const context=await browser.newContext({...devices["iPhone 13"],viewport:{width:393,height:852},deviceScaleFactor:1,baseURL:localOrigin,colorScheme:"light"});
    try{
      await context.addCookies([{name:performanceProduction?"__Host-madrasty-session":"madrasty-session",value:token,url:localOrigin,httpOnly:true,secure:performanceProduction,sameSite:"Lax"}]);
      const page=await context.newPage();
      await page.goto("/de/school/messages?thread="+id);
      const composer=page.locator(".comms-composer"),mic=composer.getByRole("button",{name:"Sprachnachricht aufnehmen",exact:true});
      await expect(mic).toBeEnabled({timeout:30000});
      // Replace only the physical microphone boundary with a real, non-silent
      // Web Audio stream. Actual application AudioContext, worklet, WAV encoder,
      // preview object URL and HTML audio remain unmocked.
      await page.evaluate(()=>{
        const state={opened:0,stopped:0};
        const trace:string[]=[];
        Object.defineProperty(window,"__qaVoiceTrace",{value:trace,configurable:true});
        const note=(stage:string,problem:unknown)=>trace.push(stage+":"+(problem instanceof Error?problem.name+" "+problem.message:String(problem)));
        Object.defineProperty(window,"__qaControlledMic",{value:state,configurable:true});
        Object.defineProperty(navigator.mediaDevices,"getUserMedia",{configurable:true,value:async()=>{
          try{
          const source=new AudioContext(),oscillator=source.createOscillator(),gain=source.createGain(),sink=source.createMediaStreamDestination();
          oscillator.frequency.value=440;gain.gain.value=.18;
          oscillator.connect(gain).connect(sink);oscillator.start();await source.resume();state.opened++;
          for(const track of sink.stream.getTracks()){
            const stop=track.stop.bind(track);track.stop=()=>{stop();state.stopped++;oscillator.stop();void source.close();};
          }
          trace.push("controlled microphone opened");return sink.stream;
          }catch(problem){note("controlled microphone",problem);throw problem;}
        }});
      });
      await mic.click();
      const recorder=composer.locator(".comms-recording-panel");
      try{await expect(recorder).toHaveAttribute("data-recording-state","recording",{timeout:30000});}catch(problem){console.error("VOICE_START_DIAGNOSTICS",await page.evaluate(()=>({trace:Reflect.get(window,"__qaVoiceTrace"),state:Reflect.get(window,"__qaControlledMic"),alert:document.querySelector(".comms-composer [role=alert]")?.textContent})));throw problem;}
      await expect(composer.locator("textarea")).toHaveCount(0);
      await expect.poll(()=>recorder.locator(".chat-voice-wave span").count()).toBeGreaterThan(0);
      await page.waitForTimeout(1200); // capture a nonzero duration, not a UI synchronization sleep
      await page.screenshot({path:info.outputPath("recording.png")});
      await recorder.getByRole("button",{name:"Pause",exact:true}).click();
      await expect(recorder).toHaveAttribute("data-recording-state","paused");
      const player=recorder.locator("audio");
      await expect(player).toHaveCount(1);
      const pcm=async()=>player.evaluate(async el=>{
        const bytes=await(await fetch((el as HTMLAudioElement).src)).arrayBuffer(),v=new DataView(bytes);
        let nonzero=0;for(let i=44;i<v.byteLength;i+=2)if(v.getInt16(i,true)!==0)nonzero++;
        return {size:v.byteLength,nonzero,rate:v.getUint32(24,true),duration:v.getUint32(40,true)/v.getUint32(28,true)};
      });
      const first=await pcm();expect(first.rate).toBe(16000);expect(first.nonzero).toBeGreaterThan(0);expect(first.duration).toBeGreaterThan(0);
      await recorder.getByRole("button",{name:"Vorschau abspielen",exact:true}).click();
      await expect.poll(()=>player.evaluate(el=>(el as HTMLAudioElement).currentTime)).toBeGreaterThan(0);
      await page.screenshot({path:info.outputPath("paused-preview.png")});
      await recorder.getByRole("button",{name:"Fortsetzen",exact:true}).click();
      await expect(recorder).toHaveAttribute("data-recording-state","recording");
      await expect(recorder.locator("audio")).toHaveCount(0);
      await page.waitForTimeout(1200);
      await recorder.getByRole("button",{name:"Pause",exact:true}).click();
      await expect(recorder).toHaveAttribute("data-recording-state","paused");
      await expect.poll(async()=>(await pcm()).duration).toBeGreaterThan(first.duration);
      await recorder.getByRole("button",{name:"Aufnahme verwerfen",exact:true}).click();
      await expect(mic).toBeEnabled();
      await expect(composer.locator("textarea")).toBeVisible();
      await expect.poll(()=>page.evaluate(()=>Reflect.get(window,"__qaControlledMic"))).toEqual({opened:1,stopped:1});
    }finally{await context.close();}
  }finally{await school.close();}
});

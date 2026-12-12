"use client";
import {useEffect,useRef,useState} from "react";
import {voiceLimit,type Locale} from "@madrasty/contracts";
import {Icon} from "@/ui/Icon";
import {voiceTime,voiceWaveform} from "./voice-waveform";

export function VoiceDraftPreview({file,src,label,locale,durationMs}:{file?:Blob;src:string;label:string;locale:Locale;durationMs?:number|null}){
  const audio=useRef<HTMLAudioElement>(null);
  const started=useRef<{player:HTMLAudioElement;src:string}|null>(null);
  const [wave,setWave]=useState<ReturnType<typeof voiceWaveform>>();
  const [position,setPosition]=useState(0),[duration,setDuration]=useState(0);
  const [playing,setPlaying]=useState(false),[failed,setFailed]=useState(false);
  const ar=locale==="ar",request=useRef<AbortController|null>(null);
  useEffect(()=>{
    let current=true;setWave(undefined);setPosition(0);setDuration(0);setPlaying(false);setFailed(false);
    if(file)void file.arrayBuffer().then(buffer=>{if(current)setWave(voiceWaveform(buffer));}).catch(()=>undefined);
    return ()=>{current=false;request.current?.abort();request.current=null;};
  },[file,src]);
  const total=duration||(wave?.duration??((durationMs??0)/1000));
  const played=total>0?Math.min(1,Math.max(0,position/total)):0;
  // Private recipient waveform is decoded only on demand; the browser audio
  // keeps using the authorized, range-capable same-origin route.
  function readWave(){
    if(file||wave||request.current)return;
    const controller=new AbortController();request.current=controller;
    void fetch(src,{cache:"no-store",credentials:"same-origin",signal:controller.signal}).then(async response=>{
      const length=Number(response.headers.get("media-content-length")??response.headers.get("content-length"));
      if(!response.ok||!length||length>voiceLimit||response.headers.get("content-type")!=="audio/wav"){await response.body?.cancel();return;}
      const buffer=await response.arrayBuffer();
      if(!controller.signal.aborted&&buffer.byteLength===length)setWave(voiceWaveform(buffer));
    }).catch(()=>undefined).finally(()=>{if(request.current===controller)request.current=null;});
  }
  function toggle(){
    const player=audio.current;if(!player)return;
    if(!player.paused){player.pause();return;}
    if(!file&&(started.current?.player!==player||started.current.src!==src)){
      started.current={player,src};
      // A protected, preload=none source can remain idle without metadata.
      // Select its resource once on the same user gesture that starts playback.
      // Never restart a source on pause, resume, replay of an ended clip, or seek.
      if(player.readyState===HTMLMediaElement.HAVE_NOTHING&&player.networkState===HTMLMediaElement.NETWORK_IDLE&&
        player.currentTime===0&&!player.ended&&!player.error)player.load();
    }
    if(player.ended)player.currentTime=0;
    void player.play().then(readWave).catch(()=>{setPlaying(false);setFailed(true);});
  }
  return <div className="chat-voice-preview">
    <audio ref={audio} aria-label={label} preload={file?"metadata":"none"} hidden src={src}
      onLoadedMetadata={event=>{const d=event.currentTarget.duration;if(Number.isFinite(d))setDuration(d);}}
      onTimeUpdate={event=>setPosition(event.currentTarget.currentTime)}
      onPlay={()=>{setPlaying(true);setFailed(false);}} onPause={()=>setPlaying(false)}
      onEnded={event=>{setPlaying(false);setPosition(event.currentTarget.currentTime);}} onError={()=>{setPlaying(false);setFailed(true);}}/>
    <div className="chat-voice-control">
      <button type="button" className="comms-icon-button" aria-label={playing?(file?(ar?"إيقاف المعاينة مؤقتًا":"Vorschau pausieren"):(ar?"إيقاف التشغيل مؤقتًا":"Sprachnachricht pausieren")):(file?(ar?"تشغيل المعاينة":"Vorschau abspielen"):(ar?"تشغيل الرسالة الصوتية":"Sprachnachricht abspielen"))} onClick={toggle}><Icon name={playing?"pause":"play"}/></button>
      <div className="chat-voice-track" data-wave={!!wave} dir="ltr">
        {wave&&<div className="chat-voice-wave" aria-hidden="true">{wave.bars.map((bar,i)=><span key={i} data-played={i/wave.bars.length<played} style={{height:Math.max(3,bar*33)+"px"}}/>)}</div>}
        <input type="range" min={0} max={total||0} step="any" value={Math.min(position,total)} disabled={!total}
          aria-label={ar?"موضع التشغيل":"Wiedergabeposition"} aria-valuetext={voiceTime(position)+" / "+voiceTime(total)}
          onChange={event=>{const seconds=Number(event.currentTarget.value);if(audio.current)audio.current.currentTime=seconds;setPosition(seconds);}}/>
      </div>
      <span className="chat-voice-time" dir="ltr">{voiceTime(position)} / {voiceTime(total)}</span>
    </div>
    {failed&&<p role="alert">{ar?"تعذّر تشغيل التسجيل. حاول مرة أخرى.":"Aufnahme konnte nicht abgespielt werden. Versuche es erneut."}</p>}
  </div>;
}

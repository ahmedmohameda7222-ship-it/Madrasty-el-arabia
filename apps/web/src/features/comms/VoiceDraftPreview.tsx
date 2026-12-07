"use client";
import {useEffect,useRef,useState} from "react";
import type {Locale} from "@madrasty/contracts";
import {Icon} from "@/ui/Icon";
import {voiceTime,voiceWaveform} from "./voice-waveform";

export function VoiceDraftPreview({file,src,label,locale}:{file:Blob;src:string;label:string;locale:Locale}){
  const audio=useRef<HTMLAudioElement>(null);
  const [wave,setWave]=useState<ReturnType<typeof voiceWaveform>>();
  const [position,setPosition]=useState(0),[duration,setDuration]=useState(0);
  const [playing,setPlaying]=useState(false),[failed,setFailed]=useState(false);
  const ar=locale==="ar";
  useEffect(()=>{
    let current=true;setWave(undefined);setPosition(0);setDuration(0);setPlaying(false);setFailed(false);
    void file.arrayBuffer().then(buffer=>{if(current)setWave(voiceWaveform(buffer));}).catch(()=>undefined);
    return ()=>{current=false;};
  },[file]);
  const total=wave?.duration??duration;
  function toggle(){
    const player=audio.current;if(!player)return;
    if(player.paused){if(player.ended)player.currentTime=0;void player.play().catch(()=>{setPlaying(false);setFailed(true);});}
    else player.pause();
  }
  return <div className="chat-voice-preview">
    <audio ref={audio} aria-label={label} src={src} preload="metadata" hidden
      onLoadedMetadata={event=>{const d=event.currentTarget.duration;if(Number.isFinite(d))setDuration(d);}}
      onTimeUpdate={event=>setPosition(event.currentTarget.currentTime)}
      onPlay={()=>{setPlaying(true);setFailed(false);}} onPause={()=>setPlaying(false)}
      onEnded={()=>{setPlaying(false);setPosition(total);}} onError={()=>{setPlaying(false);setFailed(true);}}/>
    <div className="chat-voice-control">
      <button type="button" className="comms-icon-button" aria-label={playing?(ar?"إيقاف المعاينة مؤقتًا":"Vorschau pausieren"):(ar?"تشغيل المعاينة":"Vorschau abspielen")} onClick={toggle}><Icon name={playing?"pause":"play"}/></button>
      <div className="chat-voice-track" dir="ltr">
        {wave&&<div className="chat-voice-wave" aria-hidden="true">{wave.bars.map((bar,i)=><span key={i} data-played={i/wave.bars.length<position/wave.duration} style={{height:Math.max(3,bar*33)+"px"}}/>)}</div>}
        <input type="range" min={0} max={total||0} step="any" value={Math.min(position,total)} disabled={!total}
          aria-label={ar?"موضع التشغيل":"Wiedergabeposition"} aria-valuetext={voiceTime(position)+" / "+voiceTime(total)}
          onChange={event=>{const seconds=Number(event.currentTarget.value);if(audio.current)audio.current.currentTime=seconds;setPosition(seconds);}}/>
      </div>
      <span className="chat-voice-time" dir="ltr">{voiceTime(position)} / {voiceTime(total)}</span>
    </div>
    {failed&&<p role="alert">{ar?"تعذّر تشغيل التسجيل. حاول مرة أخرى.":"Aufnahme konnte nicht abgespielt werden. Versuche es erneut."}</p>}
  </div>;
}

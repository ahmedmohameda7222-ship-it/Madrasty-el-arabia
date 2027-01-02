"use client";

import { NativeOverlay } from "../../ui/NativeOverlays";
import {useEffect,useRef,useState,type ReactNode} from "react";
import {
  mediaUploadGrant,mediaUploadState,voiceMaxMilliseconds,type Locale,type Persona,
} from "@madrasty/contracts";
import {ApiResponseError,requestApi} from "@/api/client";
import {webHeaders} from "@/features/identity/SessionControls";
import {convertPhoto,voiceCapture} from "./capture";
import {Icon} from "@/ui/Icon";
import {VoiceDraftPreview} from "./VoiceDraftPreview";

const copy={
  ar:{gallery:"اختيار صورة",camera:"تصوير",cancel:"إلغاء التسجيل",audio:"معاينة التسجيل",
    photo:"معاينة الصورة",retry:"أعد رفع المرفق",discard:"حذف المرفق من المسودة",
    working:"جارٍ إرسال المرفق",unsupported:"تعذّر تجهيز الملف بهذا الحجم أو التنسيق.",permission:"اسمح بالميكروفون في إعدادات جهازك أو المتصفح.",
    failed:"تعذّر تجهيز المرفق للإرسال. يمكنك إعادة المحاولة.",uploading:"جارٍ رفع المرفق",checkingUpload:"جارٍ التحقق من المرفق",retryCheck:"إعادة التحقق من المرفق",textFallback:"يمكنك متابعة الكتابة وإرسال رسالة نصية.",expired:"انتهت الجلسة أو تغيّرت صلاحية الوصول إلى المحادثة.",recording:"جارٍ التسجيل",recordingFailed:"تعذّر تسجيل الصوت. تحقّق من الميكروفون وحاول مرة أخرى."},
  de:{gallery:"Foto auswählen",camera:"Foto aufnehmen",cancel:"Aufnahme verwerfen",audio:"Aufnahme anhören",
    photo:"Fotovorschau",retry:"Anhang erneut hochladen",discard:"Anhang aus Entwurf entfernen",
    working:"Anhang wird gesendet",unsupported:"Die Dateigröße oder das Dateiformat wird nicht unterstützt.",permission:"Erlaube den Zugriff auf das Mikrofon in den Geräte- oder Browsereinstellungen.",
    failed:"Der Anhang konnte nicht zum Senden vorbereitet werden. Du kannst es erneut versuchen.",uploading:"Anhang wird hochgeladen",checkingUpload:"Anhang wird überprüft",retryCheck:"Anhang erneut prüfen",textFallback:"Du kannst eine Textnachricht schreiben und senden.",expired:"Die Sitzung oder der Zugriff auf die Unterhaltung ist abgelaufen.",
    recording:"Aufnahme läuft",recordingFailed:"Die Tonaufnahme konnte nicht gestartet oder abgeschlossen werden. Prüfe das Mikrofon und versuche es erneut."},
} as const;

type Draft={kind:"photo"|"voice";file:Blob;preview:string;key:string;uploadId?:string;readyId?:string;sentBytes:boolean};
type Token={uploadId:string;url:string;expiresAt:string};
type ErrorKey="unsupported"|"permission"|"failed"|"expired"|"recordingFailed";
const wait=(signal:AbortSignal)=>new Promise<void>((resolve,reject)=>{
  if(signal.aborted){reject(signal.reason);return;}
  const stop=()=>{window.clearTimeout(timer);reject(signal.reason);};
  const timer=window.setTimeout(()=>{signal.removeEventListener("abort",stop);resolve();},850);
  signal.addEventListener("abort",stop,{once:true});
});
function uploadFile(url:string,file:Blob,signal:AbortSignal,progress:(percent:number)=>void){
  return new Promise<void>((resolve,reject)=>{
    if(signal.aborted){reject(signal.reason);return;}
    const request=new XMLHttpRequest();
    const abort=()=>request.abort();
    const finish=(error?:Error)=>{
      signal.removeEventListener("abort",abort);
      if(error)reject(error);else resolve();
    };
    request.open("PUT",url);
    request.timeout=90000;
    request.setRequestHeader("Content-Type",file.type);
    request.upload.onprogress=(event)=>{if(event.lengthComputable)progress(Math.round(100*event.loaded/event.total));};
    request.onload=()=>finish(request.status>=200&&request.status<300?undefined:new Error("upload rejected"));
    request.onerror=request.ontimeout=request.onabort=()=>finish(new Error("upload interrupted"));
    signal.addEventListener("abort",abort,{once:true});
    request.send(file);
  });
}

export function MediaComposer({locale,persona,thread,locked,consumed,onReady,onBusy,onSendReady,initialExpanded=false,initialVoice=false,showVoiceAction=false,inputField,primaryAction}:{
  locale:Locale;persona:Persona;thread:string;locked:boolean;consumed:string|undefined;
  onReady:(id?:string)=>void;onBusy:(busy:boolean)=>void;initialExpanded?:boolean;initialVoice?:boolean;
  showVoiceAction?:boolean;inputField?:ReactNode;primaryAction?:ReactNode;onSendReady?:(id:string)=>void;
}){
  const labels=copy[locale],root=`/threads/${thread}/uploads` as const;
  const [draft,setDraft]=useState<Draft>(),[percent,setPercent]=useState<number>(),[working,setWorking]=useState(false);
  const [mic,setMic]=useState<"idle"|"starting"|"recording"|"pausing"|"paused"|"finishing">("idle"),[elapsed,setElapsed]=useState(0);
  const [error,setError]=useState<ErrorKey>();
  const [uploadPhase,setUploadPhase]=useState<"working"|"uploading"|"checkingUpload">("working");
  const [wave,setWave]=useState<number[]>([]);
  const [pausedPreview,setPausedPreview]=useState<{file:Blob;src:string}>();
  const pausedUrl=useRef<string>(undefined);
  function clearPausedPreview(){if(pausedUrl.current)URL.revokeObjectURL(pausedUrl.current);pausedUrl.current=undefined;setPausedPreview(undefined);}
  const [expanded,setExpanded]=useState(initialExpanded);
  const attachmentTrigger=useRef<HTMLButtonElement>(null);
  // SSR can paint the composer before its recording handlers and lifecycle are ready.
  const [interactive,setInteractive]=useState(false);
  const voiceIntentUsed=useRef(false);
  const current=useRef<Draft>(undefined),capture=useRef<ReturnType<typeof voiceCapture>>(undefined);
  const token=useRef<Token>(undefined),upload=useRef<AbortController>(undefined),generation=useRef(0);
  const finishing=useRef(false),alive=useRef(false),captureStarts=useRef(0),photoInput=useRef<HTMLInputElement>(null),cameraInput=useRef<HTMLInputElement>(null);
  const latestSend=useRef(onSendReady);latestSend.current=onSendReady;
  const lifecycleCallbacks=useRef({onReady,onBusy});lifecycleCallbacks.current={onReady,onBusy};
  const headers=()=>webHeaders(persona);
  const updateDraft=(value?:Draft)=>{current.current=value;setDraft(value);};

  useEffect(()=>{
    alive.current=true;
    setInteractive(true);
    const release=()=>{
      generation.current++;
      upload.current?.abort();capture.current?.close();capture.current=undefined;finishing.current=false;
      if(current.current)URL.revokeObjectURL(current.current.preview);
      if(pausedUrl.current)URL.revokeObjectURL(pausedUrl.current);pausedUrl.current=undefined;
      current.current=undefined;token.current=undefined;
    };
    function pageHidden(){release();setDraft(undefined);setPausedPreview(undefined);setWave([]);setWorking(false);setMic("idle");setExpanded(false);lifecycleCallbacks.current.onBusy(false);lifecycleCallbacks.current.onReady();}
    window.addEventListener("pagehide",pageHidden);
    return ()=>{alive.current=false;window.removeEventListener("pagehide",pageHidden);release();};
  },[root,persona]);

  useEffect(()=>{
    if(!interactive||!initialVoice||voiceIntentUsed.current)return;
    voiceIntentUsed.current=true;
    if(navigator.userActivation?.isActive&&!locked)void record();
  },[interactive,initialVoice,locked]);
  useEffect(()=>{
    if(!consumed||current.current?.readyId!==consumed)return;
    URL.revokeObjectURL(current.current.preview);
    current.current=undefined;token.current=undefined;setDraft(undefined);setPercent(undefined);setError(undefined);
  },[consumed]);
  useEffect(()=>{
    if(mic!=="recording")return;
    const timer=window.setInterval(()=>{setElapsed(capture.current?.elapsedSeconds()??0);setWave(capture.current?.waveform()??[]);},250);
    return ()=>window.clearInterval(timer);
  },[mic]);
  useEffect(()=>lifecycleCallbacks.current.onBusy(working||mic!=="idle"||!!draft&&!draft.readyId),[working,mic,draft]);
  function preview(kind:Draft["kind"],file:Blob){
    token.current=undefined;
    const entry:Draft={kind,file,preview:URL.createObjectURL(file),key:crypto.randomUUID(),sentBytes:false};
    updateDraft(entry);
    setPercent(undefined);
    return entry;
  }
  async function pick(file?:File){
    if(!file||working||current.current||capture.current)return;
    const version=++generation.current;
    onBusy(true);setWorking(true);setUploadPhase("working");setError(undefined);
    try{
      const converted=await convertPhoto(file);
      if(alive.current&&version===generation.current)preview("photo",converted);
    }catch{if(alive.current&&version===generation.current)setError("unsupported");}
    finally{if(alive.current&&version===generation.current){setWorking(false);onBusy(false);}}
  }
  async function stopRecording(recorder= capture.current,sendNow=false){
    if(!recorder||capture.current!==recorder||finishing.current)return;
    finishing.current=true;
    clearPausedPreview();setMic("finishing");
    const version=generation.current;
    let entry:Draft|undefined;
    try{
      const sound=await recorder.finish();
      if(alive.current&&version===generation.current)entry=preview("voice",sound);
    }catch{if(alive.current&&version===generation.current)setError("recordingFailed");}
    finally{
      if(capture.current===recorder){capture.current=undefined;finishing.current=false;}
      if(alive.current&&version===generation.current){setMic("idle");onBusy(false);}
    }
    if(sendNow&&entry&&alive.current&&version===generation.current)void submit(entry);
  }
  async function record(){
    if(!alive.current||!interactive||locked||working||current.current||capture.current||mic!=="idle")return;
    setExpanded(false);
    const version=++generation.current;
    clearPausedPreview();setWave([]);setError(undefined);setElapsed(0);setMic("starting");onBusy(true);
    try{
      const recorder=voiceCapture(()=>{if(alive.current&&generation.current===version)void stopRecording(recorder);});
      capture.current=recorder;
      await recorder.start();
      if(alive.current&&version===generation.current){
        captureStarts.current=Date.now();setMic("recording");
      }
    }catch(problem){
      // Some browser/OS combinations fail opening AudioContext before getUserMedia
      // reports a DOMException. Honor a real denied microphone permission as well.
      let denied=problem instanceof Error&&["NotAllowedError","PermissionDeniedError","SecurityError"].includes(problem.name);
      if(!denied&&navigator.permissions)try{denied=(await navigator.permissions.query({name:"microphone" as PermissionName})).state==="denied";}catch{/* unsupported permission query */}
      if(alive.current&&version===generation.current){
        capture.current=undefined;setMic("idle");onBusy(false);
        setError(denied?"permission":"recordingFailed");
      }
    }
  }
  async function pauseRecording(){
    const recorder=capture.current,version=generation.current;
    if(!recorder||mic!=="recording")return;
    setMic("pausing");
    try{
      const file=await recorder.pause();
      if(!alive.current||version!==generation.current||capture.current!==recorder||finishing.current)return;
      setElapsed(recorder.elapsedSeconds());setWave(recorder.waveform());
      if(file){const src=URL.createObjectURL(file);pausedUrl.current=src;setPausedPreview({file,src});}
      setMic("paused");
    }catch{if(alive.current&&version===generation.current&&capture.current===recorder&&!finishing.current){setError("recordingFailed");cancelRecording();}}
  }
  function resumeRecording(){if(mic!=="paused"||!capture.current)return;clearPausedPreview();capture.current.resume();setMic("recording");}
  function cancelRecording(){
    clearPausedPreview();setWave([]);
    const version=++generation.current,recorder=capture.current;
    finishing.current=true;setMic("finishing");
    // WebKit can reject a new AudioContext while the prior one is still closing.
    // Keep the new microphone action unavailable until real teardown resolves.
    void (recorder?.close()??Promise.resolve()).finally(()=>{
      if(capture.current===recorder){capture.current=undefined;finishing.current=false;}
      if(alive.current&&generation.current===version){setMic("idle");onBusy(false);}
    });
  }
  function discard(){
    const entry=current.current;
    // Once finalized, the same message command may already be in flight.
    if(entry?.readyId)return;
    generation.current++;upload.current?.abort();upload.current=undefined;
    if(entry){
      URL.revokeObjectURL(entry.preview);
      if(entry.uploadId)void requestApi(`${root}/${entry.uploadId}`,mediaUploadState,{
        method:"POST",headers:headers(),body:JSON.stringify({action:"cancel"}),
      }).catch(()=>undefined);
    }
    token.current=undefined;updateDraft(undefined);setWorking(false);setError(undefined);onReady();onBusy(false);
  }
  async function submit(entry=current.current){
    if(!entry||entry!==current.current||upload.current||working||entry.readyId)return;
    const version=++generation.current,abort=new AbortController();
    upload.current=abort;setPercent(undefined);setWorking(true);setUploadPhase(entry.uploadId&&entry.sentBytes?"checkingUpload":"working");onBusy(true);setError(undefined);
    const finalize=(id:string)=>{setUploadPhase("checkingUpload");return requestApi(`${root}/${id}`,mediaUploadState,{
      method:"POST",signal:abort.signal,headers:{...headers(),"Idempotency-Key":id},body:JSON.stringify({action:"finalize"}),
    });};
    const deliver=(mediaId:string)=>{
      updateDraft({...entry,readyId:mediaId});onReady(mediaId);latestSend.current?.(mediaId);
    };
    const resetUpload=()=>{
      entry.key=crypto.randomUUID();entry.uploadId=undefined;entry.sentBytes=false;token.current=undefined;
    };
    try{
      const stillCurrent=()=>alive.current&&generation.current===version;
      if(entry.uploadId&&entry.sentBytes){
        const prior=await finalize(entry.uploadId);
        if(!stillCurrent())return;
        if(prior.data.state==="ready"){
          deliver(prior.data.mediaId);return;
        }
        if(prior.data.state==="failed"){setError("unsupported");return;}
        if(prior.data.state==="staged")entry.sentBytes=false;
        if(prior.data.state==="cancelled")resetUpload();
      }
      if(!entry.sentBytes||!token.current){
        const result=await requestApi(root,mediaUploadGrant,{
          method:"POST",signal:abort.signal,headers:{...headers(),"Idempotency-Key":entry.key},
          body:JSON.stringify({mediaKind:entry.kind,mime:entry.file.type,bytes:entry.file.size}),
        });
        if(!stillCurrent())return;
        if(entry.file.size>result.data.maxBytes||(entry.kind==="voice"&&result.data.maxDurationMs!==voiceMaxMilliseconds)){
          setError("unsupported");return;
        }
        token.current=result.data;entry.uploadId=result.data.uploadId;
      }
      const authority=token.current;
      if(!authority||!entry.uploadId)throw new Error("upload authority");
      if(!entry.sentBytes){
        if(Date.parse(authority.expiresAt)<=Date.now()){
          resetUpload();setError("failed");return;
        }
        let delivered=false;
        setUploadPhase("uploading");
        try{await uploadFile(authority.url,entry.file,abort.signal,value=>{if(stillCurrent()&&!abort.signal.aborted)setPercent(value);});delivered=true;}
        catch{if(abort.signal.aborted)return;}
        // A lost Storage response can still mean the immutable object arrived.
        entry.sentBytes=true;
        const result=await finalize(entry.uploadId);
        if(!stillCurrent())return;
        if(result.data.state==="ready"){
          entry.sentBytes=true;deliver(result.data.mediaId);return;
        }
        if(result.data.state==="failed"){setError("unsupported");return;}
        if(result.data.state==="cancelled"){
          resetUpload();setError("failed");return;
        }
        entry.sentBytes=delivered||result.data.state==="processing";
        if(!entry.sentBytes){setError("failed");return;}
      }
      for(let retry=0;retry<5;retry++){
        await wait(abort.signal);
        const result=await finalize(entry.uploadId);
        if(!stillCurrent())return;
        if(result.data.state==="ready"){
          deliver(result.data.mediaId);return;
        }
        if(result.data.state==="failed"){setError("unsupported");return;}
        if(result.data.state==="cancelled"){
          resetUpload();setError("failed");return;
        }
        // Processing is not a failed PUT. A subsequent retry must finalize the
        // same immutable upload, even if its signed PUT URL has since expired.
        entry.sentBytes=result.data.state==="processing";
      }
      setError("failed");
    }catch(problem){
      if(alive.current&&version===generation.current){
        setError(problem instanceof ApiResponseError&&[401,403,404].includes(problem.status)?"expired":"failed");
      }
    }finally{
      if(alive.current&&version===generation.current){setWorking(false);onBusy(false);}
      if(upload.current===abort)upload.current=undefined;
    }
  }

  const idle=!draft&&mic==="idle"&&!working;
  return <><div className="comms-media" data-idle={idle} data-expanded={expanded} data-recording={mic!=="idle"}>
    {!draft&&mic==="idle"&&<>
      <button ref={attachmentTrigger} type="button" className="comms-icon-button comms-attach-button" aria-label={locale==="ar"?"إضافة مرفق":"Anhang hinzufügen"} aria-expanded={expanded} aria-haspopup="dialog"
        disabled={!interactive||locked||working} onClick={()=>setExpanded(value=>!value)}><Icon name={expanded?"close":"plus"}/></button>
      <input ref={photoInput} type="file" hidden accept="image/*" onChange={(event)=>{void pick(event.currentTarget.files?.[0]);event.currentTarget.value="";}}/>
      <input ref={cameraInput} type="file" hidden accept="image/*" capture="environment" onChange={(event)=>{void pick(event.currentTarget.files?.[0]);event.currentTarget.value="";}}/>
      <NativeOverlay open={expanded&&idle&&interactive&&!locked} trigger={attachmentTrigger} onDismiss={()=>setExpanded(false)} dismissOutside
        className="scope-sheet comms-attachment-sheet" aria-label={locale==="ar"?"المرفقات":"Anhänge"}>
        <div className="sheet-header"><h2>{locale==="ar"?"المرفقات":"Anhänge"}</h2><button type="button" className="plain-button" onClick={()=>setExpanded(false)}>{locale==="ar"?"إغلاق":"Schließen"}</button></div>
        <div className="comms-attachment-options">
          <button type="button" disabled={!interactive||locked||working} onClick={()=>{setExpanded(false);photoInput.current?.click();}}><Icon name="photo"/>{labels.gallery}</button>
          <button type="button" disabled={!interactive||locked||working} onClick={()=>{setExpanded(false);cameraInput.current?.click();}}><Icon name="camera"/>{labels.camera}</button>
        </div>
      </NativeOverlay>
    </>}
    {mic!=="idle"&&<div className="comms-recording-panel" role="group" data-recording-state={mic}>
      {mic==="paused"&&pausedPreview?<VoiceDraftPreview file={pausedPreview.file} src={pausedPreview.src} label={labels.audio} locale={locale}/>:<div className="comms-recording-progress">
        <span className="comms-recording-dot" aria-hidden="true"/><span dir="ltr" aria-label={labels.recording}>{Math.floor(elapsed/60)}:{String(elapsed%60).padStart(2,"0")}</span>
        <div className="chat-voice-wave" dir="ltr" aria-hidden="true">{wave.map((peak,i)=><span key={i} style={{height:Math.max(3,peak*36)+"px"}}/>)}</div>
      </div>}
      <div className="comms-recording-actions">
      <button className="comms-icon-button comms-recording-discard" type="button" aria-label={labels.cancel} disabled={mic==="finishing"} onClick={cancelRecording}><Icon name="trash"/></button>
      <button className="comms-icon-button" type="button" aria-label={mic==="paused"?(locale==="ar"?"استئناف":"Fortsetzen"):(locale==="ar"?"إيقاف مؤقت":"Pause")} disabled={mic!=="recording"&&mic!=="paused"} onClick={()=>{if(mic==="recording")void pauseRecording();else if(mic==="paused")resumeRecording();}}><Icon name={mic==="paused"?"play":"pause"}/></button>
      <button className="comms-icon-button comms-send-button" type="button" aria-label={locale==="ar"?"إرسال التسجيل":"Aufnahme senden"} disabled={mic!=="recording"&&mic!=="paused"} onClick={()=>void stopRecording(capture.current,true)}><Icon name="sendUp"/></button>
 
      </div>
    </div>}
    {draft&&<div className="auth-form">
      {draft.kind==="photo"?<img src={draft.preview} alt={labels.photo} width={240} style={{maxWidth:"100%",objectFit:"contain"}}/>:
        <VoiceDraftPreview file={draft.file} src={draft.preview} label={labels.audio} locale={locale}/>}
      <div className="header-actions">
        {!draft.readyId&&<button className="plain-button" type="button" disabled={working||locked} onClick={()=>void submit()}>
          {error==="failed"?(draft.sentBytes?labels.retryCheck:labels.retry):locale==="ar"?"إرسال":"Senden"}
        </button>}
        {!draft.readyId&&<button className="plain-button" type="button" disabled={locked} onClick={discard}>{labels.discard}</button>}
      </div>
    </div>}
    {working&&<div role="status">{labels[uploadPhase]}{draft&&<progress aria-label={labels[uploadPhase]} value={uploadPhase==="uploading"?percent:undefined} max={100}/>}</div>}
    {error&&!idle&&<p role="alert">{labels[error]}</p>}
  </div>
    {mic==="idle"&&inputField}
    {idle&&<button type="button" className="comms-icon-button comms-camera-shortcut" aria-label={labels.camera} disabled={!interactive||locked} onClick={()=>{setExpanded(false);cameraInput.current?.click();}}><Icon name="camera"/></button>}
    {showVoiceAction&&!draft&&mic==="idle"&&!working?
      <button className="comms-icon-button comms-send-button" type="button" disabled={!interactive||locked}
        aria-label={locale==="ar"?"تسجيل رسالة صوتية":"Sprachnachricht aufnehmen"} onClick={()=>void record()}><span className="comms-primary-icon" key="mic"><Icon name="mic"/></span></button>:
      mic==="idle"&&(!draft||draft.readyId)?primaryAction:null}
    {error&&idle&&<p className="comms-media-error" role="alert">{labels[error]}{error==="permission"&&` ${labels.textFallback}`}</p>}
  </>;
}

"use strict";
// QA-only diagnostic on the existing HTTP server. No logging of URLs, payloads,
// or identity headers. "flushed" means handed to the OS, not decoded by WebKit.
const {channel}=require("node:diagnostics_channel");
const {createHash}=require("node:crypto");
const {readFileSync,appendFileSync}=require("node:fs");
const target=process.env.QA_WI_AUDIO_WIRE_TARGET, log=process.env.QA_WI_AUDIO_WIRE_LOG;
const uuid="[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}";
const route=new RegExp("^/api/v1/threads/"+uuid+"/media/"+uuid+"$");
const phases=new Set(["de-original","ar-original","de-controls","ar-controls","de-fresh-mouse","ar-fresh-mouse","de-direct-node","ar-direct-node","de-fresh-clone","ar-fresh-clone","de-app-capture","ar-app-capture","de-wave-delay","ar-wave-delay","de-wave-immediate","ar-wave-immediate"]);
const kind=v=>["audio","empty","video"].includes(v)?v:v?"other":"absent";
const framing=v=>["chunked","identity"].includes(v)?v:v?"other":"absent";
const sized=v=>/^\d{1,8}$/.test(String(v??""))?Number(v):null;
const count=(c,enc)=>typeof c==="string"?Buffer.byteLength(c,typeof enc==="string"&&Buffer.isEncoding(enc)?enc:undefined):ArrayBuffer.isView(c)?c.byteLength:0;
let serial=0;
if(process.env.QA_V3_WI_AUDIO_WIRE==="1"&&target&&log)channel("http.server.request.start").subscribe(({request:req,response:res})=>{
  try{
    if(serial>=32||req.method!=="GET"||req.headers.host!=="127.0.0.1:4300"||!route.test(req.url??""))return;
    const [sha,phase]=readFileSync(target,"utf8").trim().split(" ");
    if(!phases.has(phase)||!/^[a-f0-9]{64}$/.test(sha)||createHash("sha256").update(req.url).digest("hex")!==sha)return;
    const n=++serial,started=Date.now(),type=kind(req.headers["sec-fetch-dest"]);
    const header=req.headers.range;
    const range=/^bytes=\d{1,8}-\d{0,8}$/.test(header??"")?"single":header?"other":"none";
    let bodyBytes=0,ended=false,inEnd=false;
    const write=res.write,end=res.end;
    res.write=function(...args){
      try{if(!inEnd)bodyBytes+=count(args[0],args[1]);}catch{}
      return Reflect.apply(write,this,args);
    };
    res.end=function(...args){
      try{bodyBytes+=count(args[0],args[1]);}catch{}
      inEnd=true;
      try{return Reflect.apply(end,this,args);}finally{inEnd=false;}
    };
    const done=terminal=>{
      if(ended)return;
      ended=true;
      try{appendFileSync(log,JSON.stringify({n,phase,type,range,started,finished:Date.now(),terminal,bodyBytes,
        status:res.statusCode,length:sized(res.getHeader("content-length")),metaLength:sized(res.getHeader("media-content-length")),
        transfer:res.chunkedEncoding?"chunked":framing(res.getHeader("transfer-encoding"))})+"\n",{mode:0o600});}catch{}
    };
    res.once("finish",()=>done("flushed-to-os"));
    res.once("close",()=>done(res.writableFinished?"flushed-to-os":"closed-before-finish"));
  }catch{ /* telemetry failure cannot break the actual request */ }
});

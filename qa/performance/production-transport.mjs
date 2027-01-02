import {execFileSync} from "node:child_process";
import {readFileSync,writeFileSync} from "node:fs";
import {join} from "node:path";
import {createServer} from "node:https";
import {request} from "node:http";
import {createHash} from "node:crypto";

export function localCertificates(directory){
  const ca=join(directory,"ca.pem"),caKey=join(directory,"ca.key");
  const openssl=args=>execFileSync("openssl",args,{stdio:"ignore"});
  openssl(["req","-x509","-newkey","rsa:2048","-nodes","-days","2","-subj","/CN=Madrasty isolated QA CA",
    "-addext","basicConstraints=critical,CA:TRUE","-addext","keyUsage=critical,keyCertSign,cRLSign","-keyout",caKey,"-out",ca]);
  const extensions=join(directory,"server.ext");
  writeFileSync(extensions,"basicConstraints=critical,CA:FALSE\nkeyUsage=critical,digitalSignature,keyEncipherment\nextendedKeyUsage=serverAuth\nsubjectAltName=IP:127.0.0.1,DNS:localhost\n");
  const leaf=name=>{
    const key=join(directory,name+".key"),cert=join(directory,name+".pem"),csr=join(directory,name+".csr");
    openssl(["req","-newkey","rsa:2048","-nodes","-subj","/CN=127.0.0.1","-keyout",key,"-out",csr]);
    openssl(["x509","-req","-in",csr,"-CA",ca,"-CAkey",caKey,"-CAcreateserial","-days","2","-sha256","-extfile",extensions,"-out",cert]);
    return {key,cert};
  };
  return {ca,web:leaf("web"),db:leaf("db")};
}

const stripHopHeaders=headers=>{
  const clean={...headers};
  const connection=String(clean.connection??"").split(",").map(name=>name.trim().toLowerCase());
  for(const name of [...connection,"connection","keep-alive","proxy-authenticate","proxy-authorization","te","trailer","transfer-encoding","upgrade"])delete clean[name];
  return clean;
};

// Only the explicitly enabled disposable receipt probe may buffer its tiny
// JSON command. Its observer sees digests, never body, credentials or headers.
export async function inspectIsolatedReceiptCommand(req,observe){
  if(!observe||req.method!=="POST"||req.url!=="/api/v1/finance/receipts")return;
  return inspectIsolatedJson(req,observe,"receipt");
}

async function inspectIsolatedJson(req,observe,kind,validate){
  const key=req.headers["idempotency-key"];
  if((kind!=="voice-ack"&&(typeof key!=="string"||!/^[A-Za-z0-9._~-]{1,128}$/.test(key)))||
    !/^application\/json(?:\s*;|$)/i.test(String(req.headers["content-type"]??""))){
    throw Error("Invalid isolated receipt command metadata");
  }
  const chunks=[];
  let length=0;
  for await(const part of req){
    const bytes=Buffer.isBuffer(part)?part:Buffer.from(part);
    length+=bytes.length;
    if(length>(kind==="voice-ack"?512:8192))throw Error("Oversized isolated receipt command");
    chunks.push(bytes);
  }
  if(!length)throw Error("Empty isolated receipt command");
  const body=Buffer.concat(chunks,length);
  if(kind==="news"){
    const parsed=JSON.parse(body.toString("utf8"));
    if(!parsed||Object.keys(parsed).sort().join(",")!=="action,revision"||parsed.action!=="publish"||!Number.isSafeInteger(parsed.revision))throw Error("Invalid isolated News publish command");
  }
  if(kind==="voice-ack"){
    if(req.headers["x-school-persona"]!=="teacher"||
      !/^Bearer [^\s]+$/.test(String(req.headers.authorization??"")))throw Error("Unexpected isolated native ACK actor transport");
    validate(JSON.parse(body.toString("utf8")));
    return body;
  }
  if(kind==="homework"||kind==="attendance-rows"||kind==="grade-bulk"||kind==="receipt-unapply"||kind==="voice-message"||kind==="event")validate(JSON.parse(body.toString("utf8")));
  const sha=value=>createHash("sha256").update(value).digest("hex");
  observe({keySha256:sha(key),bodySha256:sha(body)});
  return body;
}

// The TLS terminator is only for the disposable runner. No public listen
// address, arbitrary upstream, trust bypass, or remote request forwarding.
export function loopbackProxy({key,cert,origin,upstreamPort,beforeForward,observeStatus,beforeDelivery,observeDelivery,observeCompletedDelivery,observeReceiptIdentity,isolatedNewsIdentity,isolatedEventIdentity,isolatedHomeworkIdentity,isolatedAttendanceRowsIdentity,isolatedGradeBulkIdentity,isolatedReceiptUnapplyIdentity,isolatedVoiceAck,isolatedReportReadRecovery,isolatedVoiceRetryMessage}){
  const target=new URL(origin);
  if(target.protocol!=="https:"||target.hostname!=="127.0.0.1"||target.username||target.password||
    target.pathname!=="/"||target.search||target.hash||!Number.isInteger(upstreamPort)||upstreamPort<1024||upstreamPort>65535){
    throw Error("Invalid loopback proxy target");
  }
  return createServer({key:readFileSync(key),cert:readFileSync(cert)},async(req,res)=>{
    if(req.headers.host!==target.host||!req.url?.startsWith("/")||req.url.startsWith("//")){
      res.writeHead(400);res.end();return;
    }
    let receiptBody;
    if(observeReceiptIdentity){
      try{receiptBody=await inspectIsolatedReceiptCommand(req,observeReceiptIdentity);}
      catch{if(!res.destroyed){res.writeHead(400);res.end();}return;}
    }
    if(isolatedNewsIdentity&&req.method==="PATCH"&&/^[/]api[/]v1[/]news[/][a-f0-9-]{36}$/.test(req.url)){
      try{
        if(await isolatedNewsIdentity.selectIdentity(req.url))receiptBody=await inspectIsolatedJson(req,isolatedNewsIdentity.observeIdentity,"news");
      }catch{if(!res.destroyed){res.writeHead(400);res.end();}return;}
    }
    if(isolatedEventIdentity&&req.method==="POST"&&req.url==="/api/v1/events/publish"){
      try{
        if(req.headers["x-school-persona"]!=="admin"||!/^Bearer [^\s]+$/.test(String(req.headers.authorization??"")))throw Error("Unexpected isolated event actor");
        await isolatedEventIdentity.selectIdentity();
        receiptBody=await inspectIsolatedJson(req,isolatedEventIdentity.observeIdentity,"event",isolatedEventIdentity.validate);
      }catch{if(!res.destroyed){res.writeHead(400);res.end();}return;}
    }
    if(isolatedHomeworkIdentity&&req.method==="POST"&&req.url==="/api/v1/academics/homework"){
      try{receiptBody=await inspectIsolatedJson(req,isolatedHomeworkIdentity.observeIdentity,"homework",isolatedHomeworkIdentity.validate);}
      catch{if(!res.destroyed){res.writeHead(400);res.end();}return;}
    }
    if(isolatedAttendanceRowsIdentity?.matches(req.method,req.url)){
      try{
        if(req.headers["x-school-persona"]!=="teacher"||!/^Bearer [^\s]+$/.test(String(req.headers.authorization??"")))throw Error("Unexpected isolated Attendance actor transport");
        receiptBody=await inspectIsolatedJson(req,isolatedAttendanceRowsIdentity.observeIdentity,"attendance-rows",isolatedAttendanceRowsIdentity.validate);
      }catch{if(!res.destroyed){res.writeHead(400);res.end();}return;}
    }
    if(isolatedGradeBulkIdentity?.matches(req.method,req.url)){
      try{
        if(req.headers["x-school-persona"]!=="teacher"||!/^Bearer [^\s]+$/.test(String(req.headers.authorization??"")))throw Error("Unexpected isolated bulk actor transport");
        receiptBody=await inspectIsolatedJson(req,isolatedGradeBulkIdentity.observeIdentity,"grade-bulk",isolatedGradeBulkIdentity.validate);
      }catch{if(!res.destroyed){res.writeHead(400);res.end();}return;}
    }
    if(isolatedReceiptUnapplyIdentity?.matches(req.method,req.url)){
      try{
        if(req.headers["x-school-persona"]!=="admin"||!/^Bearer [^\s]+$/.test(String(req.headers.authorization??"")))throw Error("Unexpected isolated reversal actor transport");
        receiptBody=await inspectIsolatedJson(req,isolatedReceiptUnapplyIdentity.observeIdentity,"receipt-unapply",isolatedReceiptUnapplyIdentity.validate);
      }catch{if(!res.destroyed){res.writeHead(400);res.end();}return;}
    }
    if(isolatedVoiceRetryMessage?.matches(req.method,req.url)){
      try{
        if(req.headers["x-school-persona"]!=="guardian"||!/^Bearer [^\s]+$/.test(String(req.headers.authorization??"")))throw Error("Unexpected voice retry actor");
        receiptBody=await inspectIsolatedJson(req,isolatedVoiceRetryMessage.observeIdentity,"voice-message",isolatedVoiceRetryMessage.validate);
      }catch{if(!res.destroyed){res.writeHead(400);res.end();}return;}
    }
    if(isolatedVoiceAck&&req.method==="POST"&&req.url===isolatedVoiceAck.endpoint()){
      try{receiptBody=await inspectIsolatedJson(req,undefined,"voice-ack",isolatedVoiceAck.validate);}
      catch{isolatedVoiceAck.rejected?.();if(!res.destroyed){res.writeHead(400);res.end();}return;}
    }
    // Explicit isolated native manual-report recovery only; all normal
    // loopback provider traffic continues through the original exact proxy.
    if(isolatedReportReadRecovery?.matches(req.method,req.url)){
      try{
        if(req.headers["x-school-persona"]!=="teacher"||!/^Bearer [^\s]+$/.test(String(req.headers.authorization??"")))isolatedReportReadRecovery.rejectTransport();
        if(await isolatedReportReadRecovery.shouldReject()){
          if(!res.destroyed){res.once("finish",()=>isolatedReportReadRecovery.observeSyntheticDelivery());res.writeHead(503,{"content-type":"application/json","cache-control":"no-store"});res.end(JSON.stringify({error:{code:"unavailable",message:"Synthetic read unavailable"}}));}
          return;
        }
      }catch{if(!res.destroyed){res.writeHead(400);res.end();}return;}
    }
    if(beforeForward){
      try{await beforeForward({method:req.method,url:req.url});}
      catch{if(!res.destroyed){res.writeHead(504);res.end();}return;}
      if((receiptBody?req.aborted:req.destroyed)||res.destroyed)return;
    }
    const headers=stripHopHeaders(req.headers);
    delete headers.forwarded;
    for(const name of Object.keys(headers))if(name.startsWith("x-forwarded-"))delete headers[name];
    Object.assign(headers,{host:target.host,"x-forwarded-host":target.host,"x-forwarded-proto":"https",
      "x-forwarded-port":target.port,"x-forwarded-for":"127.0.0.1"});
    if(receiptBody)headers["content-length"]=String(receiptBody.length);
    const upstream=request({hostname:"127.0.0.1",port:upstreamPort,path:req.url,method:req.method,headers},async response=>{
      response.on("error",()=>res.destroy());
      const event={method:req.method,url:req.url,status:response.statusCode??502};
      observeStatus?.(event);
      let forwardingOriginal=false;
      if(observeCompletedDelivery){
        let completed=false;
        const terminal=outcome=>{
          if(completed)return;
          completed=true;
          observeCompletedDelivery(event,outcome);
        };
        // A terminal success says the proxy flushed the actual response,
        // not that Android later rendered or accepted its bytes.
        res.once("finish",()=>terminal(forwardingOriginal?"forwarded":"aborted"));
        res.once("close",()=>terminal("aborted"));
      }
      if(beforeDelivery){
        try{await beforeDelivery(event);}
        catch{if(!res.destroyed&&!res.headersSent){res.writeHead(504);res.end();}response.destroy();return;}
        if(res.destroyed||response.destroyed){observeDelivery?.(event,"aborted");return;}
      }
      forwardingOriginal=true;
      res.writeHead(event.status,stripHopHeaders(response.headers));response.pipe(res);
      observeDelivery?.(event,"forwarded");
    });
    upstream.on("error",()=>{if(res.headersSent)res.destroy();else{res.writeHead(502);res.end();}});
    req.on("aborted",()=>upstream.destroy());
    res.on("close",()=>{if(!res.writableEnded)upstream.destroy();});
    if(receiptBody)upstream.end(receiptBody);
    else req.pipe(upstream);
  });
}

import test from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync,readFileSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {createServer} from "node:http";
import {request} from "node:https";
import {Readable} from "node:stream";
import {createHash} from "node:crypto";
import {inspectIsolatedReceiptCommand,localCertificates,loopbackProxy} from "./production-transport.mjs";

test("isolated receipt observer handles only opted-in exact JSON POST and emits only command digests",async()=>{
  const key="isolated-command";
  const make=(overrides={},body=['{"amountMinor":',Buffer.from("1234}")])=>Object.assign(Readable.from(body),{
    method:"POST",url:"/api/v1/finance/receipts",
    headers:{"idempotency-key":key,"content-type":"application/json; charset=utf-8",authorization:"unrelated-fixture-header"},
    ...overrides,
  });
  const sha=value=>createHash("sha256").update(value).digest("hex");
  const seen=[];
  assert.equal(await inspectIsolatedReceiptCommand(make(),undefined),undefined);
  for(const off of [{method:"GET"},{url:"/api/v1/finance/receipts?bad=1"},{url:"/api/v1/events"}]){
    const request=make(off);
    assert.equal(await inspectIsolatedReceiptCommand(request,value=>seen.push(value)),undefined);
    assert.equal(request.readableEnded,false);
  }
  const body=await inspectIsolatedReceiptCommand(make(),value=>seen.push(value));
  assert.equal(body.toString(),'{"amountMinor":1234}');
  assert.deepEqual(seen,[{keySha256:sha(key),bodySha256:sha(body)}]);
  await assert.rejects(inspectIsolatedReceiptCommand(make({headers:{"content-type":"application/json"}}),value=>seen.push(value)),/metadata/);
  await assert.rejects(inspectIsolatedReceiptCommand(make({},[Buffer.alloc(8193)]),value=>seen.push(value)),/Oversized/);
  await assert.rejects(inspectIsolatedReceiptCommand(make({},[]),value=>seen.push(value)),/Empty/);
  assert.equal(seen.length,1);
});

test("isolated receipt observer preserves authenticated upstream body, rejects the first transport, and forwards exactly one",async()=>{
  const dir=mkdtempSync(join(tmpdir(),"madrasty-payment-observer-"));
  const path="/api/v1/finance/receipts",body='{"amountMinor":1234}',calls=[],identities=[];
  const backend=createServer((req,res)=>{
    const bytes=[];
    req.on("data",chunk=>bytes.push(chunk));
    req.on("end",()=>{
      calls.push({path:req.url,body:Buffer.concat(bytes).toString(),key:req.headers["idempotency-key"]});
      res.writeHead(201);res.end("authoritative");
    });
  });
  let proxy;
  try{
    const certs=localCertificates(dir);
    const port=await listen(backend),ca=readFileSync(certs.ca);
    proxy=loopbackProxy({...certs.web,origin:"https://127.0.0.1:4301",upstreamPort:port,
      observeReceiptIdentity:identity=>identities.push(identity),
      beforeForward:({url})=>{if(url===path&&identities.length===1)throw Error("isolated rejection");},
    });
    await listen(proxy,4301);
    const submit=()=>new Promise((resolve,reject)=>{
      const req=request({hostname:"127.0.0.1",port:4301,ca,path,method:"POST",
        headers:{"content-type":"application/json","idempotency-key":"fixture-command"}},res=>{
        res.resume();res.on("end",()=>resolve(res.statusCode));
      });
      req.setTimeout(5000,()=>req.destroy(Error("isolated receipt test timed out")));
      req.on("error",reject);req.end(body);
    });
    assert.equal(await submit(),504);
    assert.deepEqual(calls,[]);
    assert.equal(await submit(),201);
    assert.equal(identities.length,2);
    assert.deepEqual(identities[0],identities[1]);
    assert.deepEqual(calls,[{path,body,key:"fixture-command"}]);
  }finally{
    if(proxy)await close(proxy);await close(backend);rmSync(dir,{recursive:true,force:true});
  }
});

const listen=(server,port=0)=>new Promise((resolve,reject)=>server.once("error",reject).listen(port,"127.0.0.1",()=>resolve(server.address().port)));
const close=server=>new Promise(resolve=>server.close(resolve));
function get(port,options={}){
  return new Promise((resolve,reject)=>{
    const req=request({hostname:"127.0.0.1",port,path:"/test?value=1",...options},res=>{
      const chunks=[];res.on("data",chunk=>chunks.push(chunk));res.on("end",()=>resolve({status:res.statusCode,headers:res.headers,body:Buffer.concat(chunks).toString()}));
    });req.on("error",reject);req.end();
  });
}

test("trusted loopback HTTPS forwards the real request and secure cookies, rejecting an untrusted CA and foreign Host",async()=>{
  const dir=mkdtempSync(join(tmpdir(),"madrasty-transport-"));
  const backend=createServer((req,res)=>{
    res.setHeader("Set-Cookie",["__Host-madrasty-session=fixture; Path=/; Secure; HttpOnly; SameSite=Lax","__Host-madrasty-csrf=fixture; Path=/; Secure"]);
    res.end(JSON.stringify({url:req.url,host:req.headers.host,proto:req.headers["x-forwarded-proto"],forwarded:req.headers["x-forwarded-host"]}));
  });
  let proxy;
  try{
    const certificates=localCertificates(dir),port=await listen(backend);
    const origin="https://127.0.0.1:4301";
    proxy=loopbackProxy({...certificates.web,origin,upstreamPort:port});await listen(proxy,4301);
    await assert.rejects(get(4301),error=>["UNABLE_TO_VERIFY_LEAF_SIGNATURE","UNABLE_TO_GET_ISSUER_CERT_LOCALLY"].includes(error.code));
    const ca=readFileSync(certificates.ca);
    const result=await get(4301,{ca,headers:{"x-forwarded-host":"external.example","x-forwarded-proto":"http"}});
    assert.equal(result.status,200);
    assert.deepEqual(JSON.parse(result.body),{url:"/test?value=1",host:"127.0.0.1:4301",proto:"https",forwarded:"127.0.0.1:4301"});
    assert.equal(result.headers["set-cookie"].length,2);
    assert.match(result.headers["set-cookie"][0],/Secure; HttpOnly/);
    assert.equal((await get(4301,{ca,servername:"",headers:{Host:"external.example"}})).status,400);
    assert.throws(()=>loopbackProxy({...certificates.web,origin:"https://external.example",upstreamPort:port}));
  }finally{
    if(proxy)await close(proxy);await close(backend);rmSync(dir,{recursive:true,force:true});
  }
});

// Postgres.js v3.4.9 wraps an existing net.Socket and omits SNI for an IP
// address. Node validates localhost when the IP socket has no _host.
test("database certificate validates the Postgres.js IP socket without disabling hostname verification",async()=>{
  const {createServer:tlsServer,connect:tlsConnect}=await import("node:tls");
  const {connect:tcpConnect}=await import("node:net");
  const dir=mkdtempSync(join(tmpdir(),"madrasty-db-tls-"));
  let server;
  try{
    const certificates=localCertificates(dir);
    server=tlsServer({key:readFileSync(certificates.db.key),cert:readFileSync(certificates.db.cert)},socket=>socket.end());
    const port=await listen(server);
    const dial=async(options={})=>{
      const socket=tcpConnect({host:"127.0.0.1",port});
      await new Promise((resolve,reject)=>socket.once("connect",resolve).once("error",reject));
      return new Promise((resolve,reject)=>{
        const secured=tlsConnect({socket,ca:readFileSync(certificates.ca),rejectUnauthorized:true,...options},()=>{
          const authorized=secured.authorized;secured.end();resolve(authorized);
        });
        secured.once("error",reject);
      });
    };
    assert.equal(await dial(),true);
    await assert.rejects(dial({servername:"wrong.example"}),{code:"ERR_TLS_CERT_ALTNAME_INVALID"});
  }finally{if(server)await close(server);rmSync(dir,{recursive:true,force:true});}
});

test('the isolated proxy holds the request upstream until release and then forwards the unchanged body',async()=>{
  const dir=mkdtempSync(join(tmpdir(),"madrasty-delayed-transport-"));
  const seen=[];
  const backend=createServer((req,res)=>{
    const chunks=[];
    req.on("data",chunk=>chunks.push(chunk));
    req.on("end",()=>{seen.push([req.method,req.url,Buffer.concat(chunks).toString()]);res.writeHead(201);res.end("authoritative");});
  });
  let proxy,release,entered;
  const waiting=new Promise(resolve=>{entered=resolve;});
  const held=new Promise(resolve=>{release=resolve;});
  try{
    const certs=localCertificates(dir);
    const ca=readFileSync(certs.ca),upstreamPort=await listen(backend);
    proxy=loopbackProxy({...certs.web,origin:"https://127.0.0.1:4301",upstreamPort,beforeForward:async ({method,url})=>{
      if(method==="POST"&&url==="/one"){entered();await held;}
    }});
    await listen(proxy,4301);
    const original="real fixture payload";
    const pending=new Promise((resolve,reject)=>{
      const req=request({hostname:"127.0.0.1",port:4301,ca,path:"/one",method:"POST",headers:{"Content-Length":Buffer.byteLength(original)}},res=>{
        let body="";res.setEncoding("utf8");res.on("data",chunk=>{body+=chunk;});
        res.on("end",()=>resolve([res.statusCode,body]));
      });
      req.on("error",reject);req.end(original);
    });
    await waiting;
    assert.equal((await get(4301,{ca})).status,201);
    assert.deepEqual(seen,[["GET","/test?value=1",""]]);
    release();
    assert.deepEqual(await pending,[201,"authoritative"]);
    assert.deepEqual(seen,[["GET","/test?value=1",""],["POST","/one",original]]);
  }finally{release();if(proxy)await close(proxy);await close(backend);rmSync(dir,{recursive:true,force:true});}
});

test('the isolated proxy holds an already-served response until its test releases delivery',async()=>{
  const dir=mkdtempSync(join(tmpdir(),"madrasty-delayed-response-"));
  const seen=[];
  const backend=createServer((req,res)=>{
    seen.push(req.url);
    res.writeHead(200,{"content-type":"text/plain","X-Fixture-Result":"unchanged"});
    res.end("synthetic original");
  });
  let proxy,release,entered;
  const waiting=new Promise(resolve=>{entered=resolve;});
  const held=new Promise(resolve=>{release=resolve;});
  try{
    const certs=localCertificates(dir);
    const ca=readFileSync(certs.ca),upstreamPort=await listen(backend);
    proxy=loopbackProxy({...certs.web,origin:"https://127.0.0.1:4301",upstreamPort,beforeDelivery:async event=>{
      if(event.url==="/one"){
        assert.deepEqual(event,{method:"GET",url:"/one",status:200});
        entered();await held;
      }
    }});
    await listen(proxy,4301);
    let received=false;
    const pending=get(4301,{ca,path:"/one"}).then(result=>{received=true;return result;});
    await waiting;
    assert.deepEqual(seen,["/one"]);
    assert.equal(received,false);
    assert.equal((await get(4301,{ca})).body,"synthetic original");
    assert.equal(received,false);
    release();
    const result=await pending;
    assert.equal(result.status,200);
    assert.equal(result.body,"synthetic original");
    assert.equal(result.headers["x-fixture-result"],"unchanged");
  }finally{release();if(proxy)await close(proxy);await close(backend);rmSync(dir,{recursive:true,force:true});}
});

test('optional local delivery observation distinguishes abort from forwarding the held event',async()=>{
  const dir=mkdtempSync(join(tmpdir(),"madrasty-cancelled-delivery-"));
  const backend=createServer((_req,res)=>{res.writeHead(200);res.end("synthetic old bytes");});
  let proxy,release,record,started;
  const held=new Promise(resolve=>{release=resolve;});
  const began=new Promise(resolve=>{started=resolve;});
  const outcome=new Promise(resolve=>{record=resolve;});
  try{
    const certs=localCertificates(dir),ca=readFileSync(certs.ca),upstreamPort=await listen(backend);
    let matched;
    proxy=loopbackProxy({...certs.web,origin:"https://127.0.0.1:4301",upstreamPort,beforeDelivery:async event=>{
      if(event.url==="/cancel") {matched=event;started();await held;}
    },observeDelivery:(event,stage)=>{
      if(event.url==="/cancel")record([event===matched,stage]);
    }});
    await listen(proxy,4301);
    const ctrl=new AbortController();
    const pending=get(4301,{ca,path:"/cancel",signal:ctrl.signal});
    await began;
    const rejection=assert.rejects(pending,/abort/i);
    ctrl.abort();await rejection;
    // One ordinary complete request proves the proxy has processed the abort
    // before notifying release of the older response.
    assert.equal((await get(4301,{ca})).body,"synthetic old bytes");
    release();
    assert.deepEqual(await outcome,[true,"aborted"]);
  }finally{release();if(proxy)await close(proxy);await close(backend);rmSync(dir,{recursive:true,force:true});}
});

test("terminal observer waits for full original body and treats a gate-generated fallback as aborted",async()=>{
  const dir=mkdtempSync(join(tmpdir(),"madrasty-terminal-delivery-"));
  let finishBody,opening;
  const bodyStarted=new Promise(resolve=>{opening=resolve;});
  const backend=createServer((req,res)=>{
    res.writeHead(200);
    if(req.url==="/slow"){
      res.write("original ");
      finishBody=()=>res.end("body");
      opening();
    }else res.end("must not be forwarded");
  });
  const outcomes=[];
  let proxy;
  try{
    const certs=localCertificates(dir),ca=readFileSync(certs.ca),upstreamPort=await listen(backend);
    proxy=loopbackProxy({...certs.web,origin:"https://127.0.0.1:4301",upstreamPort,
      beforeDelivery:async event=>{if(event.url==="/gate-fail")throw Error("synthetic gate failure");},
      observeCompletedDelivery:(event,stage)=>outcomes.push([event.url,stage]),
    });
    await listen(proxy,4301);
    const slow=get(4301,{ca,path:"/slow"});
    await bodyStarted;
    const fallback=await get(4301,{ca,path:"/gate-fail"});
    assert.equal(fallback.status,504);
    assert.deepEqual(outcomes,[["/gate-fail","aborted"]]);
    finishBody();
    assert.equal((await slow).body,"original body");
    assert.deepEqual(outcomes,[["/gate-fail","aborted"],["/slow","forwarded"]]);
  }finally{finishBody?.();if(proxy)await close(proxy);await close(backend);rmSync(dir,{recursive:true,force:true});}
});

test("isolated Native playback ACK passes exact original signed-teacher body only once",async()=>{
  const dir=mkdtempSync(join(tmpdir(),"madrasty-voice-ack-"));
  const path="/api/v1/threads/00000000-0000-0000-0000-000000000001/delivery-acks";
  const id="00000000-0000-0000-0000-000000000002";
  const body=JSON.stringify({messageIds:[id]});
  const forwarded=[];
  const backend=createServer((req,res)=>{
    const chunks=[];
    req.on("data",chunk=>chunks.push(chunk));
    req.on("end",()=>{
      forwarded.push(Buffer.concat(chunks).toString());
      res.writeHead(200);res.end("authoritative");
    });
  });
  let proxy,accepted=0;
  try{
    const certs=localCertificates(dir);
    proxy=loopbackProxy({...certs.web,origin:"https://127.0.0.1:4301",upstreamPort:await listen(backend),
      isolatedVoiceAck:{
        endpoint:()=>path,
        validate:payload=>{
          assert.deepEqual(payload,{messageIds:[id]});
          assert.equal(accepted++,0);
        },
      },
    });
    await listen(proxy,4301);
    const ca=readFileSync(certs.ca);
    const send=(input,actor)=>new Promise((resolve,reject)=>{
      const req=request({hostname:"127.0.0.1",port:4301,ca,path,method:"POST",
        headers:{"content-type":"application/json","x-school-persona":actor,authorization:"Bearer synthetic"}},res=>{
        res.resume();res.on("end",()=>resolve(res.statusCode));
      });
      req.on("error",reject);req.end(input);
    });
    assert.equal(await send(body,"guardian"),400);
    assert.equal(await send(JSON.stringify({messageIds:[id,id]}),"teacher"),400);
    assert.equal(await send(body,"teacher"),200);
    assert.equal(await send(body,"teacher"),400);
    assert.deepEqual(forwarded,[body]);
  }finally{if(proxy)await close(proxy);await close(backend);rmSync(dir,{recursive:true,force:true});}
});

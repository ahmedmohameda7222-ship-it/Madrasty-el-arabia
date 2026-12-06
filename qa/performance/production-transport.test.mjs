import test from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync,readFileSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {createServer} from "node:http";
import {request} from "node:https";
import {localCertificates,loopbackProxy} from "./production-transport.mjs";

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

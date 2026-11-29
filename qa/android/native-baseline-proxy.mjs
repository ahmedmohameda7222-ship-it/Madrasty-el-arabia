// Disposable CI-only TLS bridge. Real API and local Auth are the only upstreams.
import https from "node:https";
import http from "node:http";
import fs from "node:fs";
import assert from "node:assert/strict";
assert.equal(process.env.QA_PROJECT,"madrasty_final_qa");
assert.equal(process.env.QA_ORIGIN,"http://127.0.0.1:4300");
assert.equal(process.env.QA_AUTH,"http://127.0.0.1:55421");
assert.ok(process.env.QA_ANON_KEY);
const origin="https://localhost:8443";
const alias="sb_publishable_madrasty_local_fixture";
const server=https.createServer({cert:fs.readFileSync(process.argv[2]),key:fs.readFileSync(process.argv[3])},(req,res)=>{
  let url;
  try{url=new URL(req.url??"/",origin);}catch{res.writeHead(400).end();return;}
  if(url.origin!==origin){res.writeHead(400).end();return;}
  if(req.method==="GET"&&url.pathname==="/api/v1/auth/config"){
    // The local provider exposes a legacy anon key and HTTP. Translate only this local
    // config to the pinned TLS adapter; never modify production validation or credentials.
    res.writeHead(200,{"content-type":"application/json","cache-control":"no-store"});
    res.end(JSON.stringify({data:{origin,publishableKey:alias}}));return;
  }
  const auth=url.pathname.startsWith("/auth/v1/");
  if(!auth&&!url.pathname.startsWith("/api/v1/")){res.writeHead(404).end();return;}
  const port=auth?55421:4300;
  const headers={...req.headers,host:"127.0.0.1:"+port};
  if(auth){
    if(headers.apikey!==alias){res.writeHead(403).end();return;}
    headers.apikey=process.env.QA_ANON_KEY;
  }
  delete headers.connection;
  const upstream=http.request({hostname:"127.0.0.1",port,path:url.pathname+url.search,method:req.method,headers},up=>{
    res.writeHead(up.statusCode??502,up.headers);
    up.pipe(res);
    // Never log headers, bodies, query strings, tokens, credentials or fixture names.
    console.log(req.method,url.pathname.replace(/[a-f0-9-]{36}/gi,":id"),up.statusCode);
  });
  upstream.on("error",()=>{if(!res.headersSent)res.writeHead(502);res.end();});
  req.on("aborted",()=>upstream.destroy());
  res.on("close",()=>upstream.destroy());
  req.pipe(upstream);
});
server.listen(8443,"127.0.0.1",()=>console.log("Local native TLS bridge listening on loopback"));

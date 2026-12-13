import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {mkdtempSync,readFileSync,rmSync,writeFileSync} from "node:fs";
import {createServer,request} from "node:http";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {test} from "node:test";

test("the private WI byte observation leaves a real chunked response unchanged and ignores every other path",async()=>{
  const dir=mkdtempSync(join(tmpdir(),"wi-byte-tap-test-"));
  const target=join(dir,"target"),log=join(dir,"wire");
  process.env.QA_V3_WI_AUDIO_WIRE="1";
  process.env.QA_WI_AUDIO_WIRE_TARGET=target;
  process.env.QA_WI_AUDIO_WIRE_LOG=log;
  await import("./wi-voice-byte-tap.cjs");
  const thread="aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",media="bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb";
  const path="/api/v1/threads/"+thread+"/media/"+media;
  const bytes=Buffer.from("isolated synthetic byte sample");
  writeFileSync(target,createHash("sha256").update(path).digest("hex")+" de-original\n",{mode:0o600});
  const http=createServer((_req,res)=>{
    res.setHeader("Media-Content-Length",bytes.length);
    res.write(bytes.subarray(0,5));
    res.end(bytes.subarray(5));
  });
  await new Promise(resolve=>http.listen(0,"127.0.0.1",resolve));
  try{
    const get=path=>new Promise((resolve,reject)=>{
      const req=request({hostname:"127.0.0.1",port:http.address().port,path,headers:{host:"127.0.0.1:4300","sec-fetch-dest":"audio"}},res=>{
        const parts=[];res.on("data",chunk=>parts.push(chunk));
        res.on("end",()=>resolve({data:Buffer.concat(parts),headers:res.headers}));
      });
      req.on("error",reject);req.end();
    });
    const real=await get(path),other=await get(path+"?other=1");
    assert.deepEqual(real.data,bytes);
    assert.deepEqual(other.data,bytes);
    assert.equal(real.headers["transfer-encoding"],"chunked");
    const raw=readFileSync(log,"utf8");
    assert.ok(!raw.includes(path)&&!raw.includes(media)&&!raw.includes(bytes.toString()));
    const rows=raw.trim().split("\n").map(line=>JSON.parse(line));
    assert.equal(rows.length,1);
    const {started,finished,...rest}=rows[0];
    assert.ok(started<=finished);
    assert.deepEqual(rest,{n:1,phase:"de-original",type:"audio",range:"none",terminal:"flushed-to-os",
      bodyBytes:bytes.length,status:200,length:null,metaLength:bytes.length,transfer:"chunked"});
  }finally{
    await new Promise(resolve=>http.close(resolve));
    rmSync(dir,{recursive:true,force:true});
  }
});

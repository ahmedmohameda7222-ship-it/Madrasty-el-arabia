import assert from 'node:assert/strict';
import {test} from 'node:test';
import {actionsEvidenceReader} from './evidence-github-read.mjs';

const repository='ahmedmohameda7222-ship-it/Madrasty-el-arabia';
const token='only-github-api-gets-this';
function stub(responses){
  const calls=[];
  const request=async(url,options)=>{
    calls.push({url:String(url),authorization:options.headers.authorization,redirect:options.redirect});
    return responses.shift();
  };
  return {calls,read:actionsEvidenceReader({repository,token,request})};
}

test('reads an exact run and streams a signed archive without forwarding the token',async()=>{
  const {calls,read}=stub([
    Response.json({id:42}),
    new Response(null,{status:302,headers:{location:'https://example.blob.core.windows.net/qa/archive?signature=redacted'}}),
    new Response('zip'),
  ]);
  assert.equal((await read.run(42)).id,42);
  assert.equal((await read.archive(101)).toString(),'zip');
  assert.match(calls[0].url,/^https:\/\/api[.]github[.]com\/repos\/.+\/actions\/runs\/42$/);
  assert.equal(calls[0].authorization,'Bearer '+token);
  assert.equal(calls[1].authorization,'Bearer '+token);
  assert.equal(calls[2].authorization,undefined);
  assert.ok(calls.every(call=>call.redirect==='manual'));
});

test('rejects invalid IDs, cross-service redirects, second redirects and oversized streams',async()=>{
  let t=stub([new Response(null,{status:302,headers:{location:'https://unknown.example/anything'}})]);
  await assert.rejects(t.read.archive(101),/unapproved evidence download host/);
  assert.equal(t.calls.length,1);
  await assert.rejects(t.read.run('../outside'),/invalid Actions evidence ID/);
  t=stub([new Response(null,{status:302,headers:{location:'https://example.blob.core.windows.net/qa/archive'}}),new Response(null,{status:302,headers:{location:'https://example.blob.core.windows.net/other'}})]);
  await assert.rejects(t.read.archive(101),/download status 302/);
  t=stub([new Response('blocked',{headers:{'content-length':'33554433'}})]);
  await assert.rejects(t.read.jobs(42),/too large/);
});


test('reads pin-safe per-attempt run and job endpoints for exact shard reruns',async()=>{
  const {calls,read}=stub([Response.json({id:42,run_attempt:2}),Response.json({jobs:[{id:7,run_attempt:2}]})]);
  assert.equal((await read.runAttempt(42,2)).run_attempt,2);
  assert.deepEqual(await read.jobsAttempt(42,2),[{id:7,run_attempt:2}]);
  assert.match(calls[0].url,/\/runs\/42\/attempts\/2$/);
  assert.match(calls[1].url,/\/runs\/42\/attempts\/2\/jobs[?]per_page=100&page=1$/);
  await assert.rejects(read.jobsAttempt(42,'../jobs'),/invalid Actions evidence ID/);
});

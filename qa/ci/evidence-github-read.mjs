import assert from 'node:assert/strict';

const MiB=1024*1024;
const api='https://api.github.com';
const downloadHosts=['blob.core.windows.net','actions.githubusercontent.com','githubusercontent.com','github.com'];

function id(value){
  const n=typeof value==='number'?value:typeof value==='string'&&/^[1-9]\d{0,14}$/.test(value)?Number(value):NaN;
  assert.ok(Number.isSafeInteger(n)&&n>0,'invalid Actions evidence ID');
  return String(n);
}

async function body(response,limit){
  const declared=Number(response.headers.get('content-length'));
  assert.ok(!Number.isFinite(declared)||declared<=limit,'Actions evidence download is too large');
  const chunks=[];
  let size=0;
  if(response.body)for await(const chunk of response.body){
    size+=chunk.byteLength;
    assert.ok(size<=limit,'Actions evidence download is too large');
    chunks.push(Buffer.from(chunk));
  }
  return Buffer.concat(chunks,size);
}

export function actionsEvidenceReader({repository,token,request=fetch}){
  assert.match(repository,/^[A-Za-z0-9][A-Za-z0-9-]*\/[A-Za-z0-9][A-Za-z0-9_.-]*$/,'invalid Actions repository');
  assert.ok(typeof token==='string'&&token.length>0,'Actions read credential is required');
  const root=api+'/repos/'+repository+'/actions/';
  // Credential-bearing requests can reach only the fixed GitHub API origin.
  // Download locations are signed by GitHub; request those once without auth.
  const auth={authorization:'Bearer '+token,accept:'application/vnd.github+json','x-github-api-version':'2022-11-28'};
  const get=(url,headers)=>request(url,{method:'GET',headers,redirect:'manual',signal:AbortSignal.timeout(30_000)});
  async function json(path){
    const res=await get(root+path,auth);
    assert.equal(res.status,200,'Actions API status '+res.status);
    return JSON.parse((await body(res,4*MiB)).toString('utf8'));
  }
  async function pageList(path,key){
    const result=[];
    for(let page=1;page<=10;page++){
      const data=await json(path+'?per_page=100&page='+page);
      const entries=data[key];
      assert.ok(Array.isArray(entries),'expected Actions evidence page');
      result.push(...entries);
      if(entries.length<100)return result;
    }
    throw new Error('Actions evidence pagination exceeded its bound');
  }
  async function download(path,limit){
    const initial=await get(root+path,auth);
    if(initial.status===200)return body(initial,limit);
    assert.equal(initial.status,302,'Actions download status '+initial.status);
    const url=new URL(initial.headers.get('location')??'');
    assert.ok(url.protocol==='https:'&&!url.username&&!url.password&&!url.port&&
      downloadHosts.some(host=>url.hostname===host||url.hostname.endsWith('.'+host)),
      'unapproved evidence download host');
    const remote=await get(url,{accept:'application/octet-stream'});
    assert.equal(remote.status,200,'Actions download status '+remote.status);
    return body(remote,limit);
  }
  return Object.freeze({
    run:async runId=>json('runs/'+id(runId)),
    runAttempt:async(runId,attempt)=>json('runs/'+id(runId)+'/attempts/'+id(attempt)),
    jobsAttempt:async(runId,attempt)=>pageList('runs/'+id(runId)+'/attempts/'+id(attempt)+'/jobs','jobs'),
    jobs:async runId=>pageList('runs/'+id(runId)+'/jobs','jobs'),
    artifacts:async runId=>pageList('runs/'+id(runId)+'/artifacts','artifacts'),
    logs:async jobId=>(await download('jobs/'+id(jobId)+'/logs',16*MiB)).toString('utf8'),
    archive:async artifactId=>download('artifacts/'+id(artifactId)+'/zip',32*MiB),
  });
}

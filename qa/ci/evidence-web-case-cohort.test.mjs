import assert from 'node:assert/strict';
import {test} from 'node:test';
import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {crc32,deflateSync} from 'node:zlib';
import {readFileSync} from 'node:fs';
import {getWebLane} from './web-selection.mjs';
import {firstWebCaseCohort,verifyWebCaseCohort,webCaseCohortSources} from './evidence-web-case-cohort.mjs';

const lock=JSON.parse(readFileSync(new URL('./web-selection-lock.json',import.meta.url),'utf8'));
const candidate='c407b8e8a7ce2bfc2b33b1777f5424d5fef570cc';
const {repository,branch,workflow,marker}=firstWebCaseCohort;
const runId=49005505944,attempt=2,repositoryId=567,artifactId=111;
const source=webCaseCohortSources().find(item=>item.profile==='ios');
const calendar='calendar-modal-focus-loop-ios',tab='clean-tab-context-ios';
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
function pngChunk(type,data){
  const prefix=Buffer.alloc(8);prefix.writeUInt32BE(data.length);prefix.write(type,4);
  const suffix=Buffer.alloc(4);suffix.writeUInt32BE(crc32(Buffer.concat([Buffer.from(type),data])));
  return Buffer.concat([prefix,data,suffix]);
}
const header=Buffer.alloc(13);header.writeUInt32BE(10,0);header.writeUInt32BE(10,4);header[8]=8;header[9]=2;
const png=Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),pngChunk('IHDR',header),
  pngChunk('IDAT',deflateSync(Buffer.alloc(31*10))),pngChunk('IEND',Buffer.alloc(0))]);
const json=value=>Buffer.from(JSON.stringify(value));
function zip(members){
  const script=`
import base64,io,json,sys,zipfile,warnings
warnings.filterwarnings('ignore',message='Duplicate name')
output=io.BytesIO()
with zipfile.ZipFile(output,'w',compression=zipfile.ZIP_DEFLATED) as z:
    for name,value in json.load(sys.stdin): z.writestr(name,base64.b64decode(value))
sys.stdout.buffer.write(output.getvalue())
`;
  const result=spawnSync('python3',['-c',script],{
    input:JSON.stringify(members.map(([name,value])=>[name,value.toString('base64')])),
  });
  assert.equal(result.status,0);
  return result.stdout;
}
function make({both=false,failFirst=false,diagnoses=false,edit=()=>{},editMembers=()=>{},editPayload=()=>{}}={}){
  const children=[],members=[];
  for(const [index,lane] of [calendar,tab].entries()){
    if(!both&&index===(failFirst?0:1)){
      const failed={lane,status:'failed',stage:'child-execution'};
      if(diagnoses){
        const [spec]=getWebLane(lane).specs;
        const path='diagnostics/'+lane+'/'+spec.requiredPngs[0];
        failed.failureSites=[spec.file+':91:7',spec.file+':104:18'];
        failed.diagnostics=[{path,sha256:sha(png)}];
        members.push([path,png]);
      }
      children.push(failed);continue;
    }
    const evidence=`children/${lane}/evidence.json`;
    const paths=getWebLane(lane).specs[0].requiredPngs;
    const payload={candidate,lane,engine:source.engine,project:source.project,selected:1,passed:1,
      selectionDigests:lock[lane],screenshots:paths.map(path=>({path,sha256:sha(png)}))};
    editPayload(payload);
    const child=json(payload);
    children.push({lane,status:'verified',evidence,evidenceSha256:sha(child)});
    members.push([evidence,child],...paths.map(path=>[`children/${lane}/${path}`,png]));
  }
  const manifest={version:1,candidate,cohort:source.lane,profile:source.profile,engine:source.engine,project:source.project,children};
  edit(manifest);
  members.push(['cohort.json',json(manifest)]);
  editMembers(members);
  const bytes=zip(members);
  const run={id:runId,run_attempt:attempt,path:workflow,event:'push',head_sha:candidate,head_branch:branch,
    head_commit:{message:marker},repository:{full_name:repository,id:repositoryId},head_repository:{full_name:repository,id:repositoryId}};
  const conclusion=both?'success':'failure';
  const date=time=>'2026-12-12T18:'+time+'Z';
  const job={id:83246,run_id:run.id,run_attempt:attempt,head_sha:candidate,name:source.job,status:'completed',conclusion,steps:[
    {name:'Execute required V3 scenarios on the loopback app',number:7,status:'completed',conclusion,started_at:date('00:00'),completed_at:date('02:11')},
    {name:'Run actions/upload-artifact@v4',number:8,status:'completed',conclusion:'skipped'},
    {name:'Run actions/upload-artifact@v4',number:9,status:'completed',conclusion:'success',started_at:date('02:12'),completed_at:date('02:15')},
  ]};
  const artifact={id:artifactId,name:source.artifact,expired:false,size_in_bytes:bytes.length,digest:'sha256:'+sha(bytes),workflow_run:{
    id:runId,head_branch:branch,head_sha:candidate,repository_id:repositoryId,head_repository_id:repositoryId,
  }};
  const log=[...children.map((row,index)=>date('02:10.'+(index+1))+' '+row.lane+': '+row.status+(row.stage?' ('+row.stage+')':'')+(row.failureSites?' at '+row.failureSites.join(', '):'')),
    date('02:14.2')+` Artifact ${artifact.name} has been successfully uploaded! Final size is ${bytes.length} bytes. Artifact ID is ${artifactId}`].join('\n');
  return {profile:'ios',candidate,repository,branch,expectedRunId:runId,expectedRunAttempt:attempt,run,job,artifact,log,bytes};
}
test('exact mixed red cohort may give verified bounded proof for the successful sibling, in either order',()=>{
  for(const failFirst of [true,false]){
    const result=verifyWebCaseCohort(make({failFirst}));
    assert.equal(result.jobConclusion,'failure');
    assert.equal(result.runAttempt,attempt);
    assert.deepEqual(result.children.map(x=>[x.caseId,x.status]),[
      ['UI-T07-01',failFirst?'failed':'verified'],['UI-T04-02',failFirst?'verified':'failed'],
    ]);
    const verified=result.children.find(row=>row.status==='verified');
    const failed=result.children.find(row=>row.status==='failed');
    assert.equal(verified.observationOnly,true);
    assert.equal(verified.screenshots.length,2);
    assert.equal(failed.screenshots,undefined);
    assert.equal(result.completeCase,false);
    assert.equal(result.finalReadinessClaim,false);
  }
  assert.equal(verifyWebCaseCohort(make({both:true})).jobConclusion,'success');
});
test('rejects wrong run attempt, branch, candidate, marker, workflow, archive ID and hash',()=>{
  const base=make();
  for(const bad of [
    {...base,expectedRunId:1},{...base,expectedRunAttempt:1},{...base,branch:'main'},{...base,candidate:'a'.repeat(40)},
    {...base,run:{...base.run,path:'.github/workflows/ci-v3-final.yml'}},
    {...base,run:{...base.run,head_commit:{message:`V3_CASE_COHORT_RETRY ${calendar}`}}},
    {...base,job:{...base.job,run_attempt:1}},
    {...base,job:{...base.job,name:'browser ('+calendar+', webkit, webkit, true)'}},
    {...base,artifact:{...base.artifact,id:222}},
    {...base,artifact:{...base.artifact,digest:'sha256:'+'1'.repeat(64)}},
  ])assert.throws(()=>verifyWebCaseCohort(bad));
});
test('requires exactly one successful cohort upload and exact in-step execution log rows, never skipped',()=>{
  const base=make(),steps=base.job.steps;
  for(const changed of [
    steps.slice(1),[...steps,steps[2]],[steps[0],{...steps[1],conclusion:'success'},steps[2]],
    [{...steps[0],conclusion:'skipped'},steps[1],steps[2]],
  ])assert.throws(()=>verifyWebCaseCohort({...base,job:{...base.job,steps:changed}}));
  const [first,second,upload]=base.log.split('\n');
  for(const log of [
    [first,first,second,upload].join('\n'),[first,upload].join('\n'),
    [first.replace('18:02:10','18:03:00'),second,upload].join('\n'),
    [first,second.replace('failed (child-execution)','not-selected'),upload].join('\n'),
    [first,second,upload.replace('18:02:14','18:03:14')].join('\n'),
  ])assert.throws(()=>verifyWebCaseCohort({...base,log}));
  assert.throws(()=>verifyWebCaseCohort(make({edit:m=>{m.children[1]={lane:tab,status:'not-selected'};}})));
});
test('no duplicate or extra zip member, forged manifests, new screenshot or modified screenshot can be ingested',()=>{
  for(const options of [
    {editMembers:m=>m.push(m[0])},
    {editMembers:m=>m.push(['trace.zip',Buffer.from('trace')])},
    {edit:m=>{m.children[0].evidenceSha256='f'.repeat(64);}},
    {editPayload:p=>{p.selectionDigests=['f'.repeat(64)];}},
    {editPayload:p=>{p.screenshots[0].path='qa-artifacts/ui-after/other.png';}},
    {editMembers:m=>{m[1][1]=Buffer.concat([png,Buffer.from('modified')]);}},
  ])assert.throws(()=>verifyWebCaseCohort(make(options)));
});


test('accepts only original bounded failed screenshots and exact safe execution sites without promoting them',()=>{
  const base=make({diagnoses:true,failFirst:true});
  const result=verifyWebCaseCohort(base);
  assert.equal(result.jobConclusion,'failure');
  assert.equal(result.children[0].status,'failed');
  assert.equal(result.children[0].screenshots,undefined);
  assert.equal(result.children[0].observationOnly,undefined);
  assert.equal(result.children[0].failureSites.length,2);
  assert.equal(result.children[0].diagnostics.length,1);
  assert.equal(result.children[1].status,'verified');
  assert.throws(()=>verifyWebCaseCohort({...base,log:base.log.replace(':91:7',':92:7')}),/exact execution child rows/);
  assert.throws(()=>verifyWebCaseCohort(make({diagnoses:true,edit:m=>{m.children[1].failureSites=[calendar+'.spec.ts:3:4'];}})));
  assert.throws(()=>verifyWebCaseCohort(make({diagnoses:true,edit:m=>{m.children[1].diagnostics[0].path='diagnostics/other/private.png';}})));
  assert.throws(()=>verifyWebCaseCohort(make({diagnoses:true,edit:m=>{m.children[1].diagnostics[0].sha256='c'.repeat(64);}})));
  assert.throws(()=>verifyWebCaseCohort(make({diagnoses:true,editMembers:m=>m.push(m.find(([name])=>name.startsWith('diagnostics/')))})));
  assert.throws(()=>verifyWebCaseCohort(make({diagnoses:true,editMembers:m=>m.push(['diagnostics/'+tab+'/qa-artifacts/ui-after/clean-tab-context-ios-attendance.png',png])})));
  const invalid=Buffer.from(png);invalid[20]=127;
  assert.throws(()=>verifyWebCaseCohort(make({diagnoses:true,
    edit:m=>{m.children[1].diagnostics[0].sha256=sha(invalid);},
    editMembers:m=>{m.find(([name])=>name.startsWith('diagnostics/'))[1]=invalid;}})),/unsupported cohort PNG dimensions/);
});

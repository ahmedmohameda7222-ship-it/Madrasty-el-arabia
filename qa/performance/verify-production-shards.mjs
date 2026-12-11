import assert from 'node:assert/strict';
import {readFileSync,readdirSync,mkdirSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {productionSlices,mergeNavigation,journeys} from './production-shards.mjs';
import {assessJourneyReport} from './acceptance-budget.mjs';
const [root,baselineSha,candidateSha]=process.argv.slice(2);
assert.ok(root&&/^[a-f0-9]{40}$/.test(baselineSha)&&/^[a-f0-9]{40}$/.test(candidateSha),'Expected exact baseline and candidate SHAs');
const read=(dir,file)=>JSON.parse(readFileSync(join(dir,file),'utf8'));
const expected=[];
const grouped=new Map();
for(const revision of ['baseline','candidate']){
 for(const slice of productionSlices()){
  if(revision==='baseline'&&slice.startsWith('invariants-'))continue;
  const name='production-shard-result-'+revision+'-'+slice;
  expected.push(name);
  const dir=join(root,name);
  const marker=read(dir,'production-slice.json');
  assert.deepEqual(marker,{slice,revision,head:revision==='baseline'?baselineSha:candidateSha,harnessSha:candidateSha},name);
  const [kind,browser,part,role,batch]=slice.split('-');
  if(kind==='nav'){
   const report=read(dir,'navigation-'+role+'-'+browser+'-'+part+'.json');
   assert.equal(report.head,marker.head);assert.equal(report.harnessSha,marker.harnessSha);
   assert.equal(report.network,part);assert.equal(report.scenario.persona,role);
   assert.equal(report.sampleBatch,Number(batch));assert.equal(report.baselineDiagnostic,revision==='baseline');
   const key=revision+'/'+browser+'/'+part+'/'+role;
   const group=grouped.get(key)??[];group.push(report);grouped.set(key,group);
  }else if(kind==='journey'){
   const report=read(dir,browser+'-'+journeys[part][0]+'.json');
   assert.ok(assessJourneyReport(report,5).pass,name+' requires five independent passes');
  }
 }
}
assert.deepEqual(readdirSync(root).sort(),expected.sort(),'Missing or unexpected shard evidence');
const summary=[];
for(const [group,reports] of grouped){
 const result=mergeNavigation(reports);summary.push({group,...result});
 console.log('NAVIGATION ACCEPTANCE',JSON.stringify({group,...result}));
 if(group.startsWith('candidate/'))assert.ok(result.pass,group+' failed original production budgets');
}
assert.equal(grouped.size,18,'Both revisions must report all nine navigation groups');
mkdirSync('qa-artifacts/performance',{recursive:true});
writeFileSync('qa-artifacts/performance/production-shard-summary.json',JSON.stringify(summary,null,2)+'\n');
console.log('Verified '+expected.length+' exact-revision slices, 20 observations per candidate route and 20 independent passes per critical journey.');

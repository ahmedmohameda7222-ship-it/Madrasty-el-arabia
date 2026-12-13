import assert from 'node:assert/strict';
import {test} from 'node:test';
import {productionSlices} from '../performance/production-shards.mjs';
import {performanceMatrix} from './performance-selection.mjs';

test('full paired CI selection preserves all original strict budgets, with candidate-only invariants',()=>{
  const {include}=performanceMatrix('full');
  const original=productionSlices();
  assert.deepEqual(include.filter(x=>x.revision==='candidate').map(x=>x.slice),original);
  assert.deepEqual(include.filter(x=>x.revision==='baseline').map(x=>x.slice),original.filter(x=>!x.startsWith('invariants-')));
  assert.equal(new Set(include.map(x=>x.revision+':'+x.slice)).size,include.length);
  assert.throws(()=>performanceMatrix('quick-success'),/unknown performance mode/i);
});

test('shadow runs one comparable baseline and candidate role, not the full gate',()=>{
  assert.deepEqual(performanceMatrix('shadow').include,[{revision:'baseline',slice:'api-guardian'},{revision:'candidate',slice:'api-guardian'}]);
});

test('Final requires exact baseline/candidate strict evidence, not green shadow timing alone',async()=>{
  const {parse}=await import('yaml');
  const {readFileSync}=await import('node:fs');
  const workflow=parse(readFileSync('.github/workflows/ci-v3-final.yml','utf8'));
  const job=workflow.jobs['performance-slices'];
  assert.ok(job);
  assert.deepEqual(job.needs,['performance-plan']);
  assert.ok(workflow.jobs['require-final'].needs.includes('performance-completeness'));
  assert.match(JSON.stringify(workflow.jobs['performance-completeness'].steps),/verify-production-shards\.mjs/);
  assert.match(JSON.stringify(job.steps),/QA_PERFORMANCE_HARNESS_SHA/);
  assert.match(JSON.stringify(job.steps),/run-production\.mjs/);
});

test('Guardian Finance baseline measurement reruns exactly the immutable reference and current comparison',()=>{
  assert.deepEqual(performanceMatrix('guardian-finance-pair').include,[
    {revision:'baseline',slice:'journey-chromium-finance-3'},
    {revision:'candidate',slice:'journey-chromium-finance-3'},
  ]);
  assert.ok(performanceMatrix('full').include.some(row=>row.revision==='baseline'&&row.slice==='journey-chromium-finance-3'));
});


test('reference recovery selects only the three observed pinned-reference failures outside the ongoing pair',()=>{
  assert.deepEqual(performanceMatrix('reference-recovery').include,[
    {revision:'baseline',slice:'journey-chromium-finance-0'},
    {revision:'baseline',slice:'journey-chromium-finance-2'},
    {revision:'baseline',slice:'nav-webkit-normal-guardian-1'},
  ]);
});


test('standalone Guardian Preferences recovery is only the two actually failing engine slices',()=>{
  assert.deepEqual(performanceMatrix('guardian-preferences-navigation').include,[
    {revision:'candidate',slice:'nav-chromium-normal-guardian-0'},
    {revision:'candidate',slice:'nav-webkit-normal-guardian-0'},
  ]);
});

test('fresh-branch Finance and Guardian gap replay selects only the three uncovered red scopes',()=>{
  const selected=performanceMatrix('webkit-finance-and-guardian-gaps').include;
  assert.deepEqual(selected,[
    {revision:'baseline',slice:'journey-webkit-finance-0'},
    {revision:'candidate',slice:'nav-webkit-normal-guardian-2'},
    {revision:'candidate',slice:'nav-chromium-normal-guardian-1'},
  ]);
  const key=({revision,slice})=>revision+':'+slice;
  const full=new Set(performanceMatrix('full').include.map(key));
  const finished=new Set(['guardian-finance-pair','reference-recovery','guardian-preferences-navigation']
    .flatMap(mode=>performanceMatrix(mode).include.map(key)));
  assert.ok(selected.every(row=>full.has(key(row))&&!finished.has(key(row))));
  assert.throws(()=>performanceMatrix('webkit-finance-and-guardian-gaps:arbitrary'),/Unknown performance mode/);
});

test('remaining replay is exactly the original red shard set minus recovered keys',()=>{
  const key=({revision,slice})=>revision+':'+slice;
  const full=new Set(performanceMatrix('full').include.map(key));
  const recovered=new Set(['guardian-finance-pair','reference-recovery','guardian-preferences-navigation','webkit-finance-and-guardian-gaps']
    .flatMap(mode=>performanceMatrix(mode).include.map(key)));
  // R304 jobs 150716434088–150716434384 and 150716437038–150716437358.
  const originalFailures=[
    ...['chromium','webkit'].flatMap(engine=>[0,1,2,3].map(batch=>'baseline:journey-'+engine+'-finance-'+batch)),
    'baseline:nav-webkit-normal-guardian-1',
    ...['chromium-normal','webkit-normal','chromium-throttled']
      .flatMap(lane=>[0,1,2,3].map(batch=>'candidate:nav-'+lane+'-guardian-'+batch)),
  ];
  const selected=performanceMatrix('remaining-finance-and-guardian-gaps').include;
  assert.equal(selected.length,12);
  assert.deepEqual(selected.map(key).sort(),originalFailures.filter(row=>!recovered.has(row)).sort());
  assert.ok(selected.every(row=>full.has(key(row))));
  assert.throws(()=>performanceMatrix('remaining-finance-and-guardian-gaps:arbitrary'),/Unknown performance mode/);
});

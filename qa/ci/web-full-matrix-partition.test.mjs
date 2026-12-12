import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {chmodSync,mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import test from 'node:test';
import {parse} from 'yaml';

const web=parse(readFileSync('.github/workflows/ci-v3-web.yml','utf8'));
const final=parse(readFileSync('.github/workflows/ci-v3-final.yml','utf8'));
const selector=web.jobs.matrix.steps.find(step=>step.id==='select');
const originalFull=selector.run.split('\n').find(line=>line.trim().startsWith('full)')).trim()
  .replace(/^full\) /,'').replace(/ ;;$/,'');
const launch=(script,mode,matrix,pushMarker='')=>{
  const dir=mkdtempSync(join(tmpdir(),'v3-web-matrix-'));
  const out=join(dir,'output');
  try{
    if(matrix){
      writeFileSync(join(dir,'node'),'#!/usr/bin/env bash\nprintf "%s\\n" "$MATRIX_FIXTURE"\n');
      chmodSync(join(dir,'node'),0o755);
    }
    const result=spawnSync('bash',['-c',script],{
      env:{...process.env,GITHUB_OUTPUT:out,MODE:mode,PUSH_MARKER:pushMarker,
        ...(matrix&&{PATH:dir+':'+process.env.PATH,MATRIX_FIXTURE:JSON.stringify(matrix)})},
      encoding:'utf8',timeout:20_000,
    });
    if(result.status!==0)return {failed:true,status:result.status,stderr:result.stderr};
    const output=Object.fromEntries(readFileSync(out,'utf8').trim().split('\n').map(line=>{
      const sep=line.indexOf('=');
      return [line.slice(0,sep),JSON.parse(line.slice(sep+1))];
    }));
    return output;
  }finally{rmSync(dir,{force:true,recursive:true});}
};
const original=()=>launch('set -euo pipefail\n'+originalFull+'\nprintf "original=%s\\n" "$lanes" >> "$GITHUB_OUTPUT"','full').original.include;
const rows=count=>({include:Array.from({length:count},(_,i)=>({lane:'exact-'+i,project:'chromium',engine:'chromium',artifacts:true}))});
const selectorScript=selector.run;

test('real Full split is complete, disjoint, ordered and below GitHub per-job cap',()=>{
  const selected=original(),existing=launch(selectorScript,'full');
  assert.ok(selected.length>256);
  assert.equal(existing.has_tail,true);
  assert.ok([existing.lanes,existing.lanes_tail].every(m=>m.include.length>0&&m.include.length<=256));
  const result=[...existing.lanes.include,...existing.lanes_tail.include];
  assert.deepEqual(result,selected);
  assert.equal(new Set(result.map(row=>row.lane)).size,result.length);
});
test('existing scoped selection stays on the original job; smoke uses only two public profiles',()=>{
  const scoped=launch(selectorScript,'shadow');
  assert.equal(scoped.has_tail,false);
  assert.equal(scoped.lanes.include.length,8);
  assert.deepEqual(scoped.lanes_tail,{include:[]});
  assert.match(selectorScript,/V3_WEB_MATRIX_SPLIT_SMOKE/);
  const smoke=launch(selectorScript,'shadow',undefined,'V3_WEB_MATRIX_SPLIT_SMOKE');
  assert.equal(smoke.has_tail,true);
  assert.deepEqual(smoke.lanes.include,[{lane:'sign-in-errors-chromium',project:'chromium',engine:'chromium',artifacts:false}]);
  assert.deepEqual(smoke.lanes_tail.include,[{lane:'sign-in-errors-webkit',project:'webkit',engine:'webkit',artifacts:false}]);
});
test('Full splitter rejects empty, duplicate or unrepresentable matrices rather than dropping work',()=>{
  for(const invalid of [rows(0),rows(513),{include:[...rows(256).include,rows(1).include[0]]}]){
    assert.equal(launch(selectorScript,'full',invalid).failed,true);
  }
  const exact=launch(selectorScript,'full',rows(512));
  assert.deepEqual([exact.lanes.include.length,exact.lanes_tail.include.length],[256,256]);
});
test('reusable Final parent and exact leaf name retained, same runner steps without permission changes',()=>{
  const front=web.jobs.browser,tail=web.jobs['browser-tail'];
  assert.equal(front.name,undefined);
  assert.equal(tail.name,'browser (${{ matrix.lane }}, ${{ matrix.project }}, ${{ matrix.engine }}, ${{ matrix.artifacts }})');
  assert.equal(tail.if,"needs.matrix.outputs.has_tail == 'true'");
  assert.equal(tail.strategy.matrix,'${{ fromJSON(needs.matrix.outputs.lanes_tail) }}');
  assert.deepEqual(front.steps,tail.steps);
  assert.equal(tail['runs-on'],front['runs-on']);
  assert.equal(tail['timeout-minutes'],front['timeout-minutes']);
  assert.equal(tail.strategy['fail-fast'],front.strategy['fail-fast']);
  assert.equal(tail.needs,front.needs);
  assert.deepEqual(web.permissions,{contents:'read'});
  assert.equal(front.permissions,undefined);
  assert.equal(tail.permissions,undefined);
  assert.deepEqual(final.jobs.web.with,{mode:'full'});
  assert.equal(final.jobs.web.uses,'./.github/workflows/ci-v3-web.yml');
  assert.ok(Object.values(final.jobs).some(job=>Array.isArray(job.needs)&&job.needs.includes('web')));
});

test('push routing resolves in Bash without provider expression growth or widening the recovery matrix',()=>{
  assert.equal(selector.env.MODE,"${{ inputs.mode || '' }}");
  const modePrefix=selectorScript.slice(0,selectorScript.indexOf('case "$MODE" in'));
  const modeOnly=(marker,requested='')=>{
    const result=spawnSync('bash',['-c',modePrefix+'\nprintf "%s" "$MODE"'],{
      env:{...process.env,PUSH_MARKER:marker,MODE:requested},encoding:'utf8',
    });
    assert.equal(result.status,0,result.stderr);
    return result.stdout;
  };
  assert.equal(modeOnly('V3_WEB_MATRIX_ROUTING_RECOVERY','full'),'full');
  assert.equal(modeOnly('V3_WEB_MATRIX_ROUTING_RECOVERY\nunexpected'),'shadow');
  assert.equal(modeOnly('V3_WEB_SEARCH_HOLD_RETRY one'),'search-hold-single');
  assert.equal(modeOnly('V3_WEB_SEARCH_HOLD_RETRY_other'),'shadow');
  assert.equal(modeOnly('V3_CASE_A390_GRADE_AND_WD_PRESS_RETEST'),'mapped-wd-calendar-press');
  assert.equal(modeOnly('V3_CASE_SIGNED_REPORT_AND_IMPORT_RECEIPT_RETRY'),'mapped-final-import-receipt');
  assert.equal(modeOnly('V3_CASE_VOICE_AND_CONVERSATION_EDGE'),'mapped-conversation-menu-edge');
  assert.equal(modeOnly('V3_WEB_GRADEBOOK_NUMERIC_PROFILES_AND_NATIVE_G5_RECOVERY'),'mapped-gradebook-numeric-web');
  const laneNames=launch(selectorScript,'',undefined,'V3_WEB_MATRIX_ROUTING_RECOVERY').lanes.include.map(row=>row.lane).sort();
  assert.deepEqual(laneNames,[
    'calendar-desktop-press-feedback',
    ...['conversation-menu-edge','family-import-mapping-edit','gradebook-numeric'].flatMap(owner=>
      ['android','ios','web'].map(profile=>owner+'-'+profile)),
  ].sort());
});

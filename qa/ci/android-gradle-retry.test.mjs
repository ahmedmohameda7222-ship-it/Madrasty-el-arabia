import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {test} from 'node:test';

function simulated(kind,cached=false){
  const root=mkdtempSync(join(tmpdir(),'qa-compose-resolution-'));
  try{
    const fixture=join(root,'fake.sh'),trace=join(root,'trace');
    writeFileSync(fixture,`
      printf '%s\\n' "$*" >> "$TRACE"
      if [[ "$KIND" == ok || ( "$KIND" == dependency && "$*" == *--refresh-dependencies* ) ||
          ( "$KIND" == cache-miss && "$*" != *--offline* ) ]]; then exit 0; fi
      if [[ "$KIND" == cache-miss ]]; then
        echo 'No cached version of example:fixture:1 available for offline mode.'
      elif [[ "$KIND" == dependency || "$KIND" == persistent ]]; then
        echo "Plugin [id: 'org.jetbrains.kotlin.plugin.compose', version: '2.3.21', apply: false] was not found in any of the following sources:"
      else
        echo '> Task :app:testDebugUnitTest FAILED'
      fi
      exit 42
    `);
    const result=spawnSync('bash',['qa/ci/android-gradle-retry.sh',...(cached?['--cached-first']:[]),'bash',fixture,':app:testDebugUnitTest',':app:assembleDebug'],
      {env:{...process.env,KIND:kind,TRACE:trace},encoding:'utf8'});
    return {code:result.status,trace:readFileSync(trace,'utf8').trim().split('\n')};
  }finally{rmSync(root,{recursive:true,force:true});}
}

test('retries once only when exact official Compose plugin fails before Gradle tasks',()=>{
  const base=':app:testDebugUnitTest :app:assembleDebug';
  assert.deepEqual(simulated('ok'),{code:0,trace:[base]});
  assert.deepEqual(simulated('dependency'),{code:0,trace:[base,base+' --refresh-dependencies']});
  assert.deepEqual(simulated('persistent'),{code:42,trace:[base,base+' --refresh-dependencies']});
  assert.deepEqual(simulated('task-error'),{code:42,trace:[base]});
});

test('a successful cached compile runs once; only a confirmed pre-task offline cache miss falls back',()=>{
  const base=':app:testDebugUnitTest :app:assembleDebug';
  assert.deepEqual(simulated('ok',true),{code:0,trace:[base+' --offline']});
  assert.deepEqual(simulated('cache-miss',true),{code:0,trace:[base+' --offline',base]});
  assert.deepEqual(simulated('task-error',true),{code:42,trace:[base+' --offline']});
});

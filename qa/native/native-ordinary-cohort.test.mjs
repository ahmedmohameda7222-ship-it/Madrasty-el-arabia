import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {copyFileSync,mkdirSync,mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {test} from 'node:test';

function fixture(t){
  const root=mkdtempSync(join(tmpdir(),'ordinary-native-case-'));
  t.after(()=>rmSync(root,{recursive:true,force:true}));
  mkdirSync(join(root,'qa/native'),{recursive:true});mkdirSync(join(root,'bin'));
  copyFileSync(resolve('qa/native/run-ordinary-case-cohort.sh'),join(root,'qa/native/run-ordinary-case-cohort.sh'));
  writeFileSync(join(root,'qa/native/run-visual-shard.sh'),`set -eu
case "$1" in *outlinedFields*) status=1 ;; *attendanceConfirmation*) status=0 ;; *) exit 2 ;; esac
printf '%s %s\\n' "$1" "$QA_ORDINARY_EVIDENCE_ROOT" >>called.txt
mkdir -p "$QA_ORDINARY_EVIDENCE_ROOT"
printf 'attempted\\n' >"$QA_ORDINARY_EVIDENCE_ROOT/instrumentation.txt"
exit "$status"
`);
  writeFileSync(join(root,'bin/adb'),'#!/bin/sh\nexit 0\n',{mode:0o755});
  const env={...process.env,GITHUB_ACTIONS:'true',GITHUB_SHA:'a'.repeat(40),RUNNER_ENVIRONMENT:'github-hosted',PATH:join(root,'bin')+':'+process.env.PATH};
  return {root,env,invoke:mode=>spawnSync('bash',['qa/native/run-ordinary-case-cohort.sh',mode],{cwd:root,env,encoding:'utf8'})};
}

test('Native compact cohort keeps both exact independent results and is red if only one fails',t=>{
  const {root,invoke}=fixture(t);
  assert.equal(invoke('both').status,1);
  const rows=readFileSync(join(root,'qa-artifacts/native-visual/ordinary-320-cohort.tsv'),'utf8').trim().split('\n');
  assert.deepEqual(rows.slice(1).map(l=>l.split('\t').slice(0,2)),[['outline','failed'],['attendance','exact-pass']]);
  assert.equal(readFileSync(join(root,'called.txt'),'utf8').match(/\/children\//g)?.length,2);
});
test('Native compact exact retry never invokes its unaffected sibling or unapproved method',t=>{
  const {root,invoke}=fixture(t);
  assert.equal(invoke('attendance').status,0);
  assert.equal(invoke('some-other-test').status,2);
  const entries=readFileSync(join(root,'called.txt'),'utf8').trim().split('\n');
  assert.equal(entries.length,1);
  assert.match(entries[0],/attendanceConfirmation.*children\/attendance/);
});

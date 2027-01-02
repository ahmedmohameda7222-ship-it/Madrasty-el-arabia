import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';

const source=(p)=>readFileSync(new URL(`../../${p}`,import.meta.url),'utf8');

test('W21 confirmed, unfiltered inbox points to the actual authorized contact directory on both platforms',()=>{
  const web=source('apps/web/src/features/comms/ThreadInbox.tsx');
  const native=source('apps/android/app/src/main/java/de/madrasty/app/comms/ThreadInbox.kt');
  const workspace=source('apps/android/app/src/main/java/de/madrasty/app/identity/SchoolWorkspace.kt');
  assert.match(web,/!thread&&!archived&&!filtered&&currentRows&&list\.visible\?\.items\?\.length===0&&!list\.visible\.cursor/);
  assert.match(web,/data-inbox-start-conversation[\s\S]*href=\{`\/\$\{locale\}\/directory`\}/);
  assert.match(native,/confirmedEmpty=canAct&&currentScope\.term\.isEmpty\(\)&&currentScope\.filter=="all"&&selectedThread==null/);
  assert.match(native,/it\.data\.isEmpty\(\)&&it\.nextCursor==null/);
  assert.match(web,/confirmedEmpty&&!compact\?undefined:compose/);
  assert.match(native,/onStartConversation\?\.let/);
  assert.match(workspace,/onStartConversation=\{state\.open\(WorkspacePage\.Directory\)\}/);
});

test('W26 retired report route preserves exact caller-selected period in underlying API',()=>{
 const route=source('apps/web/src/app/[locale]/school/more/reports/page.tsx');
 const api=source('apps/web/src/server/academics/reports.ts');
 assert.doesNotMatch(route,/<AcademicReport locale=/);
 assert.match(api,/else input=requested/);
 assert.match(api,/from:input.from,to:input.to/);
});

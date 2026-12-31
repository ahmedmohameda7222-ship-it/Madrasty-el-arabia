import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';

const source=(p)=>readFileSync(new URL(`../../${p}`,import.meta.url),'utf8');

test('W21 confirmed, unfiltered inbox points to the actual authorized contact directory on both platforms',()=>{
  const web=source('apps/web/src/features/comms/ThreadInbox.tsx');
  const native=source('apps/android/app/src/main/java/de/madrasty/app/comms/ThreadInbox.kt');
  const workspace=source('apps/android/app/src/main/java/de/madrasty/app/identity/SchoolWorkspace.kt');
  assert.match(web,/!thread&&!archived&&!filtered&&currentRows&&list\.visible\?\.items\?\.length===0/);
  assert.match(web,/data-inbox-start-conversation[\s\S]*href=\{`\/\$\{locale\}\/directory`\}/);
  assert.match(native,/confirmedEmpty=canAct&&currentScope\.term\.isEmpty\(\)&&currentScope\.filter=="all"&&selectedThread==null/);
  assert.match(native,/it\.data\.isEmpty\(\)&&it\.nextCursor==null/);
  assert.match(web,/confirmedEmpty&&actor\.persona!=="admin"\?undefined:compose/);
  assert.match(native,/onStartConversation\?\.let/);
  assert.match(workspace,/onStartConversation=\{state\.open\(WorkspacePage\.Directory\)\}/);
});

test('W26 school-authoritative default cannot overwrite a manually selected report period',()=>{
  const web=source('apps/web/src/features/academics/AcademicReport.tsx');
  const native=source('apps/android/app/src/main/java/de/madrasty/app/academics/AcademicReportScreen.kt');
  assert.match(web,/defaultNeeded=persona==="teacher"&&!period&&!route\.has\("from"\)&&!route\.has\("to"\)/);
  assert.match(web,/currentTeacherReportPeriod\(currentDay\.value!\.data!\.date,currentOfferings\.value!\.data!\)/);
  assert.match(web,/defaultReady&&suggestedPeriod&&!editedPeriod\.current/);
  assert.match(native,/val defaultNeeded=dates==null&&!editedPeriod/);
  assert.match(native,/start<=day&&day<end/);
  assert.match(native,/defaultNeeded&&!editedPeriod&&suggestedPeriod!=null/);
});

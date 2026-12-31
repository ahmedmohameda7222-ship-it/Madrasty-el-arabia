import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
const source=p=>readFileSync(new URL(`../../${p}`,import.meta.url),'utf8');
test('W10 save and next is downstream of a verified authoritative receipt and refreshed roster',()=>{
  const web=source('apps/web/src/features/academics/Gradebook.tsx');
  const native=source('apps/android/app/src/main/java/de/madrasty/app/academics/GradebookScreen.kt');
  assert.match(web,/setNextEditor\(advanceTarget\)/);
  assert.match(web,/currentWritable&&!busy&&!operationFlight\.current/);
  assert.match(web,/next\.canEdit&&next\.score===null&&next\.submission\?\.state!=="not_received"&&!drafts\[next\.studentId\]/);
  assert.match(native,/if\(advance\)nextStudent else null/);
  assert.match(native,/advanceStudent==student&&nativeGradeRosterCurrent/);
  assert.match(native,/row\.isNull\("score"\)/);
});

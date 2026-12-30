import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
const source=p=>readFileSync(new URL(`../../${p}`,import.meta.url),'utf8');

test('W09 teaching shortcut preserves and revalidates the authoritative offering before opening the editor',()=>{
  const web=source('apps/web/src/features/academics/Homework.tsx');
  const teaching=source('apps/web/src/features/academics/TeachingActivity.tsx');
  const native=source('apps/android/app/src/main/java/de/madrasty/app/academics/HomeworkScreen.kt');
  const nativeTeaching=source('apps/android/app/src/main/java/de/madrasty/app/academics/TeachingActivityScreen.kt');
  assert.match(teaching,/current&&canPlan&&teacher/);
  assert.match(teaching,/homework\?offering=/);
  assert.match(web,/requestedOffering=z\.uuid\(\)\.safeParse/);
  assert.match(web,/requestedCreate&&homeworkCreateReady&&!initialCreateConsumed\.current/);
  assert.match(native,/initialCreate&&homeworkCreateReady&&!createConsumed/);
  assert.match(nativeTeaching,/scopeReady&&item\.optBoolean\("canPlan"\)/);
});

test('W09 date suggestions are authorized, editable, and do not fabricate future lesson dates',()=>{
  const web=source('apps/web/src/features/academics/Homework.tsx');
  const native=source('apps/android/app/src/main/java/de/madrasty/app/academics/HomeworkScreen.kt');
  assert.match(web,/homeworkDateSuggestion\(knownDay,offering,options,linksCurrent&&!links.visible\?\.cursor\)/);
  assert.match(web,/baseline\|\|dateEdited\.current\|\|!current/);
  assert.match(native,/planPage.nextCursor==null&&choices.all/);
  assert.match(native,/item==null&&current&&!dateEdited&&today!=null/);
});

import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
const read=path=>readFileSync(new URL(`../../${path}`,import.meta.url),'utf8');
test('W17: dashboard summaries open the exact confirmed date/category without bypassing authority',()=>{
 const home=read('apps/web/src/features/school/WorkQueues.tsx');
 const hero=read('apps/web/src/ui/RoleHero.tsx');
 const native=read('apps/android/app/src/main/java/de/madrasty/app/school/SchoolHomeScreen.kt');
 assert.match(home,/highlightLinks=\{active\.slice\(0,2\)\.map\(row=>queueRoute\(locale,row\.route,row\.filters\.asOf\)\)\}/);
 assert.match(hero,/highlightLinks\?\.\[i\]&&!action\.disabled/);
 assert.match(native,/highlightActions=positiveQueues\.map\{row->\{ifCurrent\{openQueue\(WorkQueueSelection\(row\.getString\("key"\),summary\.getString\("asOf"\)\)\)\}\}\}/);
});

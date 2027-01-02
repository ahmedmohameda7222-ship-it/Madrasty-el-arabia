import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL('../../'+p,import.meta.url),'utf8');

test('guardian chronology is explicit, authorized and server paged; default lesson plan order remains',()=>{
 const source=read('apps/web/src/server/academics/curriculum.ts');
 assert.match(source,/query.history==="chronological"/);
 assert.match(source,/actor.persona!=="guardian"/);
 assert.match(source,/await academicReadScope\(tx,actor,query.childId\)/);
 assert.match(source,/app.curriculum_projection\(\$\{child\}::uuid,\$\{offering\}::uuid,null\)/);
 assert.match(source,/app.curriculum_delivery_date\(\$\{child\}::uuid,p.id\)/);
 assert.match(source,/planned_date>=app.school_today\(\)/);
 assert.match(source,/order by guardian_phase,guardian_day,id limit/);
 assert.match(source,/\(guardian_phase,guardian_day,id\)>/);
 assert.match(source,/cursor.child!==child\|\|cursor.offering!==offering/);
 assert.match(source,/order by sort_order,id limit/);
});

test('guardian subject list opens one exact history owner, grouping actual dated history without timetable duplication',()=>{
 const source=read('apps/web/src/features/academics/Curriculum.tsx');
 assert.match(source,/guardian\?parentWords\[locale\]\.title/);
 assert.match(source,/child\?"&history=chronological":""/);
 assert.match(source,/data-parent-curriculum-subject/);
 assert.match(source,/active.subjects.filter\(item=>!active.current\|\|item.currentEnrollment\)/);
 assert.match(source,/guardianHistoryDate/);
 assert.match(source,/data-guardian-history-state/);
 assert.doesNotMatch(source,/previewRow\(/);
});

test('guardian keyset cursor is bound to the exact visible offering and coherent projection snapshot across pages',()=>{
 const source=read('apps/web/src/server/academics/curriculum.ts');
 assert.match(source,/app.curriculum_offerings\(\$\{child\}::uuid\) where id=\$\{offering\}::uuid/);
 assert.match(source,/if\(!scope\?\.allowed\)throw new ApiError\("not_found"\)/);
 assert.match(source,/string_agg\(concat_ws\('\|',id,publication_id,revision,guardian_state,guardian_date\)/);
 assert.match(source,/cursor.digest!==digest\)throw new ApiError\("conflict"\)/);
 assert.match(source,/left join lateral/);
});

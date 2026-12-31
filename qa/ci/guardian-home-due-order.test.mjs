import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {guardianDueOrder} from '../../apps/web/src/features/school/guardian-home-due-order.ts';
const ready={state:'ready',homework:{state:'upcoming',dueDate:'2026-12-31'},exam:{state:'upcoming',date:'2027-01-02'},fee:{state:'open',dueDate:'2026-12-30'}};
test('current child dated actions sort earlier first; unknown and empty categories do not become requirements',()=>{
 assert.deepEqual(guardianDueOrder(ready),['fee','homework','exam']);
 assert.deepEqual(guardianDueOrder({...ready,homework:{state:'none'},exam:{state:'none'}}),['fee','homework','exam']);
 assert.deepEqual(guardianDueOrder(undefined),['homework','exam','fee']);
 assert.deepEqual(guardianDueOrder({state:'unavailable'}),['homework','exam','fee']);
 assert.deepEqual(guardianDueOrder({...ready,fee:{state:'open',dueDate:'2026-12-31'}}),['homework','fee','exam']);
});
test('both actual UI owners use only current selected child due order, absence remains immediate',()=>{
 const web=readFileSync(new URL('../../apps/web/src/features/school/SchoolHome.tsx',import.meta.url),'utf8');
 const native=readFileSync(new URL('../../apps/android/app/src/main/java/de/madrasty/app/school/SchoolHomeScreen.kt',import.meta.url),'utf8');
 assert.match(web,/guardianDueOrder\(summary\)/);
 assert.match(native,/guardianHomeDueOrder\(summary\)/);
 assert.match(native,/if\(!current\|\|row\?\.optString\("state"\)!="ready"\)return null/);
});

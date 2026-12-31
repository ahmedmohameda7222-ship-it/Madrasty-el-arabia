import assert from 'node:assert/strict';
import test from 'node:test';
import {guardianHomeworkGroups} from '../../apps/web/src/features/academics/homework-priority';
const work=(id:string,subjectId:string,dueOn:string,score:number|null)=>({id,subjectId,dueOn,score});

test('W27 unassessed homework due earliest precedes assessed records, including numeric zero',()=>{
  const records=[work('assessed','math','2026-12-30',0),work('history','history','2026-12-31',17),
    work('later','math','2027-01-03',null),work('overdue','arabic','2026-12-25',null),work('soon','math','2026-12-31',null)];
  const ordered=guardianHomeworkGroups(records);
  assert.deepEqual(ordered.map(([id,rows])=>[id,rows.map(row=>row.id)]),[
    ['arabic',['overdue']],['math',['soon','later','assessed']],['history',['history']]]);
  assert.equal(ordered[1]![1][2]!.score,0);
  assert.deepEqual(records.map(row=>row.id),['assessed','history','later','overdue','soon']);
});

test('W27 assessed history is globally after all unassessed subject groups with truthful loaded-only archive',async()=>{
  const {guardianHomeworkSections}=await import('../../apps/web/src/features/academics/homework-priority');
  const records=[work('assessed','math','2026-12-30',0),work('history','history','2026-12-31',17),
    work('later','math','2027-01-03',null),work('overdue','arabic','2026-12-25',null),work('soon','history','2026-12-31',null)];
  const sections=guardianHomeworkSections(guardianHomeworkGroups(records));
  assert.deepEqual(sections.map(s=>[s.kind,s.groups.flatMap(([,rows])=>rows.map(r=>r.id))]),[
    ['unassessed',['overdue','soon','later']],['assessed',['history','assessed']]]);
  assert.deepEqual(guardianHomeworkSections(guardianHomeworkGroups([])),[]);
  assert.deepEqual(guardianHomeworkSections(guardianHomeworkGroups([work('zero','math','2026-12-30',0)])).map(s=>s.kind),['assessed']);
});

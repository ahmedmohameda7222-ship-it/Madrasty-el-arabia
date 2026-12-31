import assert from 'node:assert/strict';
import test from 'node:test';
import {homeworkDateSuggestion} from '../../apps/web/src/features/academics/homework-date-suggestion';
const lesson=(offeringId:string,plannedDate:string|null,latestDeliveryDate:string|null)=>({offeringId,plannedDate,latestDeliveryDate});
test('W09 suggests a due date only from the complete same-offering future plan, never the device date',()=>{
  const plans=[lesson('o','2026-12-29',null),lesson('o','2027-01-03',null),lesson('o','2027-01-01','2026-12-30'),lesson('o','2027-01-02',null)];
  assert.deepEqual(homeworkDateSuggestion('2026-12-30','o',plans,true),{issuedOn:'2026-12-30',dueOn:'2027-01-02'});
  assert.deepEqual(homeworkDateSuggestion('2026-12-30','o',plans,false),{issuedOn:'2026-12-30'});
  assert.deepEqual(homeworkDateSuggestion('2026-12-30','o',[...plans,lesson('foreign','2026-12-31',null)],true),{issuedOn:'2026-12-30'});
  assert.deepEqual(homeworkDateSuggestion('2026-12-30','o',[],true),{issuedOn:'2026-12-30'});
  assert.deepEqual(homeworkDateSuggestion(null,'o',plans,true),{});
});

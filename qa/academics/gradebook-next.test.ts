import assert from 'node:assert/strict';
import test from 'node:test';
import {nextUnassessedStudent} from '../../apps/web/src/features/academics/gradebook-next';
const row=(studentId:string,score:number|null,canEdit=true)=>({studentId,score,canEdit});
test('W10 next correction only targets a subsequent authorized unassessed pupil and preserves bulk drafts',()=>{
  const roster=[row('a',null),row('zero',0),row('readonly',null,false),row('draft',null),row('next',null)];
  assert.equal(nextUnassessedStudent(roster,'a',new Set(['draft'])),'next');
  assert.equal(nextUnassessedStudent(roster,'next',new Set()),undefined);
  assert.equal(nextUnassessedStudent(roster,'foreign',new Set()),undefined);
  assert.equal(nextUnassessedStudent(roster,'a',new Set(['draft','next'])),undefined);
});

test("explicitly missing submission is skipped without inferring unknown as missing",()=>{
 const rows=[row("a",null),{...row("missing",null),submission:{state:"not_received"}}, {...row("submitted",null),submission:{state:"received"}},row("unknown",null)];
 assert.equal(nextUnassessedStudent(rows,"a",new Set()),"submitted");
 assert.equal(nextUnassessedStudent(rows,"a",new Set(["submitted"])),"unknown");
});

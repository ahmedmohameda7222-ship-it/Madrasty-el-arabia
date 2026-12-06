import {test} from "node:test";
import assert from "node:assert/strict";
import {assignmentWindow} from "../../apps/web/src/features/school/assignment-window";

const year={startsOn:"2026-12-01",endsExclusive:"2027-02-01"};
test("newly activated teacher cannot receive a default assignment starting on the previous UTC date",()=>{
  assert.deepEqual(assignmentWindow(year,{activeFrom:"2026-12-06",activeUntil:null},"2026-12-05"),{from:"2026-12-06",untilExclusive:"2027-02-01"});
});
test("staff end date constrains assignment without inventing access beyond employment",()=>{
  assert.deepEqual(assignmentWindow(year,{activeFrom:"2026-01-01",activeUntil:"2027-01-01"},"2026-12-06"),{from:"2026-12-06",untilExclusive:"2027-01-01"});
  assert.equal(assignmentWindow(year,{activeFrom:"2026-01-01",activeUntil:"2026-12-06"},"2026-12-06"),null);
  assert.equal(assignmentWindow(year,{activeFrom:"2027-02-01",activeUntil:null},"2026-12-06"),null);
});

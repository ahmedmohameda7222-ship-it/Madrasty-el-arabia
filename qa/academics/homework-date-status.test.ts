import {test} from 'node:test';
import assert from 'node:assert/strict';
import {homeworkDueStatus} from '../../apps/web/src/features/academics/homework-date-status';
test('labels only authoritative due dates and treats zero as assessed, not missing',()=>{
 assert.equal(homeworkDueStatus({dueOn:'2026-12-29',score:null},'2026-12-30'),'passed');
 assert.equal(homeworkDueStatus({dueOn:'2026-12-30',score:null},'2026-12-30'),'today');
 assert.equal(homeworkDueStatus({dueOn:'2026-12-31',score:null},'2026-12-30'),'upcoming');
 assert.equal(homeworkDueStatus({dueOn:'2026-12-29',score:0},'2026-12-30'),'assessed');
 assert.equal(homeworkDueStatus({dueOn:'2026-12-29',score:null},null),'unknown');
});

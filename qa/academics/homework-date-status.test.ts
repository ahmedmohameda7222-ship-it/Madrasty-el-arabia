import {test} from 'node:test';
import assert from 'node:assert/strict';
import {homeworkDueStatus} from '../../apps/web/src/features/academics/homework-date-status';
test('labels only authoritative due dates and treats recorded receipt independently from any grade',()=>{
 assert.equal(homeworkDueStatus({dueOn:'2026-12-29',submission:{state:'unknown'}},'2026-12-30'),'passed');
 assert.equal(homeworkDueStatus({dueOn:'2026-12-30',submission:{state:'not_received'}},'2026-12-30'),'today');
 assert.equal(homeworkDueStatus({dueOn:'2026-12-31',submission:null},'2026-12-30'),'upcoming');
 assert.equal(homeworkDueStatus({dueOn:'2026-12-29',submission:{state:'received'}},'2026-12-30'),'completed');
 assert.equal(homeworkDueStatus({dueOn:'2026-12-29'},null),'unknown');
});

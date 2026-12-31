import {test} from 'node:test';
import assert from 'node:assert/strict';
import {publicationNotificationPreview} from '../../packages/contracts/src/comms/schoolPublishing';
test('W22 audience count is a bounded authorized snapshot, not delivery or schedule',()=>{
 const asOf="2026-12-31T12:00:00Z",id="11111111-1111-4111-8111-111111111111";
 assert.deepEqual(publicationNotificationPreview.parse({asOf,counts:[{classId:null,eligibleCount:0},{classId:id,eligibleCount:4}]}),
  {asOf,counts:[{classId:null,eligibleCount:0},{classId:id,eligibleCount:4}]});
 for(const rows of [
  [{classId:id,eligibleCount:1},{classId:id,eligibleCount:2}],
  [{classId:null,eligibleCount:-1}],
  [{classId:null,eligibleCount:1,publishedAt:asOf}],
 ])assert.equal(publicationNotificationPreview.safeParse({asOf,counts:rows}).success,false);
});

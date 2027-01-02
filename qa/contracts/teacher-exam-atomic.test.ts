import {test} from 'node:test';
import assert from 'node:assert/strict';
import {examCreate,examCreatePublished,examChangePublished,examCreatePublishedReceipt,examSavePublishedReceipt,examScheduleOptions} from '../../packages/contracts/src/academics/exams';
const id='11111111-1111-4111-8111-111111111111',room='22222222-2222-4222-8222-222222222222',slot='33333333-3333-4333-8333-333333333333',date='2027-01-03';
const input={offeringId:id,date,time:'10:00',kind:'written',title:'QA exam',maxScore:20};
test('new teacher exam explicitly requires time, selected occurrence requires room, legacy accepts nullable time',()=>{
 assert.ok(examCreatePublished.safeParse(input).success);
 assert.equal(examCreatePublished.safeParse({...input,time:null}).success,false);
 assert.ok(examCreate.safeParse({...input,time:null}).success);
 assert.equal(examCreatePublished.safeParse({...input,slotId:slot}).success,false);
 assert.ok(examCreatePublished.safeParse({...input,slotId:slot,roomId:room}).success);
 assert.equal(examChangePublished.safeParse({...input,revision:1,slotId:slot,roomId:null}).success,false);
});
test('atomic receipt must contain actual exam and announcement identities, initial or reschedule revision',()=>{
 const receipt={id,announcementId:room,date,time:'10:00',change:'initial',revision:2,announcedAt:'2027-01-03T10:00:00Z'};
 assert.ok(examCreatePublishedReceipt.safeParse(receipt).success);
 assert.equal(examCreatePublishedReceipt.safeParse({...receipt,time:null}).success,false);
 assert.equal(examCreatePublishedReceipt.safeParse({...receipt,revision:1}).success,false);
 assert.equal(examCreatePublishedReceipt.safeParse({...receipt,change:'reschedule'}).success,false);
 assert.ok(examSavePublishedReceipt.safeParse({...receipt,revision:4,change:'reschedule'}).success);
});
test('schedule options carry authoritative school date, eligible dates and exact slot/room/time',()=>{
 assert.ok(examScheduleOptions.safeParse({schoolDate:date,dates:[date],occurrences:[{slotId:slot,date,time:'10:00',room:{id:room,code:'R',nameAr:'قاعة',nameDe:'Raum'}}]}).success);
 assert.equal(examScheduleOptions.safeParse({schoolDate:date,dates:[date],occurrences:[{slotId:slot,date,time:'10:00'}]}).success,false);
});

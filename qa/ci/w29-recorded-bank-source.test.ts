import {test} from 'node:test';
import assert from 'node:assert/strict';
import {recordedBankMonth} from '../../packages/contracts/src/finance/cashbook';
test('W29 records reconciled bank movement, not an invented balance',()=>{
 assert.deepEqual(recordedBankMonth.parse({inflowMinor:6500,outflowMinor:1500,netMinor:5000}),{inflowMinor:6500,outflowMinor:1500,netMinor:5000});
 assert.deepEqual(recordedBankMonth.parse({inflowMinor:0,outflowMinor:1500,netMinor:-1500}),{inflowMinor:0,outflowMinor:1500,netMinor:-1500});
 for(const value of [
 {inflowMinor:100,outflowMinor:2,netMinor:99},
 {inflowMinor:-1,outflowMinor:0,netMinor:-1},
 {inflowMinor:0,outflowMinor:0,netMinor:0,openingMinor:0},
 ])assert.equal(recordedBankMonth.safeParse(value).success,false);
});

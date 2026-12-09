import assert from "node:assert/strict";
import {test} from "node:test";
import {financeFamilyKey,financeFamilySummary} from "../../packages/contracts/src/finance/families";
test("family finance retains period and separate currencies; unassigned is not a fake UUID",()=>{
 const row={id:"unassigned",displayName:null,childCount:2,period:"2027-01",totals:[
 {currency:"EUR",issuedMinor:4500,allocatedMinor:1000,balanceMinor:3500,openCount:1},
 {currency:"EGP",issuedMinor:10000,allocatedMinor:0,balanceMinor:10000,openCount:1}]};
 assert.deepEqual(financeFamilySummary.parse(row),row);
 assert.equal(financeFamilyKey.safeParse("school-wide").success,false);
 assert.equal(financeFamilySummary.safeParse({...row,period:undefined}).success,false);
});

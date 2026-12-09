import assert from "node:assert/strict";
import { test } from "node:test";
import * as access from "../../packages/contracts/src/capabilities";
test("Admin membership has explicit fixed operational rights and no root or retired key",()=>{
 assert.deepEqual(access.adminOperationalCapabilities,access.capabilityKeys.filter(key=>key!=="access.manage"));
 assert.equal(access.adminMembershipInput.safeParse({enabled:true,revision:1}).success,true);
 for(const invalid of [{enabled:true,revision:0},{enabled:true,revision:1,capabilities:["access.manage"]},{enabled:true,revision:1,personas:["admin"]}])
  assert.equal(access.adminMembershipInput.safeParse(invalid).success,false);
});

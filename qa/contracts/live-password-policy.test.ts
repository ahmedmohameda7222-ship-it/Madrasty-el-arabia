import {test} from "node:test";
import assert from "node:assert/strict";
import {newPasswordSchema,newPasswordChecks,passwordChangeInput,recoveryCompleteInput,newPasswordMinimum} from "../../packages/contracts/src/security";
import {activateInvitationInput} from "../../packages/contracts/src/invitations";
import {directStaffAccountInput,signInInput} from "../../packages/contracts/src/identity";
const staff={role:"teacher",displayName:"Fixture Teacher",email:"teacher@example.invalid",workPhone:null,correspondenceLocale:"de",capabilities:[]};
const token="S".repeat(43),proof="X".repeat(32),challenge="Q".repeat(32);
test("same 8-character policy governs activation, reset/bootstrap, direct account creation and change",()=>{
 assert.equal(newPasswordMinimum,8);
 for(const [password,expected] of [["Aa1!xxx",false],["Aa1!xxxx",true],["aa1!xxxx",false],["AA1!XXXX",false],["Aaa!xxxx",false],["Aa12xxxx",false],["Aa1!"+"x".repeat(124),true],["Aa1!"+"x".repeat(125),false]] as const){
  assert.equal(Object.values(newPasswordChecks(password)).every(Boolean),expected,password);
  assert.equal(newPasswordSchema.safeParse(password).success,expected,password);
  assert.equal(activateInvitationInput.safeParse({token,proof,password}).success,expected);
  assert.equal(recoveryCompleteInput.safeParse({challenge,newPassword:password}).success,expected);
  assert.equal(passwordChangeInput.safeParse({currentPassword:"old",newPassword:password}).success,expected);
  assert.equal(directStaffAccountInput.safeParse({...staff,password}).success,expected);
 }
 assert.equal(signInInput.safeParse({email:"teacher@example.invalid",password:"old"}).success,true);
 assert.equal(passwordChangeInput.safeParse({currentPassword:"old",newPassword:"Aa1!xxxx"}).success,true);
 assert.equal(passwordChangeInput.safeParse({currentPassword:"Aa1!xxxx",newPassword:"Aa1!xxxx"}).success,false);
});

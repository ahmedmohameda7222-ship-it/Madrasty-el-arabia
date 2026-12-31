import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { passwordChangeInput } from "../../packages/contracts/src/security";

const read=(path:string)=>readFileSync(new URL("../../"+path,import.meta.url),"utf8");
test("authenticated password change and isolated provider explicitly disable only password-changed notification",()=>{
  for(const path of ["supabase/config.toml","qa/start-stack.ps1"]){
    const config=read(path);
    assert.match(config,/secure_password_change\s*=\s*true/);
    assert.match(config,/\[auth\.email\.notification\.password_changed\]\s*enabled\s*=\s*false/);
    assert.match(config,/\[auth\.email\.template\.recovery\]/);
    assert.match(config,/\[auth\.email\.template\.email_change\]/);
  }
});
test("password change accepts only current/new proof and rejects email/recovery fields, same or weak password",()=>{
  const currentPassword="Current1!",newPassword="NewPassword2!";
  assert.equal(passwordChangeInput.safeParse({currentPassword,newPassword}).success,true);
  for(const body of [
    {newPassword}, {currentPassword,newPassword:currentPassword}, {currentPassword,newPassword:"weak"},
    {currentPassword,newPassword,email:"dummy@example.invalid"}, {currentPassword,newPassword,challenge:"not-used"},
  ])assert.equal(passwordChangeInput.safeParse(body).success,false);
});
test("authenticated change keeps actual proof and credential rotation separate from recovery",()=>{
  const source=read("apps/web/src/server/identity/password-change.ts");
  assert.match(source,/withPasswordProof\(request, access, currentPassword/);
  assert.match(source,/providerRequest\("\/user", temporaryAccess/);
  assert.match(source,/current_password: currentPassword/);
  assert.match(source,/providerSignOut\(temporaryAccess, true\)/);
  assert.doesNotMatch(source,/resetPasswordForEmail|recoverPassword|generateLink|sendMail/);
});

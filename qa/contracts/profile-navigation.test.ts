import assert from "node:assert/strict";
import {test} from "node:test";
import {parseProfileCredentialReturn,profileCredentialReturnParams,rememberChildProfileReturn,takeChildProfileReturn,rememberOwnCredentialReturn,takeOwnCredentialReturn} from "../../apps/web/src/features/identity/profile-navigation";

test("credential return accepts only the existing email/password action and nonnegative bounded offset",()=>{
  assert.deepEqual(parseProfileCredentialReturn("email","125"),{action:"email",offset:125});
  assert.deepEqual(parseProfileCredentialReturn("password",null),{action:"password",offset:null});
  assert.equal(parseProfileCredentialReturn("other","1"),null);
  for(const value of ["-1","1.2","Infinity","1e2","99999999999",""]){
    assert.equal(parseProfileCredentialReturn("email",value)?.offset,null);
  }
  assert.equal(parseProfileCredentialReturn("email",["3"] as unknown as string)?.offset,null);
});
test("credential return serialization carries only presentation metadata",()=>{
  assert.equal(profileCredentialReturnParams({action:"password",offset:45}).toString(),"profileOrigin=password&profileOffset=45");
  assert.equal(profileCredentialReturnParams({action:"email",offset:-1}).toString(),"profileOrigin=email");
  assert.equal(profileCredentialReturnParams({action:"email",offset:null}).toString(),"profileOrigin=email");
  assert.equal(profileCredentialReturnParams({action:"password",offset:99999999999}).toString(),"profileOrigin=password");
});

const token="00000000-0000-4000-8000-000000000001";
const other="00000000-0000-4000-8000-000000000002";
const anchor={top:91,opener:"profile-child-selected"};

test("child credential Back carries only a validated opaque return key",()=>{
  assert.deepEqual(parseProfileCredentialReturn("email","125",token),{action:"email",offset:125,childKey:token});
  assert.equal(parseProfileCredentialReturn("email","125","child-id")?.childKey,undefined);
  assert.equal(profileCredentialReturnParams({action:"email",offset:125,childKey:token}).toString(),
    "profileOrigin=email&profileOffset=125&profileChildReturn="+token);
  assert.equal(profileCredentialReturnParams({action:"email",offset:null,childKey:"child-id"}).has("profileChildReturn"),false);
});

test("selected child stays in memory and return is exact, scoped and one-use",()=>{
  rememberChildProfileReturn({key:token,scope:"guardian-session",action:"email",childId:"selected",listAnchor:anchor});
  assert.equal(takeChildProfileReturn(other,"guardian-session","email"),null);
  assert.equal(takeChildProfileReturn(token,"guardian-session","password"),null);
  assert.equal(takeChildProfileReturn(token,"guardian-session","email")?.childId,"selected");
  assert.equal(takeChildProfileReturn(token,"guardian-session","email"),null);
  rememberChildProfileReturn({key:other,scope:"guardian-session",action:"password",childId:"selected",listAnchor:anchor});
  assert.equal(takeChildProfileReturn(other,"different-session","password"),null);
  assert.equal(takeChildProfileReturn(other,"guardian-session","password"),null);
});

test("own credential navigation keeps a scoped, exact caller, one-use memory anchor without writing URL state",()=>{
 const value={action:"password",offset:125} as const;
 rememberOwnCredentialReturn("session+a+guardian+de","home",value);
 assert.deepEqual(takeOwnCredentialReturn("session+a+guardian+de","home","password"),value);
 assert.equal(takeOwnCredentialReturn("session+a+guardian+de","home"),null);
 rememberOwnCredentialReturn("session+a+guardian+de","home",value);
 assert.equal(takeOwnCredentialReturn("session+b+guardian+de","home"),null);
 assert.equal(takeOwnCredentialReturn("session+a+guardian+de","home"),null);
 rememberOwnCredentialReturn("session+a+guardian+de","home",value);
 assert.equal(takeOwnCredentialReturn("session+a+guardian+de","calendar"),null);
 rememberOwnCredentialReturn("session+a+guardian+de","home",value);
 assert.equal(takeOwnCredentialReturn("session+a+guardian+de","home","email"),null);
 rememberOwnCredentialReturn("session+a+guardian+de","home",value);
 assert.deepEqual(takeOwnCredentialReturn("session+a+guardian+de","home"),value);
});

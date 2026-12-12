import assert from "node:assert/strict";
import test from "node:test";
import {clearSignedOutTabStorage} from "../../apps/web/src/features/identity/signed-out-tab-storage.ts";

const account="29c1f600-79ca-4004-b834-ae4368c273f5";
const session="a0cbc2f8-35ae-4bc3-8652-6af4815bdc90";
const otherSession="b2cedf08-d09c-4bdc-bfdd-ff3ee30a45a2";
const otherAccount="06e7929a-87bf-4c33-8360-46869abf8775";
const child=(a,s)=>"madrasty:guardian-child:"+JSON.stringify([a,s,"guardian"]);
const workspace=(a,s,p)=>`workspace-navigation:${a}:${s}:${p}`;
const keys=[
  child(account,session),
  workspace(account,session,"admin"),
  workspace(account,session,"teacher"),
  child(account,otherSession),
  workspace(account,otherSession,"guardian"),
  workspace(otherAccount,otherSession,"guardian"),
  child(otherAccount,session),
  "unrelated-setting",
];
function storage(){
  const entries=new Set(keys);
  return { entries,get length(){return entries.size;},key:i=>[...entries][i]??null,removeItem:key=>entries.delete(key)};
}
test("current logout removes the signed-out session's child and all persona return paths",()=>{
  const tab=storage();
  clearSignedOutTabStorage(tab,{accountId:account,sessionId:session},false);
  assert.deepEqual([...tab.entries],keys.slice(3));
});
test("all-device logout removes any known same-account partitions without dropping unrelated settings or identities",()=>{
  const tab=storage();
  clearSignedOutTabStorage(tab,{accountId:account,sessionId:session},true);
  assert.deepEqual([...tab.entries],keys.slice(5));
});

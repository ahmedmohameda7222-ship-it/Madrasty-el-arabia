import { test } from "node:test";
import assert from "node:assert/strict";
import {guardHistoryExit} from "../../apps/web/src/ui/history-exit";

test("pending task blocks cancelable same-document Back but not unrelated history",()=>{
  const navigation=new EventTarget();
  let notices=0;
  const detach=guardHistoryExit(navigation,()=>notices++);
  function attempt(navigationType:string,sameDocument:boolean,cancelable:boolean){
    return navigation.dispatchEvent(Object.assign(new Event("navigate",{cancelable}),{navigationType,destination:{sameDocument}}));
  }
  assert.equal(attempt("push",true,true),true);
  assert.equal(attempt("traverse",false,true),true);
  assert.equal(attempt("traverse",true,false),true);
  assert.equal(attempt("traverse",true,true),false);
  assert.equal(notices,1);
  detach();
  assert.equal(attempt("traverse",true,true),true);
  assert.equal(notices,1);
  assert.doesNotThrow(guardHistoryExit(undefined,()=>notices++));
});

import assert from "node:assert/strict";
import test from "node:test";
import {createHomeRefreshProbe} from "./home-refresh-probe.mjs";

test("the Home observer counts only the exact real summary GET while armed and fails closed on duplicates",async()=>{
  const request={method:"GET",url:"/api/v1/account/profile?summary=1"};
  let armed=false,releases=0;
  const probe=createHomeRefreshProbe({armed:async()=>armed,hold:async()=>{releases++}});
  await probe.beforeForward(request);
  armed=true;
  await probe.beforeForward({...request,url:"/api/v1/account/profile"});
  await probe.beforeForward({...request,method:"PATCH"});
  await probe.beforeDelivery({...request,url:"/api/v1/me/children?limit=100",status:200});
  assert.throws(()=>probe.verifyCompleted(),/exactly one/);
  await probe.beforeForward(request);
  await probe.beforeDelivery({...request,status:200});
  assert.equal(releases,1);
  probe.verifyCompleted();
  await probe.beforeForward(request);
  assert.throws(()=>probe.verifyCompleted(),/exactly one/);
  await assert.rejects(probe.beforeDelivery({...request,status:200}),/repeated/);
});

test('an armed dirty task cannot use Home summary refresh or hold its response',async()=>{
  const probe=createHomeRefreshProbe({armed:async()=>true,expectedReads:0,hold:async()=>assert.fail('never hold an unexpected request')});
  probe.verifyCompleted();
  const request={method:"GET",url:"/api/v1/account/profile?summary=1"};
  await probe.beforeForward(request);
  await probe.beforeDelivery({...request,status:200});
  assert.throws(()=>probe.verifyCompleted(),/must not route/);
});

test('a different supported clean list observes only its exact separately armed GET',async()=>{
  const probe=createHomeRefreshProbe({armed:async()=>true,expectedReads:0,surface:'Preferences',
    matches:({method,url})=>method==='GET'&&url==='/api/v1/account/preferences?locale=de',
    hold:async()=>assert.fail('never hold an unexpected request')});
  await probe.beforeForward({method:'GET',url:'/api/v1/account/profile?summary=1'});
  await probe.beforeForward({method:'GET',url:'/api/v1/account/preferences?locale=ar'});
  await probe.beforeForward({method:'PATCH',url:'/api/v1/account/preferences?locale=de'});
  probe.verifyCompleted();
  await probe.beforeForward({method:'GET',url:'/api/v1/account/preferences?locale=de'});
  assert.throws(()=>probe.verifyCompleted(),/Preferences refresh/);
});

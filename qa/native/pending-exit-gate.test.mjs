import test from 'node:test';
import assert from 'node:assert/strict';
import {createPendingExitGate,pendingExitKind} from './pending-exit-gate.mjs';

const voice={method:'PUT',url:'/storage/v1/object/upload/sign/madrasty-chat-voice-staging/12345678-9abc-4def-8123-456789abcdef.wav?token=synthetic-fixture'};
const payment={method:'POST',url:'/api/v1/finance/receipts'};
test('only the two exact existing synthetic operations can be held, and each requires its named journey',()=>{
  assert.equal(pendingExitKind('nativeContactVoiceDeliveryAndRecipientPlayback'), 'voice');
  assert.equal(pendingExitKind('nativeFinancePaymentPersistsAndPayerReadsReceipt'), 'payment');
  assert.equal(pendingExitKind('anything-else'), undefined);
});
test('leave every unrelated request alone and require exactly one private readiness and release handshake',async()=>{
  for(const [kind,operation,other] of [['voice',voice,payment],['payment',payment,voice]]){
    const events=[];
    let release;
    const held=new Promise(resolve=>{release=resolve;});
    const gate=createPendingExitGate(kind,async()=>{events.push('ready');await held;events.push('released');});
    await gate.beforeForward(other);
    await gate.beforeForward({...operation,method:'GET'});
    await gate.beforeForward({...operation,url:operation.url.replace(/\\?token=.+$|$/, '/unexpected')});
    assert.deepEqual(events,[]);
    const passing=gate.beforeForward(operation);
    assert.deepEqual(events,['ready']);
    assert.throws(()=>gate.verifyCompleted(),/release/);
    release();
    await passing;
    assert.deepEqual(events,['ready','released']);
    gate.verifyCompleted();
    await assert.rejects(gate.beforeForward(operation),/once/);
    assert.throws(()=>gate.verifyCompleted(),/exactly one/);
  }
});
test('a failed private handshake cannot produce completion evidence',async()=>{
  const gate=createPendingExitGate('payment',async()=>{throw Error('timed out');});
  await assert.rejects(gate.beforeForward(payment),/timed out/);
  assert.throws(()=>gate.verifyCompleted(),/release/);
});

test('the explicit Android voice-discard gate records a synthetic ID but never forwards its one held PUT',async()=>{
  let uiAcknowledged=false;
  const gate=createPendingExitGate('voice',async()=>{uiAcknowledged=true;},{discard:true});
  assert.equal(gate.operationId(),undefined);
  await gate.beforeForward(payment);
  await assert.rejects(gate.beforeForward(voice),/intentionally withheld/);
  assert.equal(uiAcknowledged,true);
  assert.equal(gate.operationId(),'12345678-9abc-4def-8123-456789abcdef');
  gate.verifyCompleted();
  assert.throws(()=>createPendingExitGate('payment',async()=>{},{discard:true}),/voice only/);
});

test('native expiry scope refuses non-fixture namespaces and malformed session identifiers',async()=>{
  const {nativeExpiryIdentity}=await import('./pending-exit-gate.mjs');
  const id='12345678-9abc-4def-8123-456789abcdef';
  const run='qa-'+'a'.repeat(32);
  assert.deepEqual(nativeExpiryIdentity(run,id),{run,sessionId:id});
  assert.throws(()=>nativeExpiryIdentity('live',id),/synthetic fixture namespace/);
  assert.throws(()=>nativeExpiryIdentity(run,id+"'"),/synthetic session UUID/);
});

test('native expiry diagnostic returns only anonymous status buckets for exact refresh and verification routes',async()=>{
  const {nativeExpiryDiagnostic}=await import('./pending-exit-gate.mjs');
  const log=[];
  const observe=nativeExpiryDiagnostic(label=>log.push(label));
  observe({method:'POST',url:'/auth/v1/token?grant_type=password',status:200});
  observe({method:'PUT',url:voice.url,status:401});
  observe({method:'POST',url:'/auth/v1/token?grant_type=refresh_token&extra=synthetic-fixture',status:400});
  observe({method:'POST',url:'/auth/v1/token?grant_type=refresh_token',status:400});
  observe({method:'GET',url:'/api/v1/auth/session',status:401});
  observe({method:'GET',url:'/api/v1/auth/session',status:Number.NaN});
  assert.deepEqual(log,['provider-refresh:400','app-session:401']);
});

test('native Profile hold only gates the exact authorized PATCH, not the existing read or another mutation',async()=>{
  let attempts=0;
  const gate=createPendingExitGate('profile',async()=>{attempts++});
  await gate.beforeForward({method:'GET',url:'/api/v1/account/profile'});
  await gate.beforeForward({method:'PATCH',url:'/api/v1/account/preferences'});
  await gate.beforeForward({method:'PATCH',url:'/api/v1/account/profile?unrelated=true'});
  assert.equal(attempts,0);
  assert.throws(()=>gate.verifyCompleted(),/exactly one/);
  await gate.beforeForward({method:'PATCH',url:'/api/v1/account/profile'});
  gate.verifyCompleted();
  assert.equal(attempts,1);
});

test('calendar hold gates only real isolated direct event publication, never a read, staging or notice',async()=>{
  let attempts=0;
  const gate=createPendingExitGate('publication',async()=>{attempts++});
  for(const [method,url] of [['GET','/api/v1/events'],['POST','/api/v1/news'],['PATCH','/api/v1/events/other'],['POST','/api/v1/events'],['POST','/api/v1/events/publish?unknown=1']]){
    await gate.beforeForward({method,url});
  }
  assert.equal(attempts,0);
  assert.throws(()=>gate.verifyCompleted(),/exactly one/);
  await gate.beforeForward({method:'POST',url:'/api/v1/events/publish'});
  gate.verifyCompleted();
  assert.equal(attempts,1);
});

test('browser finish waits for actual private release acknowledgement without accepting a missing request',async()=>{
  let release;
  const gate=createPendingExitGate('voice',()=>new Promise(resolve=>{release=resolve;}),{discard:true});
  await assert.rejects(gate.waitForPrivateAcknowledgement(5),/did not acknowledge/);
  const processing=gate.beforeForward({
    method:'PUT',url:'/storage/v1/object/upload/sign/madrasty-chat-voice-staging/00000000-0000-4000-8000-000000000001.wav?token=synthetic',
  });
  const intentional=assert.rejects(processing,/intentionally withheld/);
  assert.throws(()=>gate.verifyCompleted(),/exactly one/);
  const awaited=gate.waitForPrivateAcknowledgement(500);
  release();
  await awaited;
  gate.verifyCompleted();
  await intentional;
});

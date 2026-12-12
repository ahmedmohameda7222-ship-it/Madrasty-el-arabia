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

test('native expiry SQL refuses non-fixture namespaces and malformed session identifiers',async()=>{
  const {nativeExpirySql}=await import('./pending-exit-gate.mjs');
  const id='12345678-9abc-4def-8123-456789abcdef';
  const run='qa-'+'a'.repeat(32);
  assert.equal(nativeExpirySql(run,id),"select qa.expire_session('"+run+"','"+id+"'::uuid)");
  assert.throws(()=>nativeExpirySql('live',id),/synthetic fixture namespace/);
  assert.throws(()=>nativeExpirySql(run,id+"'"),/synthetic session UUID/);
});

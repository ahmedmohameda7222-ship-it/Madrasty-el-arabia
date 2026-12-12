import assert from 'node:assert/strict';

export function pendingExitKind(journey){
  if(journey==='nativeContactVoiceDeliveryAndRecipientPlayback')return 'voice';
  if(journey==='nativeFinancePaymentPersistsAndPayerReadsReceipt')return 'payment';
}

const voicePath=/^\/storage\/v1\/object\/upload\/sign\/madrasty-chat-voice-staging\/[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}\.wav\?token=[A-Za-z0-9._%-]+$/i;
export function createPendingExitGate(kind,waitForPrivateRelease){
  assert.ok(kind==='voice'||kind==='payment');
  let seen=0,released=false;
  return {
    async beforeForward({method,url}){
      const matches=kind==='voice'?method==='PUT'&&voicePath.test(url):method==='POST'&&url==='/api/v1/finance/receipts';
      if(!matches)return;
      seen++;
      assert.equal(seen,1,'The guarded synthetic operation must reach the transport once');
      // Delays forwarding; never changes the signed request, supplies a response,
      // or grants authorization. The normal provider remains authoritative.
      await waitForPrivateRelease();
      released=true;
    },
    verifyCompleted(){
      assert.ok(seen===1&&released,'Missing exactly one guarded request and private release');
    },
  };
}

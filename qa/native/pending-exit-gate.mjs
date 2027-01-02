import assert from 'node:assert/strict';

export function pendingExitKind(journey){
  if(journey==='nativeContactVoiceDeliveryAndRecipientPlayback')return 'voice';
  if(journey==='nativeFinancePaymentPersistsAndPayerReadsReceipt')return 'payment';
}

const voicePath=/^\/storage\/v1\/object\/upload\/sign\/madrasty-chat-voice-staging\/([a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})\.wav\?token=[A-Za-z0-9._%-]+$/i;
export function createPendingExitGate(kind,waitForPrivateRelease,{discard=false}={}){
  assert.ok(kind==='voice'||kind==='payment'||kind==='profile'||kind==='publication');
  assert.ok(!discard||kind==='voice','Explicit discard is for the isolated voice only');
  let seen=0,released=false,id,notifyRelease;
  const releasedSignal=new Promise(resolve=>{notifyRelease=resolve;});
  return {
    operationId(){return id;},
    async beforeForward({method,url}){
      const capture=kind==='voice'&&method==='PUT'?voicePath.exec(url):null;
      const matches=kind==='voice'?capture!==null:kind==='profile'?method==='PATCH'&&url==='/api/v1/account/profile':
        method==='POST'&&url===(kind==='publication'?'/api/v1/events/publish':'/api/v1/finance/receipts');
      if(!matches)return;
      seen++;
      assert.equal(seen,1,'The guarded synthetic operation must reach the transport once');
      // Delays forwarding; never changes the signed request, supplies a response,
      // or grants authorization. The normal provider remains authoritative.
      if(discard)id=capture[1];
      await waitForPrivateRelease();
      released=true;
      notifyRelease();
      if(discard)throw Error('Cancelled transport intentionally withheld from Storage');
    },
    async waitForPrivateAcknowledgement(timeoutMs=3000){
      assert.ok(Number.isInteger(timeoutMs)&&timeoutMs>0&&timeoutMs<=10_000);
      let timer;
      try{
        await Promise.race([releasedSignal,new Promise((_,reject)=>{
          timer=setTimeout(()=>reject(Error("The guarded transport did not acknowledge private release")),timeoutMs);
        })]);
      }finally{clearTimeout(timer);}
    },
    verifyCompleted(){
      assert.ok(seen===1&&released,'Missing exactly one guarded request and private release');
    },
  };
}

export function nativeExpiryIdentity(run,sessionId){
  assert.match(run,/^qa-[a-f0-9]{32}$/,'Expected the exact synthetic fixture namespace');
  assert.match(sessionId,/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i,'Expected one synthetic session UUID');
  return {run,sessionId};
}

// Observe only exact routes and their public status. Never collect bodies,
// cookies, request IDs, signed upload URLs, refresh tokens or any credentials.
export function nativeExpiryDiagnostic(report){
  return ({method,url,status})=>{
    if(!Number.isInteger(status)||status<100||status>599)return;
    if(method==='POST'&&url==='/auth/v1/token?grant_type=refresh_token')report('provider-refresh:'+status);
    if(method==='GET'&&url==='/api/v1/auth/session')report('app-session:'+status);
  };
}

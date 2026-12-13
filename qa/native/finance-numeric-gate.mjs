import assert from 'node:assert/strict';

const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const month=/^\d{4}-(0[1-9]|1[0-2])$/;
const summary='/api/v1/finance/reports/summary';

export function isolatedFinanceNumericGate({bind,isArmed,hold}){
  let requests=0,writes=0,wasHeld=false;
  const statuses=[];
  function exact({method,url}){
    if(method!=='GET'||typeof url!=='string')return false;
    const parsed=new URL(url,'https://127.0.0.1:4301');
    const chosen=bind();
    assert.ok(chosen&&uuid.test(chosen.studentId)&&month.test(chosen.period),'unsigned numeric test scope');
    return parsed.origin==='https://127.0.0.1:4301'&&parsed.pathname===summary&&
      [...parsed.searchParams.keys()].sort().join(',')==='period,studentId'&&
      parsed.searchParams.get('studentId')===chosen.studentId&&parsed.searchParams.get('period')===chosen.period;
  }
  return {
    async beforeForward(event){
      if(!bind())return;
      if(event.url.startsWith('/api/v1/finance/')&&!['GET','HEAD','OPTIONS'].includes(event.method)){
        writes++;
        throw Error('Read-only numeric presentation sent a Finance write');
      }
      if(!exact(event)||!await isArmed())return;
      requests++;
      assert.equal(requests,1,'unexpected repeat of exact numeric data read');
      await hold();
      wasHeld=true;
    },
    observeStatus(event){
      if(wasHeld&&exact(event))statuses.push(event.status);
    },
    verifyCompleted(){
      assert.equal(requests,1,'expected one scoped numeric read');
      assert.ok(wasHeld,'requested numeric data never entered the hold');
      assert.deepEqual(statuses,[200],'expected one real authorized numeric result');
      assert.equal(writes,0,'numeric presentation must remain read-only');
    },
  };
}

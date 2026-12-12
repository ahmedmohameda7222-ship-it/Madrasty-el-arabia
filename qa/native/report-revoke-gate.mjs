import assert from 'node:assert/strict';

const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const origin='https://127.0.0.1:4301';
// Hold only delivery of an actual authorized read in the disposable Native QA
// environment. This neither forwards a fabricated response nor touches production.
export function createReportRevokeGate({target,armed,hold}){
  let selected,released=false,delivery;
  return {
    async beforeDelivery(event){
      const {method,url,status}=event;
      if(selected||method!=='GET'||status!==200||!url?.startsWith('/')||url.startsWith('//'))return;
      const child=target();
      if(!uuid.test(child??''))return;
      const actual=new URL(url,origin);
      if(actual.origin!==origin||actual.pathname!==`/api/v1/academics/reports/students/${child}`||
        [...actual.searchParams.keys()].join()!=='yearId'||!uuid.test(actual.searchParams.get('yearId')??''))return;
      if(!await armed()||selected)return;
      selected=event;
      await hold(actual.searchParams.get("yearId"));
      released=true;
    },
    observeDelivery(event,outcome){
      if(event===selected&&['forwarded','aborted'].includes(outcome))delivery=outcome;
    },
    verifyCompleted(){
      assert.ok(selected&&released&&delivery,'Exact old authorized Native Report response was not held and released');
      return delivery;
    },
  };
}

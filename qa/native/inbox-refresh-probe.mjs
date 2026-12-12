import assert from "node:assert/strict";

const listParameters={limit:"30",includeEmpty:"false",archived:"false",unread:"false"};
export function createInboxRefreshProbe({armed,ack}){
  let reads=0,acknowledged=false;
  async function beforeDelivery({method,url,status}){
    if(method!=="GET"||status!==200||!url.startsWith("/api/v1/threads?"))return;
    const query=new URL(url,"https://127.0.0.1").searchParams;
    if(query.size!==4||!Object.entries(listParameters).every(([key,value])=>query.get(key)===value))return;
    if(!await armed())return;
    if(++reads===1){
      await ack();
      acknowledged=true;
    }
  }
  function verifyCompleted(){assert.ok(reads===1&&acknowledged,"Expected exactly one successful native inbox list read in the armed interval");}
  return {beforeDelivery,verifyCompleted};
}

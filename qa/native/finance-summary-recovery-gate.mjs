import assert from "node:assert/strict";

const summary="/api/v1/finance/reports/summary";
const monthly=({method,url})=>method==="GET"&&/^\/api\/v1\/finance\/reports\/summary\?period=[0-9]{4}-(0[1-9]|1[0-2])$/.test(url);

export function createFinanceSummaryRecoveryGate({mode,isArmed,hold}){
  assert.ok(mode==="cold"||mode==="stale","Expected one isolated summary recovery scope");
  const rejectAt=mode==="cold"?1:2;
  const expected=rejectAt+1;
  let requests=0,writes=0,armed=false,rejected=false,extra=false,scope;
  const matches=event=>monthly(event)&&(!scope||event.url===scope);
  const statuses=[];
  return {
    async beforeForward(event){
      const financeWrite=event.url.startsWith("/api/v1/finance/") && !["GET","HEAD","OPTIONS"].includes(event.method);
      if(!matches(event)&&!financeWrite)return;
      if(!armed&&!(await isArmed()))return;
      armed=true;
      if(financeWrite){
        writes++;
        throw Error("Read-only Finance Summary recovery dispatched a write");
      }
      if(!scope)scope=event.url;
      requests++;
      if(requests===rejectAt){
        await hold();
        rejected=true;
        throw Error("Isolated Finance Summary rejected before forwarding");
      }
      if(requests>expected||requests>rejectAt&&!rejected){
        extra=true;
        throw Error("Unexpected repeated Finance Summary request");
      }
    },
    observeStatus(event){
      if(armed&&matches(event))statuses.push(event.status);
    },
    verifyCompleted(){
      assert.equal(writes,0,"Finance Summary recovery must not dispatch Finance writes");
      assert.equal(extra,false,"Unexpected repeated Finance Summary request");
      assert.ok(rejected,"No controlled Finance Summary failure");
      assert.equal(requests,expected,"Expected exactly one explicit UI retry");
      assert.deepEqual(statuses,Array(rejectAt).fill(200),"Expected actual authorized Finance Summary responses");
    },
  };
}

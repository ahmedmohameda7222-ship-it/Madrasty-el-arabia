import assert from "node:assert/strict";
import {schoolFixtures} from "../fixtures/school";
import {fixtureApi} from "../support/api";
import {communicationPayloadSchema} from "../../packages/contracts/src/comms/events";

async function main(){
  const school=schoolFixtures();
  try{
    if(process.argv[2]==="seed"){
      const ids=await school.seed();
      assert.ok(ids.admin&&ids["guardian-ar"]&&ids.ahmed);
      return;
    }
    const notice=process.argv[3],child=process.argv[4],link=process.argv[5],guardianId=process.argv[6],revision=Number(process.argv[7]);
    assert.equal(process.argv[2],"verify");
    for(const id of [notice,child,link,guardianId])assert.match(id,/^[0-9a-f-]{36}$/);
    assert.ok(communicationPayloadSchema("family.link_approved")?.safeParse({studentId:child,guardianId,revision}).success,
      "legacy producer payload remains accepted");
    const guardian=await school.bearer("guardian-ar","guardian"),outsider=await school.bearer("guardian-other","guardian");
    const page=(await fixtureApi(school,"/notifications?limit=100",{token:guardian})).payload.data;
    const stored=page.find((row:{id:string})=>row.id===notice);
    assert.ok(stored?.readAt,"baseline notice and read history survive upgrade");
    const detail=(await fixtureApi(school,"/notifications/"+notice,{token:guardian})).payload.data;
    assert.equal(detail.state,"open");
    assert.ok(detail.targets.some((v:{kind:string;id:string})=>v.kind==="child"&&v.id===child));
    assert.equal((await fixtureApi(school,"/notifications/"+notice,{token:outsider})).payload.data.state,"unavailable");
    console.info("Legacy payload, scoped inbox, persisted read and outsider denial verified after upgrade.");
  }finally{await school.close();}
}
void main().catch(error=>{console.error(error);process.exitCode=1;});

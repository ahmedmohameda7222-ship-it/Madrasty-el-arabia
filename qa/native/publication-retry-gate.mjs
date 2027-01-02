import assert from "node:assert/strict";

const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const path="/api/v1/events/publish";

// Private loopback only. The first direct command is held and rejected before
// provider commit; the same scoped body and idempotency key must be retried.
export function createPublicationRetryGate({readTarget,holdBeforeReject}){
  let attempts=0,rejected=false,forwarded=false,selectedClass,identity,invalid=false;
  const statuses=[];
  return {
    async selectIdentity(){
      const target=await readTarget();
      if(!uuid.test(target??"")||selectedClass&&selectedClass!==target){invalid=true;throw Error("Unexpected isolated Calendar target");}
      selectedClass=target;
    },
    validate(body){
      const c=body?.content;
      if(!selectedClass||Object.keys(body??{}).join(",")!=="content"||c?.audience?.kind!=="class"||c.audience.classId!==selectedClass||
        c.sourceLocale!=="de"||c.copy?.de?.title!=="Native QA Elternabend "+selectedClass.slice(0,8)||c.copy?.de?.body!=="Synthetische Veranstaltung für die berechtigte Klasse."||
        !/^\d{4}-\d{2}-\d{2}$/.test(c.timing?.start?.date??"")){
        invalid=true;throw Error("Unexpected isolated Calendar content");
      }
    },
    observeIdentity(value){
      assert.ok([value.keySha256,value.bodySha256].every(hash=>/^[a-f0-9]{64}$/.test(hash)));
      if(!identity)identity=value;
      else if(value.keySha256!==identity.keySha256||value.bodySha256!==identity.bodySha256){
        invalid=true;throw Error("Calendar retry changed exact command");
      }
    },
    async beforeForward({method,url}){
      if(!url?.startsWith("/api/v1/events")||method==="GET")return;
      if(method!=="POST"||url!==path||!identity||!selectedClass){invalid=true;throw Error("Unexpected isolated Calendar write target");}
      attempts++;
      if(attempts===1){
        await holdBeforeReject();
        rejected=true;
        throw Error("Isolated Calendar first publication rejected before forwarding");
      }
      if(attempts!==2||!rejected){invalid=true;throw Error("Unexpected duplicate Calendar publication request");}
      forwarded=true;
    },
    observeStatus({method,url,status}){
      if(method==="POST"&&url===path)statuses.push(status);
    },
    verifyCompleted(){
      assert.equal(invalid,false,"Unexpected Calendar publication request reached retry gate");
      assert.equal(attempts,2,"Expected exactly one rejected publish and one retry");
      assert.ok(rejected&&forwarded,"Missing rejected or forwarded Calendar publication");
      assert.deepEqual(statuses,[201],"Expected exactly one authoritative Calendar publication response");
    },
  };
}

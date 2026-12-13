import assert from "node:assert/strict";
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const guarded=/^[/]api[/]v1[/](?:attendance|family[/]excuses)(?:[/?]|$)|^[/]api[/]v1[/]children[/][a-f0-9-]{36}[/](?:attendance|excuses)(?:[/?]|$)/;

export function createAttendanceNumericGate({bindChild,isArmed,hold}){
  let requests=0,writes=0,delivered=0;
  let heldResponse;
  function exact({method,url}){
    const child=bindChild();
    if(!child)return false;
    assert.ok(uuid.test(child),"Missing signed synthetic Attendance fixture child");
    return method==="GET"&&url==="/api/v1/children/"+child+"/attendance?limit=30";
  }
  return {
    beforeForward({method,url}){
      if(bindChild()&&guarded.test(url)&&!["GET","HEAD","OPTIONS"].includes(method)){
        writes++;
        throw Error("Read-only Attendance summary attempted a domain write");
      }
    },
    async beforeDelivery(event){
      if(!exact(event)||!await isArmed())return;
      assert.equal(event.status,200,"Expected genuine authorized provider Attendance summary");
      assert.equal(++requests,1,"Unexpected second armed Attendance summary");
      heldResponse=event;
      await hold(performance.now()+8000);
    },
    observeCompletedDelivery(event,state){
      if(event===heldResponse&&state==="forwarded")delivered++;
    },
    verify(){
      assert.equal(writes,0,"Attendance numeric journey must not dispatch domain writes");
      assert.equal(requests,1,"Expected one exact armed authorized response");
      assert.equal(delivered,1,"Expected its genuine completed proxy forwarding only");
    },
  };
}

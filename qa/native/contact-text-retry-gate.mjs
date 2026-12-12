import assert from "node:assert/strict";

const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;

// Scope the test to the exact known synthetic thread; observe only method,
// URL and upstream HTTP status. No message content, command key, or credentials.
export function createContactTextRetryGate({thread,holdFirst,holdRetry,reactionTarget}){
  let sends=0,heldAttempts=0,rejected=false,forwarded=false,reactions=0,invalid=false;
  const sendStatuses=[],reactionStatuses=[];
  let expectedReaction;
  const messagePath=()=>{
    const value=thread();
    return uuid.test(value??"")?`/api/v1/threads/${value}/messages`:null;
  };
  return {
    async beforeForward({method,url}){
      const path=messagePath();
      if(!path)return;
      if(method==="POST"&&url===path){
        sends++;
        if(sends===1){
          await holdFirst();
          heldAttempts++;
          rejected=true;
          throw Error("Isolated first text send rejected before forwarding");
        }
        if(sends===2&&rejected){
          await holdRetry();
          heldAttempts++;
          forwarded=true;
          return;
        }
        invalid=true;
        throw Error("Unexpected duplicate synthetic text send");
      }
      if(method==="PUT"&&url?.startsWith(path+"/")&&url.endsWith("/reaction")){
        const target=await reactionTarget();
        if(!forwarded||sendStatuses.length!==1||!uuid.test(target??"")||url!==path+"/"+target+"/reaction"||reactions!==0){
          invalid=true;
          throw Error("Unexpected synthetic reaction target or duplicate reaction");
        }
        expectedReaction=url;
        reactions++;
      }
    },
    observeStatus({method,url,status}){
      if(method==="POST"&&url===messagePath())sendStatuses.push(status);
      if(method==="PUT"&&url===expectedReaction)reactionStatuses.push(status);
    },
    verifyCompleted(){
      assert.equal(invalid,false,"Unexpected synthetic text or reaction command");
      assert.ok(rejected&&forwarded,"Missing isolated send rejection or retry");
      assert.equal(sends,2,"Expected exactly one rejected send and one retry");
      assert.deepEqual(sendStatuses,[201],"Expected exactly one actual text send result");
      assert.equal(reactions,1,"Expected exactly one targeted reaction");
      assert.deepEqual(reactionStatuses,[200],"Expected exactly one actual targeted reaction result");
      assert.equal(heldAttempts,2,"Both text attempts must have been observed held");
      return {attempts:sends,heldAttempts,preForwardRejections:Number(rejected),
        forwardedSends:Number(forwarded),sendStatuses:[...sendStatuses],targetedReactionWrites:reactions,
        reactionStatuses:[...reactionStatuses]};
    },
  };
}

import {readFileSync} from "node:fs";
import assert from "node:assert/strict";
import {test} from "node:test";
import {createChatDraftStore} from "../../apps/web/src/features/comms/chat-drafts";

test("chat drafts are isolated by account session and role; old requests cannot erase newer drafts",()=>{
  const drafts=createChatDraftStore();
  const a={accountId:"a",sessionId:"s",persona:"guardian"} as const;
  const b={...a,persona:"teacher"} as const;
  drafts.activate(a);
  drafts.write(a,"thread-a",{body:"Private text",requestId:"old",openMedia:true});
  drafts.write(a,"thread-b",{body:"Other message"});
  assert.equal(drafts.read(a,"thread-a")?.body,"Private text");
  assert.equal(drafts.read(a,"thread-b")?.body,"Other message");
  drafts.write(a,"thread-a",{body:"Edited"});
  drafts.acknowledge(a,"thread-a","old");
  assert.equal(drafts.read(a,"thread-a")?.body,"Edited");
  drafts.write(a,"thread-a",{body:"Sent",requestId:"new"});
  drafts.acknowledge(a,"thread-a","new");
  assert.equal(drafts.read(a,"thread-a"),undefined);
  drafts.activate(b);
  assert.equal(drafts.read(a,"thread-b"),undefined);
  drafts.write(a,"thread-b",{body:"Late old request"});
  assert.equal(drafts.read(b,"thread-b"),undefined);
  drafts.write(b,"thread-b",{body:"Teacher only"});
  drafts.clear();
  assert.equal(drafts.read(b,"thread-b"),undefined);
});

test("role switch asks before it can discard partitioned drafts",()=>{
  const source=readFileSync(new URL("../../apps/web/src/features/identity/SessionControls.tsx",import.meta.url),"utf8");
  const block=source.slice(source.indexOf("async function switchPersona"),source.indexOf("async function completeSignOut"));
  assert.match(source,/setConfirmation\(\{kind:"role",persona\}\)/);
  assert.match(source,/<NativeOverlay open=\{!!confirmation\}[^>]*onDismiss=\{\(\)=>setConfirmation\(undefined\)\}/);
  const calls=[...source.matchAll(/void switchPersona\(([^)]*)\)/g)].map(match=>match[1]);
  assert.deepEqual(calls,["confirmation.persona"]);
  assert.match(block,/requestApi\("\/auth\/persona"/);
  assert.ok(block.indexOf('requestApi("/auth/persona"')<block.indexOf("chatDrafts.clear()"));
  assert.ok(block.indexOf('requestApi("/auth/persona"')<block.indexOf("discardAttendanceDrafts()"));
});

test("pending draft check stays private to the active partition",()=>{
  const drafts=createChatDraftStore();
  const a={accountId:"a",sessionId:"s",persona:"guardian"} as const;
  const b={...a,persona:"teacher"} as const;
  drafts.activate(a);
  assert.equal(drafts.hasPending(a),false);
  drafts.write(a,"thread",{body:"unsent"});
  assert.equal(drafts.hasPending(a),true);
  assert.equal(drafts.hasPending(b),false);
  drafts.remove(a,"thread");
  assert.equal(drafts.hasPending(a),false);
  drafts.write(a,"thread",{body:"",openMedia:true});
  assert.equal(drafts.hasPending(a),true);
  drafts.activate(b);
  assert.equal(drafts.hasPending(a),false);
  assert.equal(drafts.hasPending(b),false);
});

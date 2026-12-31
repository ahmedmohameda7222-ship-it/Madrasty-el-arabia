import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

test("W31 invitation fragment owns a fresh form and a late mutation cannot change another realm",()=>{
 const file=readFileSync(new URL("../../apps/web/src/features/identity/Invitations.tsx",import.meta.url),"utf8");
 const landing=file.slice(file.indexOf("export function InvitationLanding"),file.indexOf("const list = invitationSchema.array()"));
 assert.match(landing,/window\.addEventListener\("hashchange",consume\)/);
 assert.match(landing,/window\.removeEventListener\("hashchange",consume\)/);
 assert.ok(landing.indexOf("window.history.replaceState")<landing.indexOf("setRealm({generation:next,secret})"));
 assert.match(landing,/if\(secret&&previous&&secret\.token===previous\.token\)return/);
 assert.match(landing,/const next=\+\+generation\.current/);
 assert.match(landing,/<InvitationClaim key=\{realm\.generation\}/);
 assert.match(landing,/generation\.current===number&&selected\.current!==undefined/);
 assert.match(landing,/selected\.current=undefined;\s*setRealm\(\{generation:number,completed:/);
 assert.match(landing,/if\(!isCurrent\(\)\|\|attempt\.current\.pending\)return/);
 assert.match(landing,/attempt\.current=\{key,pending:true\}/);
 assert.match(landing,/if\(isCurrent\(\)\)complete\(existing\)/);
 assert.match(landing,/catch\(cause\)\{\s*if\(!isCurrent\(\)\)return/);
 assert.match(landing,/if\(isCurrent\(\)\)setPending\(false\)/);
 assert.doesNotMatch(landing,/localStorage|sessionStorage|console\.|document\.cookie/);
});

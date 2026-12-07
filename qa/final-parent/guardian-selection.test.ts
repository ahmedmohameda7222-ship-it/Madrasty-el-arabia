import assert from "node:assert/strict";
import {test} from "node:test";
import {authorizedChild} from "../../apps/web/src/features/school/guardian-selection.ts";
const children=[{id:"a"},{id:"b"}];
test("explicit authorized route wins; otherwise keep only an authorized remembered child",()=>{
 assert.equal(authorizedChild(children,"b","a")?.id,"b");
 assert.equal(authorizedChild(children,"revoked","b")?.id,"b");
 assert.equal(authorizedChild(children,undefined,"revoked")?.id,"a");
 assert.equal(authorizedChild([], "revoked","revoked"),undefined);
 assert.equal(authorizedChild(undefined,"a","b"),undefined);
});

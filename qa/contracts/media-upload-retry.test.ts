import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {test} from "node:test";

const web=readFileSync(new URL("../../apps/web/src/features/comms/MediaComposer.tsx",import.meta.url),"utf8");
const native=readFileSync(new URL("../../apps/android/app/src/main/java/de/madrasty/app/comms/MediaTransfer.kt",import.meta.url),"utf8");

// Source-level contracts complement the actual isolated signed-Storage API test.
// An exhausted poll is not proof of a failed PUT. A processing upload must be
// finalized with its original identity, even after its signed PUT URL expires.
test("web signed-URL expiry only applies while transferring bytes, not finalization",()=>{
  assert.match(web,/if\(!entry\.sentBytes\)\{\s*if\(Date\.parse\(authority\.expiresAt\)<=Date\.now\(\)\)/);
});
test("web keeps processing identity across polling exhaustion",()=>{
  assert.match(web,/entry\.sentBytes=result\.data\.state==="processing";\s*\}\s*setError\("failed"\);/);
});
test("Android keeps processing identity across polling exhaustion",()=>{
  assert.match(native,/draft\.mayHaveUploaded=result\.getString\("state"\)=="processing"\s*\}\s*throw IOException\("Upload still pending"\)/);
});
test("web resets cancelled upload identities during polling",()=>{
  assert.match(web,/if\(result\.data\.state==="cancelled"\)\{\s*resetUpload\(\);setError\("failed"\);return;\s*\}/);
});

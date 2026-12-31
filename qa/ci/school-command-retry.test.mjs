import { strict as assert } from "node:assert";
import { execFileSync } from "node:child_process";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

test("actual React command hook retains ambiguous HTTP writes (isolated synthetic transport)", () => {
  const root=fileURLToPath(new URL("../../",import.meta.url));
  const env={...process.env,TSX_TSCONFIG_PATH:"apps/web/tsconfig.json"};
  delete env.NODE_TEST_CONTEXT;
  const output=execFileSync(process.execPath,["--import","tsx","--test","qa/ci/school-command-retry.test.ts"],{
    cwd:root,env,encoding:"utf8",timeout:30000,
  });
  assert.match(output,/school command preserves an exact ambiguous payment attempt/);
  assert.match(output,/same-sized selected private files never share an ambiguous grant attempt/);
  assert.match(output,/pass 2\b/);
});

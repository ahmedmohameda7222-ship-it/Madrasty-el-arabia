import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import {parse} from "yaml";

test("the exact Android diagnostic workflow and isolated host admit the same push markers",()=>{
  const workflow=parse(readFileSync(".github/workflows/ci-v3-native-g5-preflight.yml","utf8"));
  const source=readFileSync("qa/native/run-authenticated.mjs","utf8");
  const guard=source.match(/assert[.]ok\((\[(?:"V3_[A-Z0-9_]+"(?:,|\]))+)[.]includes\(input[.]head_commit[?][.]message\)\)/)?.[1];
  assert.ok(guard,"No scoped runner event allowlist");
  const allowed=JSON.parse(guard);
  const event=workflow.jobs.diagnostic.if;
  const dispatch=[...event.matchAll(/github[.]event[.]head_commit[.]message == '(V3_[A-Z0-9_]+)'/g)].map(row=>row[1]);
  assert.deepEqual([...allowed].sort(),[...dispatch].sort());
  assert.equal(new Set(allowed).size,allowed.length);
  assert.match(event,/github[.]ref == 'refs\/heads\/qa\/native-ui-v3-acceptance-closure'/);
  assert.match(source,/assert[.]equal\(input[.]after,process[.]env[.]GITHUB_SHA\)/);
});

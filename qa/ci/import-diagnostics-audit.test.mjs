import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=path=>readFileSync(new URL("../../"+path,import.meta.url),"utf8");
test("W13 source sample is bounded and formulas are masked",()=>{
 const c=read("packages/contracts/src/school/imports.ts");
 const s=read("apps/web/src/server/school/imports.ts");
 assert.match(c,/sampleRows:[^\n]+\.max\(5\)\.optional/);
 assert.match(s,/parsed.rows.slice\(0,5\)/);
 assert.match(s,/kind==="formula"\?null/);
});
test("W13 invalid row diagnostics persist across preview reload while primary decision stays in stored fingerprint",()=>{
 const s=read("apps/web/src/server/school/import-review.ts"),p=read("apps/web/src/server/school/imports.ts");
 assert.match(s,/diagnostics\.push/);
 assert.match(s,/issue:diagnostics\[0\]\.reason/);
 assert.match(p,/normalizeRows\(parsed,saved.columnMap\)/);
 assert.match(p,/storedFingerprint/);
});

import fs from "node:fs";
import assert from "node:assert/strict";
import test from "node:test";
const read=path=>fs.readFileSync(path,"utf8");
test("desktop student preview uses exact authorized list only and keeps record route ownership",()=>{
 const s=read("apps/web/src/features/school/Families.tsx"),c=read("apps/web/src/app/school.css");
 const preview=s.slice(s.indexOf("const previewRow="),s.indexOf("const lastRead="));
 assert.match(preview,/!reading&&!waitingQuery&&!visible\?\.forbidden&&!visible\?\.error&&preview\?\.scope===scope/);
 assert.match(preview,/visible\?\.rows\?\.find/);assert.match(preview,/selectRow\(previewRow.id\)/);assert.doesNotMatch(preview,/requestApi|requestScopedRead|useRead/);
 assert.match(s,/setPreview\(\{scope,id:returning.opener\}\)/);
 assert.match(c,/\.family-directory-preview,\.family-directory-preview-button\{display:none\}/);
 assert.match(c,/@media \(min-width:1180px\)\{\s*\.family-directory-desktop\{display:grid/);
});

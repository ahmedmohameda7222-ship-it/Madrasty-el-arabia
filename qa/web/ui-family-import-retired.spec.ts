import {test} from "@playwright/test";
import {browserOptionsFor} from "../support/editor-platform";
import {witnessRetiredImport} from "../support/retired-import";

// The former Mapping/Commit and Choice Target UI evidence is historical only.
// The internal import API remains covered by qa/school/imports.test.ts.
const adapter=process.env.QA_V3_IMPORT_RETIREMENT_ADAPTER??"android";
test.use({...browserOptionsFor(adapter),serviceWorkers:"block"});
for(const locale of ["de","ar"] as const){
 test("Retired import: signed "+locale+" bookmark redirects without job access or writes; teacher denied",async({page,context})=>{
  test.setTimeout(120000);
  await witnessRetiredImport(page,context,locale,"family-import-retired-"+adapter+"-"+locale);
 });
}

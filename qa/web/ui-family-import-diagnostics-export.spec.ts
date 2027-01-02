import {test} from "@playwright/test";
import {browserOptionsFor} from "../support/editor-platform";
import {witnessRetiredImport} from "../support/retired-import";
// Owner retired the former visible import workflow. Historical API validation
// remains in qa/school/imports.test.ts; this now verifies the signed UI boundary.
const adapter=process.env.QA_V3_IMPORT_DIAGNOSTICS_ADAPTER??"android";
test.use({...browserOptionsFor(adapter),serviceWorkers:"block"});
test("Retired import: diagnostics-export legacy bookmark cannot open a job",async({page,context})=>{
  test.setTimeout(120000);
  await witnessRetiredImport(page,context);
});

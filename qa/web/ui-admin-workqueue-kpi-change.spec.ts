import {test} from "@playwright/test";
import {witnessRetiredImportQueue} from "../support/retired-import";
// Owner retired the family import queue; report the new invariant rather than
// manufacturing the former positive/zero count screenshots or manifests.
test("Historical import job never contributes a visible work queue or numeric task",async({page,context})=>{
 test.setTimeout(120000);
 await witnessRetiredImportQueue(page,context);
});

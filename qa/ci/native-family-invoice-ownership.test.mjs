import {readFileSync} from "node:fs";
import assert from "node:assert/strict";
import {test} from "node:test";

const journey=readFileSync(new URL("../../apps/android/app/src/nativeQaAndroidTest/java/de/madrasty/app/qa/AuthenticatedJourneyTest.kt",import.meta.url),"utf8");
const review=readFileSync(new URL("../../apps/android/app/src/main/java/de/madrasty/app/finance/IssueInvoices.kt",import.meta.url),"utf8");

test("family modal QA binds exact signed labels to IDs and checks selected ownership",()=>{
  const start=journey.indexOf("fun nativeAdminFamilyWizardBackEditRetainsClassAndReturnsToStudents()");
  assert.ok(start>=0);
  const family=journey.slice(start,journey.indexOf("\n    @Test fun ",start+1));
  assert.match(family,/fun scopeChoice\(label:String,option:String,alreadySelected:Boolean\)/);
  assert.match(family,/hasText\(de\.madrasty\.app\.ui\.isolate\(option\),substring=false\) and hasClickAction\(\) and\s*SemanticsMatcher\.keyIsDefined\(SemanticsProperties\.Selected\)/);
  assert.match(family,/if\(alreadySelected\)target\.assertIsSelected\(\)else target\.assertIsNotSelected\(\)/);
  assert.match(family,/scopeChoice\(selectedYear,yearLabel,true\)/);
  assert.match(family,/scopeChoice\("Klasse · \$classLabel",classLabel,true\)/);
  assert.match(family,/assertEquals\(classId,records\("\/school\/classes\?yearId=/);
  assert.match(family,/single\{de\.madrasty\.app\.school\.classLabel\(it,"de"\)==classLabel\}\.getString\("id"\)/);
  assert.match(family,/previous\(\);stage\("Familie und Personen",1\)/);
  assert.match(family,/shown\("Schuljahr · \$yearLabel"\);shown\("Klasse · \$classLabel"\)/);
  assert.match(family,/noCreatedFamily\(\)/);
});

test("invoice QA tests aggregate and exact pupil total separately without waiving amounts or authority",()=>{
  assert.match(review,/Modifier\.testTag\("finance-preview-summary-total-\$currency"\)/);
  assert.match(review,/Modifier\.testTag\("finance-preview-pupil-total-\$\{row\.getString\("studentId"\)\}"\)/);
  const start=journey.indexOf("fun assertReview(minor:String,stage:String)");
  assert.ok(start>=0);
  const section=journey.slice(start,journey.indexOf('assertReview("45.00 EUR","first-ready")',start));
  assert.match(section,/val total=hasText\("Gesamt",substring=true\) and hasText\(minor,substring=true\)/);
  assert.match(section,/visible\(hasTestTag\("finance-preview-summary-total-EUR"\) and total\)/);
  assert.match(section,/visible\(hasTestTag\("finance-preview-pupil-total-\$child"\) and total\)/);
  assert.match(section,/assertNoIssue\(\)/);
  assert.match(journey,/captureWorkflowMatrix\("admin-family-custom-review",language,dark,"Bereit zur Ausstellung","جاهزة للإصدار",anchorTag="finance-preview-pupil-total-\$child",scroll=true\)[\s\S]*?Preview can never issue the invoice/);
  assert.match(section,/visible\(hasClickAction\(\) and hasText\("Ausstellung bestätigen"\)\)\.assertIsEnabled\(\)/);
});

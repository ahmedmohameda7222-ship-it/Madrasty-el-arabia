import {readFileSync} from "node:fs";
import assert from "node:assert/strict";
import {test} from "node:test";

const source=readFileSync(new URL("../../apps/android/app/src/nativeQaAndroidTest/java/de/madrasty/app/qa/AuthenticatedJourneyTest.kt",import.meta.url),"utf8");
test("dirty Family wizard exit proves explicit cancel retention then confirm, never implicit discard",()=>{
  const start=source.indexOf('phase="dirty-exit-cancel-retains-review"');
  assert.ok(start>=0);
  const end=source.indexOf("}catch(failure:Throwable)",start);
  assert.ok(end>start);
  const section=source.slice(start,end);
  assert.match(section,/val keep=hasTestTag\("profile-discard-cancel"\) and hasClickAction\(\)/);
  assert.match(section,/val discard=hasTestTag\("profile-discard-confirm"\) and hasClickAction\(\)/);
  assert.match(section,/noCreatedFamily\(\)\s*click\(keep,scroll=false\)\s*stage\("Zuordnung und Prüfung",2\)/);
  assert.match(section,/shown\("Verknüpfung · Bestätigt"\);shown\("Beziehung · Mutter"\)/);
  assert.match(section,/isolate\(afterName\).*assertIsDisplayed\(\)/);
  assert.match(section,/text\("Speichern"\)\.assertIsNotEnabled\(\)\s*noCreatedFamily\(\)\s*phase="one-return-to-students"/);
  assert.match(section,/click\(hasTestTag\("family-wizard-exit"\) and action\("Zurück"\)\)\s*click\(discard,scroll=false\)/);
  assert.match(section,/assertEquals\(SchoolTab\.Students,nav\.tab\)/);
  assert.match(section,/assertEquals\(WorkspacePage\.Tabs,nav\.page\)/);
  assert.match(section,/captureProfile\("admin-de-family-wizard-returned",fullWindow=true\)\s*noCreatedFamily\(\)/);
});

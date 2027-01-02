import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
test("W14 native enrollment transfer owns the single effective date control",()=>{
 const s=readFileSync(new URL("../../apps/android/app/src/main/java/de/madrasty/app/school/EnrollmentScreen.kt",import.meta.url),"utf8");
 assert.match(s,/if \(editable && entry == null && placementOpen\) \{\s*Text\(stringResource\(R.string.place_students\)/);
 assert.match(s,/EnrollmentDraft\(selected.isNotEmpty\(\)\|\|from!=placementBaseline\)/);
 assert.match(s,/close = \{ interaction.request \{ entry = null;interaction.restoreFocus=origin/);
 assert.match(s,/EnrollmentField\(R.string.enrollment_from, date,/);
});
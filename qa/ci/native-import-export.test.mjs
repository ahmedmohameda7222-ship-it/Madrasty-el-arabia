import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const src=readFileSync('apps/android/app/src/main/java/de/madrasty/app/school/ImportScreen.kt','utf8');
const csv=readFileSync('apps/android/app/src/main/java/de/madrasty/app/school/ImportDiagnosticExport.kt','utf8');
test('native import diagnostics export is revision and actor bounded and uses only row/reason/field',()=>{
 for(const fragment of ['ActivityResultContracts.CreateDocument("text/csv")','claim.first==latestScope','model.session?.actor==actor','stillCurrent','request===claim','row.getInt("rowNo")','issue.optString("reason")','issue.optString("column")','operation==null&&!reviewNeedsReload&&activeJob==id'])assert.ok(src.includes(fragment),fragment);
 assert.match(csv,/it\.row>0&&it\.reason in diagnosticReasons/);
 assert.match(csv,/takeIf\{it in diagnosticFields\}/);
 assert.doesNotMatch(csv,/JSONObject|display|emailAddress|rawValue/);
});

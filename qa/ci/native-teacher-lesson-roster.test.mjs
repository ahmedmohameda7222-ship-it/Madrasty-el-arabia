import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const source=readFileSync(new URL('../../apps/android/app/src/main/java/de/madrasty/app/attendance/LessonAttendanceScreen.kt',import.meta.url),'utf8');
const sheet=source.slice(source.indexOf('private fun TeacherLessonSheet('),source.indexOf('private fun LessonReviewScreen('));
test('lesson roster explicitly identifies class, civil date, subject and time; compact rows show text and status tone',()=>{
 assert.match(sheet,/exact.getString\("schoolDate"\)/);
 assert.match(sheet,/lessonStatusColor\(status\)/);
 assert.match(sheet,/Text\(lessonMark\(status,de\)/);
 assert.match(sheet,/rows.forEachIndexed/);
 assert.match(sheet,/if\(index>0\)HorizontalDivider/);
 assert.match(sheet,/countStates.forEach/);
 assert.match(sheet,/draft.isNotEmpty\(\).*Noch nicht gespeichert/);
});
test('ordinary edits and bulk exclude both protected excuse and confirmed actual arrival; arrival confirmation rechecks exact revision and state',()=>{
 assert.match(source,/private fun lessonRowEditable\(row:JSONObject\)=!row.getBoolean\("locked"\)&&row.isNull\("confirmedArrivalAt"\)/);
 assert.match(source,/private fun lessonArrivalEligible\(row:JSONObject\)=row.getBoolean\("locked"\)&&row.lessonString\("status"\)=="absent_excused"&&row.isNull\("confirmedArrivalAt"\)/);
 assert.match(sheet,/rows.filter\{lessonRowEditable\(it\)&&it.isNull\("status"\)\}/);
 assert.match(sheet,/rows.any\{it.getString\("id"\)==row.getString\("id"\)&&it.getInt\("revision"\)==row.getInt\("revision"\)&&lessonArrivalEligible\(it\)\}/);
 assert.match(sheet,/approval&&rows.all\{!it.isNull\("status"\)\}&&draft.isEmpty\(\)/);
});

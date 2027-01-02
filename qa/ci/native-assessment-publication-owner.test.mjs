import {readFileSync as read} from "node:fs";
import assert from "node:assert/strict";
import {test} from "node:test";
import {optionalNativeJourneys,screenshotMinimums} from "../native/native-shards.mjs";
const root="apps/android/app/src/";
const native=read(root+"nativeQaAndroidTest/java/de/madrasty/app/qa/NativeAssessmentPublicationOwnerTest.kt","utf8");
test("W25 Native actual teacher exam reviews atomic creation and correction before mutation, saves zero and leaves sibling unmarked, publishes exact reviewed pupil and checks actual family/stranger",()=>{
 assert.equal(optionalNativeJourneys.ownerExamPublish,"w25NativeTeacherExamCreateReviewAndPublish");assert.equal(screenshotMinimums[optionalNativeJourneys.ownerExamPublish],4);
 const source=native.slice(native.indexOf("@Test fun w25NativeTeacherExamCreateReviewAndPublish"),native.indexOf("@Test fun w25NativeTeacherEvaluationEditReviewAndPublish"));
 for(const label of ["+ Prüfung","Unterrichtstag","Eigener Termin","Termin veröffentlichen","Prüfung bearbeiten","Veröffentlichung bestätigen","Punktzahl erfassen","Ausgewählte Ergebnisse prüfen","Ergebnisse veröffentlichen"])assert.ok(source.includes(label));
 assert.match(source,/assertTrue\(teacherExamList\(\).isEmpty\(\)\);screenshot\("w25-exam-announcement-review"\)/);assert.match(source,/assertEquals\(2,published.getInt\("revision"\)\)/);assert.match(source,/assertEquals\(4,updated.getInt\("revision"\)\)/);
 assert.match(source,/performTextReplacement\("0"\)/);assert.match(source,/exam-reviewed-pupil-\$child/);assert.match(source,/exam-reviewed-pupil-\$sibling"\)\.assertCountEquals\(0\)/);
 assert.match(source,/publishedScore/);assert.match(source,/pending\.isNull\("resultScore"\)/);assert.match(source,/isNull\("score"\)/);assert.match(source,/WorkspacePage\.ResourceUnavailable/);
 assert.match(read(root+"main/java/de/madrasty/app/academics/ExamMarksScreen.kt","utf8"),/testTag\("exam-mark-row-\$student"\)/);
});
test("W25 Native evaluation actual exact dimension and review owner, no stale strength or unreviewed publication, scoped family read",()=>{
 assert.equal(optionalNativeJourneys.ownerEvaluationPublish,"w25NativeTeacherEvaluationEditReviewAndPublish");assert.equal(screenshotMinimums[optionalNativeJourneys.ownerEvaluationPublish],2);
 const source=native.slice(native.indexOf("@Test fun w25NativeTeacherEvaluationEditReviewAndPublish"));
 assert.match(source,/evaluation-scale-\$\{R.string.evaluation_participation\}/);assert.match(source,/shown\(heading\("Veröffentlichung prüfen"\)\)/);
 assert.match(source,/"Mitarbeit" to "5 \/ 5","Verständnis" to "5 \/ 5","Vorbereitung" to "Nicht bewertet"/);
 assert.match(source,/hasText\(old,substring=true\)\)\.assertCountEquals\(0\)/);assert.match(source,/assertTrue\(initial\.isNull\("publishedId"\)\)/);assert.match(source,/assertEquals\(initial\.toString\(\),obj\(root\)\.toString\(\)\)/);assert.match(source,/touch\(button\("Beurteilung veröffentlichen"\)\)/);assert.match(source,/assertTrue\(published\.isNull\("preparation"\)\)/);assert.match(source,/canonical\("evaluation",id,child\)/);
 assert.match(read("qa/native/seed.ts","utf8"),/evaluationEntry\.parse[\s\S]*?guardian,status:404/);
});

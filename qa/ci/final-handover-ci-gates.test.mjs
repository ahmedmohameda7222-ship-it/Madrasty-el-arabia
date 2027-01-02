import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {parse} from 'yaml';
import {nativeJourneys,optionalNativeJourneys} from '../native/native-shards.mjs';
const branch='codex/madrasty-final-handover-20270102';
const load=name=>parse(readFileSync(`.github/workflows/${name}.yml`,'utf8')).jobs;
const exactGate=value=>{assert.ok(value.includes(branch));assert.ok(value.includes('github.event.pull_request.head.repo.full_name == github.repository'));};
const checkout=job=>job.steps.find(s=>s.uses==='actions/checkout@v4');
test('exact handover branch activates actual native, Web and credential-isolated profile/communication/family jobs',()=>{
 const native=load('native-reference-parity'),web=load('prelaunch-checks'),perf=load('performance-regression');
 for(const name of ['android','native-compile-cache','native-authenticated-journeys','native-private-media','native-authenticated-completeness'])exactGate(native[name].if);
 for(const name of ['build-web','communication-webkit','family-browser','unified-profile-acceptance']){exactGate(web[name].if);assert.match(checkout(web[name]).with.ref,/github\.event\.pull_request\.head\.sha/);}
 assert.deepEqual(native['native-authenticated-journeys'].strategy.matrix.journey,nativeJourneys);
 assert.deepEqual(native['native-authenticated-journeys'].strategy.matrix.width,[320,390]);
 const extra=native['native-authenticated-journeys'].strategy.matrix.include;exactGate(extra);
 for(const key of ['ownerLessonAttendance','ownerTeacherAttendanceHistory','ownerUnterricht','ownerExamPublish','ownerEvaluationPublish','ownerInvitationGuide'])assert.ok(extra.includes(optionalNativeJourneys[key]),key);
 assert.deepEqual(native['native-authenticated-completeness'].needs,['native-authenticated-journeys','native-private-media']);
 for(const name of ['performance-regression','performance-integration','domain-regression'])exactGate(checkout(perf[name]).with.ref);
 exactGate(perf['performance-integration'].strategy.matrix.phase);
 assert.deepEqual(perf['domain-regression'].strategy.matrix.suite,['contracts','school','policy','academics','academics-monitor','academics-excuse','communication','finance','dispatch']);
 const signed=perf['domain-regression'].strategy.matrix.include;exactGate(signed);
 const run=perf['domain-regression'].steps.find(s=>s.name==='Verify domain authorization and behavior against isolated QA').run;
 for(const route of ['lesson-attendance-signed','lesson-history-signed','unterricht-signed','recovery-email-signed'])assert.ok(signed.includes(route)&&run.includes(route));
 assert.match(run,/unconfigured school/);assert.match(run,/qa_browser_start_server/);
 assert.ok(perf['domain-regression'].steps.some(s=>s.run?.includes('qa/start-stack.ps1')));
});

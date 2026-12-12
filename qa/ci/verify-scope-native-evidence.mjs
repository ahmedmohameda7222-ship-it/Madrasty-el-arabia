import assert from 'node:assert/strict';
import {writeFileSync} from 'node:fs';
import {actionsEvidenceReader} from './evidence-github-read.mjs';
import {nativeScopeMethods,verifyNativeScopeArtifact} from './evidence-native-scope.mjs';
import {backFallbackCase,backFallbackProducers,exactBackJob,verifyBackArtifact} from './evidence-android-back-fallback.mjs';
import {pendingContactSource,verifyPendingContactArtifact} from './evidence-pending-contact.mjs';
import {pendingNativeProducers,verifyPendingNativeArtifact} from './evidence-pending-native.mjs';
import {nativeLanguageSources,verifyNativeLanguageArtifact} from './evidence-language-native.mjs';

const repository='ahmedmohameda7222-ship-it/Madrasty-el-arabia';
const pilotBranch='feat/native-ui-v3-implementation-2026-12-12';
const knownPilot={runId:'48949401806',candidate:'c03cd1845792c4078ac861c62bcacf90b5cbd4fe'};
const pilotMethod='encryptedRestoreAndConcealedChildScope';

async function main(){
  assert.equal(process.env.GITHUB_ACTIONS,'true');
  assert.equal(process.env.RUNNER_ENVIRONMENT,'github-hosted');
  assert.equal(process.env.GITHUB_REPOSITORY,repository);
  assert.match(process.env.GITHUB_SHA,/^[a-f0-9]{40}$/);
  const mode=process.env.QA_SCOPE_NATIVE_MODE;
  const full=mode==='current-full';
  assert.ok(full||mode==='transport-pilot','unknown native Scope evidence mode');
  const {runId,candidate}=full?{runId:process.env.GITHUB_RUN_ID,candidate:process.env.GITHUB_SHA}:knownPilot;
  const branch=full?process.env.GITHUB_REF_NAME:pilotBranch;
  assert.match(branch,/^[a-zA-Z0-9][a-zA-Z0-9_./-]{0,159}$/);
  const checks=full?[320,390].flatMap(width=>Object.keys(nativeScopeMethods).map(method=>({width,method}))):[{width:320,method:pilotMethod}];
  const read=actionsEvidenceReader({repository,token:process.env.GITHUB_TOKEN});
  const [run,jobs,artifacts]=await Promise.all([read.run(runId),read.jobs(runId),read.artifacts(runId)]);
  assert.equal(run.path,full?'.github/workflows/ci-v3-final.yml':'.github/workflows/ci-v3-android.yml');
  assert.equal(run.head_sha,candidate);
  const bounded=await Promise.all(checks.map(async ({width,method})=>{
    const jobName=(full?'android / ':'')+`authenticated-emulator (${width}, ${method})`;
    const archiveName=`v3-android-auth-${width}-${method}`;
    const candidates=jobs.filter(job=>job.name===jobName&&job.run_attempt===run.run_attempt);
    const uploads=artifacts.filter(artifact=>artifact.name===archiveName);
    assert.equal(candidates.length,1,'expected exactly one current proof producer for '+jobName);
    assert.equal(uploads.length,1,'expected exactly one archive for '+jobName);
    const job=candidates[0],artifact=uploads[0];
    const [log,bytes]=await Promise.all([read.logs(job.id),read.archive(artifact.id)]);
    return verifyNativeScopeArtifact({candidate,repository,branch,width,method,run,job,artifact,log,bytes});
  }));
  // Pilot transport must not satisfy the optional-feature fallback obligation.
  const fallbackBackPromise=full?Promise.all(backFallbackProducers.map(async descriptor=>{
    const matches=jobs.filter(job=>job.run_attempt===run.run_attempt&&exactBackJob(descriptor,job.name));
    const uploads=artifacts.filter(artifact=>artifact.name===descriptor.artifact);
    assert.equal(matches.length,1,'expected one current Android Back producer');
    assert.equal(uploads.length,1,'expected one current Android Back archive');
    const job=matches[0],artifact=uploads[0];
    const [log,bytes]=await Promise.all([read.logs(job.id),read.archive(artifact.id)]);
    return verifyBackArtifact({descriptor,candidate,repository,branch,run,job,artifact,log,bytes});
  })):undefined;
  const pendingContactPromise=full?Promise.all([320,390].map(async width=>{
    const source=pendingContactSource({width,inFinal:true});
    const matches=jobs.filter(job=>job.run_attempt===run.run_attempt&&job.name===source.job);
    const uploads=artifacts.filter(artifact=>artifact.name===source.artifact);
    assert.equal(matches.length,1,'expected one current Native ContactInfo producer');
    assert.equal(uploads.length,1,'expected one current Native ContactInfo archive');
    const job=matches[0],artifact=uploads[0];
    const [log,bytes]=await Promise.all([read.logs(job.id),read.archive(artifact.id)]);
    return verifyPendingContactArtifact({candidate,repository,branch,width,run,job,artifact,log,bytes});
  })):undefined;
  const [backProofs,pendingContact]=await Promise.all([fallbackBackPromise,pendingContactPromise]);
  let pendingNative;
  if(full){
    pendingNative=[];
    const required=pendingNativeProducers();
    for(let i=0;i<required.length;i+=3){
      pendingNative.push(...await Promise.all(required.slice(i,i+3).map(async source=>{
        const matches=jobs.filter(job=>job.name===source.job&&job.run_attempt===run.run_attempt);
        const uploads=artifacts.filter(artifact=>artifact.name===source.artifact);
        assert.equal(matches.length,1,'expected one current Native pending producer');
        assert.equal(uploads.length,1,'expected one current Native pending archive');
        const [job]=matches,[artifact]=uploads;
        const [log,bytes]=await Promise.all([read.logs(job.id),read.archive(artifact.id)]);
        return verifyPendingNativeArtifact({candidate,repository,branch,key:source.key,run,job,artifact,log,bytes});
      })));
    }
  }
  const languageNative=full?await Promise.all(nativeLanguageSources().map(async source=>{
    const candidates=jobs.filter(job=>job.name===source.job&&job.run_attempt===run.run_attempt);
    const uploads=artifacts.filter(artifact=>artifact.name===source.artifact);
    assert.equal(candidates.length,1,'expected one exact current Native language producer');
    assert.equal(uploads.length,1,'expected one exact current Native language archive');
    const [job]=candidates,[artifact]=uploads;
    const [log,bytes]=await Promise.all([read.logs(job.id),read.archive(artifact.id)]);
    return verifyNativeLanguageArtifact({candidate,repository,branch,width:source.width,finalRunId:run.id,
      finalRunAttempt:run.run_attempt,run,job,artifact,log,bytes});
  })):undefined;
  const fallbackBack=backProofs?{
    mode,candidate,protectedCase:backFallbackCase,decision:'existing-authorized-backhandler',
    completeCase:false,featureClaim:false,bounded:backProofs,
  }:undefined;
  const output=process.env.QA_SCOPE_NATIVE_OUTPUT;
  assert.ok(output?.endsWith('/v3-native-verified.json'));
  writeFileSync(output,JSON.stringify({mode,candidate,protectedCase:'UI-T06-05',completeCase:false,bounded,
    ...(fallbackBack?{fallbackBack}:{}),...(pendingContact?{pendingContact}:{}),...(pendingNative?{pendingNative}:{}),...(languageNative?{languageNative}:{}),
  },null,2));
  console.log(`Verified ${bounded.length} exact Android scope producers and ${bounded.reduce((n,x)=>n+x.screenshots.length,0)} required screenshot hashes (${mode}); no complete case claim.`);
}
main().catch(error=>{
  console.error('Scoped Android evidence could not be verified ('+(error.code??error.name)+').');
  process.exitCode=1;
});

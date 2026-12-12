import assert from 'node:assert/strict';
import {writeFileSync} from 'node:fs';
import {actionsEvidenceReader} from './evidence-github-read.mjs';
import {verifyWebArtifact} from './evidence-web-artifact.mjs';
import {currentPendingWebProducers,recordPendingOrdinaryWeb} from './evidence-pending-web.mjs';
import {pendingTrustedVoice,verifyPendingTrustedVoiceArtifact} from './evidence-pending-trusted-voice.mjs';
import {calendarLanguageWebLanes,findDedicatedLanguageWebProducers,recordLanguageWeb} from './evidence-language-web.mjs';

const repository='ahmedmohameda7222-ship-it/Madrasty-el-arabia';
const pilotBranch='feat/native-ui-v3-implementation-2026-12-12';
const pilotLanes=['guardian-scope-chromium','guardian-scope-webkit','teacher-scope-webkit'];
const knownPilot={runId:'48948590073',candidate:'ba656fdcb7f61dad81dbfca6d329b3cad468dc14'};

async function main(){
  assert.equal(process.env.GITHUB_ACTIONS,'true');
  assert.equal(process.env.RUNNER_ENVIRONMENT,'github-hosted');
  assert.equal(process.env.GITHUB_REPOSITORY,repository);
  assert.match(process.env.GITHUB_SHA,/^[a-f0-9]{40}$/);
  const mode=process.env.QA_SCOPE_WEB_MODE;
  const full=mode==='current-full';
  assert.ok(full||mode==='transport-pilot','unknown Scope evidence mode');
  const {runId,candidate}=full?{runId:process.env.GITHUB_RUN_ID,candidate:process.env.GITHUB_SHA}:knownPilot;
  const lanes=full?[...pilotLanes,'teacher-scope-chromium','guided-scope-chromium','guided-scope-webkit']:pilotLanes;
  const branch=full?process.env.GITHUB_REF_NAME:pilotBranch;
  assert.match(branch,/^[a-zA-Z0-9][a-zA-Z0-9_./-]{0,159}$/);
  const read=actionsEvidenceReader({repository,token:process.env.GITHUB_TOKEN});
  const [run,jobs,artifacts]=await Promise.all([read.run(runId),read.jobs(runId),read.artifacts(runId)]);
  assert.equal(run.path,full?'.github/workflows/ci-v3-final.yml':'.github/workflows/ci-v3-web.yml');
  assert.equal(run.head_sha,candidate);
  const prefix=full?'web / browser (':'browser (';
  const bounded=await Promise.all(lanes.map(async lane=>{
    const candidates=jobs.filter(job=>job.name.startsWith(prefix+lane+', ')&&job.run_attempt===run.run_attempt);
    const uploads=artifacts.filter(artifact=>artifact.name==='v3-web-'+lane);
    assert.equal(candidates.length,1,'expected exactly one current proof producer for '+lane);
    assert.equal(uploads.length,1,'expected exactly one archive for '+lane);
    const job=candidates[0],artifact=uploads[0];
    const [log,bytes]=await Promise.all([read.logs(job.id),read.archive(artifact.id)]);
    return verifyWebArtifact({candidate,repository,branch,lane,run,job,artifact,log,bytes});
  }));
  let pendingOrdinaryWeb,pendingTrusted,languageWeb;
  if(full){
    const pending=currentPendingWebProducers({run,jobs,artifacts});
    const rows=[];
    for(let i=0;i<pending.length;i+=4){
      rows.push(...await Promise.all(pending.slice(i,i+4).map(async ({lane,job,artifact})=>{
        const [log,bytes]=await Promise.all([read.logs(job.id),read.archive(artifact.id)]);
        return verifyWebArtifact({candidate,repository,branch,lane,run,job,artifact,log,bytes});
      })));
    }
    pendingOrdinaryWeb=recordPendingOrdinaryWeb({candidate,runId:run.id,runAttempt:run.run_attempt,rows});
    const language=findDedicatedLanguageWebProducers({run,jobs,artifacts});
    const dedicated=[];
    for(let i=0;i<language.length;i+=3){
      dedicated.push(...await Promise.all(language.slice(i,i+3).map(async ({lane,job,artifact})=>{
        const [log,bytes]=await Promise.all([read.logs(job.id),read.archive(artifact.id)]);
        return verifyWebArtifact({candidate,repository,branch,lane,run,job,artifact,log,bytes});
      })));
    }
    const calendar=rows.filter(row=>calendarLanguageWebLanes.includes(row.lane));
    languageWeb=recordLanguageWeb({candidate,runId:run.id,runAttempt:run.run_attempt,dedicated,calendar});

    pendingTrusted=[];
    for(let i=0;i<pendingTrustedVoice.length;i+=3){
      pendingTrusted.push(...await Promise.all(pendingTrustedVoice.slice(i,i+3).map(async descriptor=>{
        const matches=jobs.filter(job=>job.name==='web / '+descriptor.job&&job.run_attempt===run.run_attempt);
        const uploads=artifacts.filter(artifact=>artifact.name===descriptor.artifact);
        assert.equal(matches.length,1,'expected one current trusted voice producer');
        assert.equal(uploads.length,1,'expected one current trusted voice archive');
        const [job]=matches,[artifact]=uploads;
        const [log,bytes]=await Promise.all([read.logs(job.id),read.archive(artifact.id)]);
        return verifyPendingTrustedVoiceArtifact({candidate,repository,branch,descriptor,run,job,artifact,log,bytes});
      })));
    }
  }
  const output=process.env.QA_SCOPE_WEB_OUTPUT;
  assert.ok(output?.endsWith('/v3-web-verified.json'));
  writeFileSync(output,JSON.stringify({mode,candidate,protectedCase:'UI-T06-05',completeCase:false,bounded,pendingOrdinaryWeb,pendingTrusted,languageWeb},null,2));
  if(pendingOrdinaryWeb)console.log(`Verified ${pendingOrdinaryWeb.rows.length} ordinary Web and ${pendingTrusted.length} trusted voice pending exit archives; compiled and Android proofs remain separate.`);
  console.log(`Verified ${bounded.length} exact Web scope producers and ${bounded.reduce((n,x)=>n+x.requiredPngs,0)} required screenshot hashes (${mode}); no complete case claim.`);
}
main().catch(error=>{
  // Do not surface signed download URLs, credentials or arbitrary log bodies.
  console.error('Scoped Web evidence could not be verified ('+(error.code??error.name)+').');
  process.exitCode=1;
});

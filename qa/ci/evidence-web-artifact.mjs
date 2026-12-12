import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {artifactIdFromUploadLog,verifyActionsArtifact} from './evidence-provenance.mjs';
import {readBoundedEvidenceEntry} from './evidence-archive.mjs';
import {verifyWebEvidencePayload} from './evidence-web-payload.mjs';
import {getWebLane} from './web-selection.mjs';

const lock=JSON.parse(readFileSync(new URL('./web-selection-lock.json',import.meta.url),'utf8'));

// The caller obtains the job/run/artifact objects and bytes from the verified
// repository source. Private no-artifact lanes cannot be substituted here.
export function verifyWebArtifact({candidate,repository,branch,lane,run,job,artifact,log,bytes}){
  const expected=getWebLane(lane);
  assert.equal(expected.artifacts,true,'private lane cannot use a Web evidence archive');
  const uploadStep='Run actions/upload-artifact@v4';
  const suffix=[lane,expected.project,expected.engine,'true'].join(', ');
  const name='browser ('+suffix+')';
  const sourceJob=job.name===name?name:'web / '+name;
  assert.equal(job.name,sourceJob,'wrong exact Web producer name');
  const source={workflow:sourceJob===name?'.github/workflows/ci-v3-web.yml':'.github/workflows/ci-v3-final.yml',
    job:sourceJob,uploadStep,artifact:'v3-web-'+lane};
  const upload=job.steps.find(step=>step.name===uploadStep);
  assert.ok(upload,'no bounded Web upload step');
  const producerArtifactId=artifactIdFromUploadLog({log,step:upload,artifactName:source.artifact,byteCount:artifact.size_in_bytes});
  const proof=verifyActionsArtifact({candidate,repository,branch,source,run,job,artifact,bytes,producerArtifactId});
  const payload=JSON.parse(readBoundedEvidenceEntry(bytes,'v3-web-output/'+lane+'/evidence.json',128*1024));
  return Object.freeze({...verifyWebEvidencePayload({
    payload,proof,readPng:path=>readBoundedEvidenceEntry(bytes,path,12*1024*1024),
    locked:{lane,engine:expected.engine,project:expected.project,
      requiredCount:expected.specs.reduce((sum,spec)=>sum+spec.expected,0),
      requiredPngs:expected.specs.flatMap(spec=>spec.requiredPngs??[]),
      selectionDigests:lock[lane]},
  }),runId:proof.runId,runAttempt:proof.runAttempt,jobId:proof.jobId,artifactId:proof.artifactId});
}

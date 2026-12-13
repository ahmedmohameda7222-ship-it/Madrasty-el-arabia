import assert from 'node:assert/strict';
import {readBoundedEvidenceEntry} from './evidence-archive.mjs';
import {verifyWebArtifact} from './evidence-web-artifact.mjs';

const final='.github/workflows/ci-v3-final.yml',pilot='.github/workflows/ci-v3-web.yml';
const caseId='UI-T02-02';
const profiles=[['ios','webkit'],['android','chromium'],['web','chromium']];
export const staffCancelWebSources=()=>profiles.map(([profile,engine])=>({
  key:'web-'+profile,profile,engine,lane:'staff-cancel-geometry-'+profile,
  artifact:'v3-web-staff-cancel-geometry-'+profile,
  job:'browser (staff-cancel-geometry-'+profile+', '+engine+', '+engine+', true)',
  caseId,scope:'actual-staff-create-cancel-bounds-and-no-authoritative-write',
}));

export function verifyStaffCancelWebGeometry(bytes,profile){
  assert.ok(Buffer.isBuffer(bytes)&&bytes.length>0&&bytes.length<=4096,'invalid Staff Cancel geometry bytes');
  const value=JSON.parse(bytes.toString('utf8'));
  assert.deepEqual(Object.keys(value).sort(),['cancel','fixture','gap','pristineReopen','profile','stage','submit','unchanged','writeCount']);
  assert.equal(value.profile,profile);
  assert.equal(value.fixture,'isolated-authorized-admin-staff');
  assert.equal(value.stage,'verified');
  assert.equal(value.writeCount,0);
  assert.equal(value.unchanged,true);
  assert.equal(value.pristineReopen,true);
  const {cancel:a,submit:b}=value;
  for(const bounds of [a,b]){
    assert.deepEqual(Object.keys(bounds).sort(),['height','width','x','y']);
    assert.ok(Object.values(bounds).every(x=>Number.isFinite(x)&&Math.abs(x)<=10000));
    assert.ok(bounds.width>0&&bounds.height>=48,'Staff action hit height is under 48');
  }
  const gap=Math.hypot(Math.max(0,b.x-(a.x+a.width),a.x-(b.x+b.width)),Math.max(0,b.y-(a.y+a.height),a.y-(b.y+b.height)));
  assert.ok(gap>=12&&Math.abs(gap-value.gap)<0.001,'Staff actions are overlapping or less than 12 apart');
  return Object.freeze({cancelHeight:a.height,submitHeight:b.height,minimumGap:gap});
}

export function verifyStaffCancelWebArtifact({key,candidate,repository,branch,run,job,artifact,log,bytes}){
  const source=staffCancelWebSources().find(x=>x.key===key);
  assert.ok(source,'unknown Staff Cancel browser');
  const full=run.path===final;
  assert.ok(full?(run.event==='workflow_dispatch'||(run.event==='push'&&run.head_commit?.message==='V3_FULL_ACCEPTANCE')):
    (run.path===pilot&&run.event==='push'&&(run.head_commit?.message==='V3_STAFF_CANCEL_GEOMETRY_PILOT'||(branch==='qa/native-ui-v3-acceptance-closure'&&run.head_commit?.message==='V3_WEB_TEACHER_AND_STAFF_CANDIDATE'))),'unexpected Staff Cancel browser launch');
  assert.equal(job.name,(full?'web / ':'')+source.job);
  const payload=verifyWebArtifact({candidate,repository,branch,lane:source.lane,run,job,artifact,log,bytes});
  const geometry=verifyStaffCancelWebGeometry(readBoundedEvidenceEntry(bytes,'qa-artifacts/ui-manifests/staff-cancel-'+source.profile+'.json',4096),source.profile);
  return Object.freeze({...payload,caseId,key,scope:source.scope,geometry,observationOnly:true});
}

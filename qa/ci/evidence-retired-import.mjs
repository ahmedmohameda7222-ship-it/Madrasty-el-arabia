import assert from 'node:assert/strict';
import {readBoundedEvidenceEntry} from './evidence-archive.mjs';

// This is replacement evidence for an owner-retired feature, not a replay of
// the historical mapping, commit, receipt, checkbox, or import-resume UI.
export const retiredImportNativeMarker='Verified owner-retired Native import route, unchanged private job, zero import/family/invitation writes; previous edit/picker witness not applicable.';
export const retiredImportNativeStages=['admin-retired-import-directory','admin-retired-import-options'];
export const retiredImportWebStages=['redirect','family-options','teacher-denied'];
export function verifyRetiredImportNativeManifest(source,candidate,value,images){
  assert.match(candidate,/^[a-f0-9]{40}$/);
  assert.deepEqual(images.map(image=>image.path),retiredImportNativeStages.map(stage=>'qa-artifacts/native-account/'+stage+'.png'));
  assert.equal(new Set(images.map(image=>image.sha256)).size,2,'Retirement requires distinct actual directory and options images');
  assert.deepEqual(value,{candidate,method:source.method,status:'owner-retired',replacement:'authorized-legacy-redirect',
    widthDp:source.width,authorityReads:[200,200],writeAttempts:0,unexpectedImportReads:0,
    shots:images.map(({path,sha256})=>({path,sha256}))});
}
export function readRetiredImportNativeManifest(source,candidate,bytes,images){
  verifyRetiredImportNativeManifest(source,candidate,JSON.parse(readBoundedEvidenceEntry(bytes,'qa-artifacts/native-account/owner-retired-import.json',8192)),images);
}


export function verifyRetiredImportWebManifest(source,candidate,locale,value,images){
  assert.match(candidate,/^[a-f0-9]{40}$/);
  assert.ok(['de','ar'].includes(locale));
  assert.deepEqual(images.map(image=>image.path),retiredImportWebStages.map(stage=>'qa-artifacts/ui-after/'+source.lane+'-'+locale+'-'+stage+'.png'));
  assert.equal(new Set(images.map(image=>image.sha256)).size,3);
  assert.deepEqual(value,{candidate,locale,status:'owner-retired',replacement:'authorized-legacy-redirect',
    authorityReads:[200,200],writeAttempts:0,unexpectedImportReads:0,teacherStatus:404,
    shots:images.map(({path,sha256})=>({path,sha256}))});
}

export function readRetiredImportWebManifests(source,candidate,bytes,images){
  for(const [index,locale] of ['de','ar'].entries()){
    const manifest='qa-artifacts/ui-manifests/'+source.lane+'-'+locale+'.json';
    verifyRetiredImportWebManifest(source,candidate,locale,JSON.parse(readBoundedEvidenceEntry(bytes,manifest,8192)),images.slice(index*3,index*3+3));
  }
}

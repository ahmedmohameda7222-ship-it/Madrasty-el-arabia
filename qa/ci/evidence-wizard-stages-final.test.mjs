import assert from 'node:assert/strict';
import test from 'node:test';
import {exactWizardWitness,exactNativeRevisedIssueWitness,wizardSources,nativeWizardMarkers} from './evidence-wizard-stages-final.mjs';

test('F14 enumerates every applicable approved existing wizard producer exactly once',()=>{
  const rows=wizardSources();
  assert.equal(rows.length,15);
  assert.equal(new Set(rows.map(row=>row.key)).size,15);
  assert.deepEqual(rows.filter(row=>row.kind==='web').map(row=>[row.owner,row.profile,row.screenshots.length]),[
    ...['family','import-retired','invoice'].flatMap((owner,index)=>['ios','android','web'].map(profile=>[owner,profile,[1,6,5][index]])),
  ]);
  assert.deepEqual(rows.filter(row=>row.kind==='native').map(row=>[row.owner,row.width]),[
    ['family',390],['import-retired-resume',390],['import-retired-commit',390],['invoice-edit-issue',390],['invoice-issue',320],['invoice-issue',390],
  ]);
});

test('Import history or an edited preview alone does not qualify as exact current signed F14 commit',()=>{
  const source={kind:'web',owner:'import',profile:'ios',sidecar:'historical-only',screenshots:['legacy-mapping.png','legacy-review.png','legacy-receipt.png']};
  const screenshots=source.screenshots.map((path,i)=>({path,sha256:String(i).repeat(64)}));
  const witness={caseId:'UI-T06-06',owner:'WF-068',adapter:'ios',fixture:'signed-isolated-revised-guardian-mapping',
    stages:[2,3,2,3,3,2,3,4,4],total:4,priorColumn:6,revisedColumn:9,uploads:1,mappingWrites:3,
    preConfirmCommitWrites:0,commitWrites:1,commitStatus:200,revisionAdvanced:true,restoredReview:true,
    exactReviewedRevision:true,receiptCounts:[1,1,1],signedReceiptReadback:true,reloadedReceipt:true,
    otherObservedSchoolWrites:0,screenshots};
  exactWizardWitness(source,witness,screenshots);
  for(const changed of [{commitWrites:0},{commitStatus:201},{exactReviewedRevision:false},{preConfirmCommitWrites:1},
    {reloadedReceipt:false},{receiptCounts:[2,1,1]},{screenshots:screenshots.slice().reverse()}]){
    assert.throws(()=>exactWizardWitness(source,{...witness,...changed},screenshots));
  }
});

test('Invoice must issue only the authorized revised 46.23 after confirmation, not original 45 or duplicated locale',()=>{
  const source=wizardSources().find(row=>row.lane==='invoice-preview-edit-web');
  const screenshots=source.screenshots.map((path,i)=>({path,sha256:String(i).repeat(64)}));
  const before={previewAmounts:[4500,4623],heldPriorHidden:true,heldConfirmationDisabled:true,
    exactSameScope:true,exactSameUnit:true,periodRetained:true,uniquePreviews:true,preConfirmIssueWrites:0};
  const de={locale:'de',...before,issueWrites:0};
  const ar={locale:'ar',...before,issueWrites:1,batchStatus:201,issuedCount:1,
    exactRevisedPreview:true,signedAdminAndPayerInvoice:true,confirmedInvoiceRoute:true,
    amountMinor:4623,balanceMinor:4623,currency:'EUR',paymentReceiptCount:0,otherWrites:0};
  const witness={caseId:'UI-T06-06',owner:'WF-038',adapter:'web',fixture:'signed-isolated-custom-monthly-exact-edit',
    observations:[de,ar],screenshots};
  exactWizardWitness(source,witness,screenshots);
  for(const changed of [{amountMinor:4500},{issueWrites:0},{issuedCount:2},{signedAdminAndPayerInvoice:false},{paymentReceiptCount:1}]){
    assert.throws(()=>exactWizardWitness(source,{...witness,observations:[de,{...ar,...changed}]},screenshots));
  }
  assert.throws(()=>exactWizardWitness(source,{...witness,observations:[{...de,issueWrites:1},ar]},screenshots));
});

test('Native named import authority marker must be on the successful instrument step after the exact method starts',()=>{
  const row=wizardSources().find(row=>row.owner==='import-retired-commit');
  const job={steps:[{name:'Verify the exact authenticated emulator method',status:'completed',conclusion:'success',
    started_at:'2026-12-12T10:00:00Z',completed_at:'2026-12-12T10:01:00Z'}]};
  const lines=[
    'Verified native HTTPS configuration and 390dp viewport; running real Android Auth and Compose tests',
    'Verified private native fixture; starting exact Android method '+row.method,
    row.marker,
    'Verified 1/1 selected real authenticated Android journeys',
  ];
  const logs=(observed)=>observed.map((line,i)=>'2026-12-12T10:00:0'+i+'Z '+line).join('\n');
  nativeWizardMarkers(job,logs(lines),row);
  assert.throws(()=>nativeWizardMarkers(job,logs(lines.filter(line=>line!==row.marker))+'\n2026-12-12T10:02:01Z '+row.marker,row));
  assert.throws(()=>nativeWizardMarkers(job,logs([lines[0],lines[2],lines[1],lines[3]]),row));
});

test('Native revised 46.23 issue needs the A390 candidate bound, actual approval and four archived crops, not original 45',()=>{
  const row=wizardSources().find(row=>row.owner==='invoice-edit-issue');
  const candidate='b'.repeat(40);
  const screenshots=row.screenshots.map((path,i)=>({path,sha256:String(i===1?0:i).repeat(64)}));
  const witness={caseId:'UI-T06-06',owner:'AK-046',candidate,widthDp:390,previewStatuses:[201,201],batchStatuses:[201],batchAttempts:1,
    explicitApprovalBeforeBatch:true,authoritativeAmountMinor:4623,authorizedInvoiceCount:1,currency:'EUR',callerRestored:true,screenshots};
  exactNativeRevisedIssueWitness(row,candidate,witness,screenshots);
  for(const changed of [{candidate:'a'.repeat(40)},{widthDp:320},{explicitApprovalBeforeBatch:false},{batchAttempts:0},{batchAttempts:2},
    {authoritativeAmountMinor:4500},{callerRestored:false},{screenshots:screenshots.slice(0,3)},{screenshots:screenshots.slice().reverse()}]){
    assert.throws(()=>exactNativeRevisedIssueWitness(row,candidate,{...witness,...changed},screenshots));
  }
  assert.throws(()=>exactNativeRevisedIssueWitness(row,candidate,witness,screenshots.slice(0,3)));
});

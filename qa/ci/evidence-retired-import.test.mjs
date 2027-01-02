import assert from 'node:assert/strict';
import test from 'node:test';
import {retiredImportNativeStages,verifyRetiredImportNativeManifest,retiredImportWebStages,verifyRetiredImportWebManifest} from './evidence-retired-import.mjs';

test('retired Native evidence must be same candidate, actual method, exact new paths and unchanged job with no UI writes/reads',()=>{
 const source={method:'nativeRetiredImport',width:390},candidate='f'.repeat(40);
 const shots=retiredImportNativeStages.map((stage,i)=>({path:'qa-artifacts/native-account/'+stage+'.png',sha256:String(i+1).repeat(64)}));
 const value={candidate,method:source.method,status:'owner-retired',replacement:'authorized-legacy-redirect',widthDp:390,
  authorityReads:[200,200],writeAttempts:0,unexpectedImportReads:0,shots};
 verifyRetiredImportNativeManifest(source,candidate,value,shots);
 for(const wrong of [{candidate:'a'.repeat(40)},{method:'unrelated'},{status:'passed'},{writeAttempts:1},{unexpectedImportReads:1},{authorityReads:[200,404]},{shots:shots.slice().reverse()}]){
   assert.throws(()=>verifyRetiredImportNativeManifest(source,candidate,{...value,...wrong},shots));
 }
 assert.throws(()=>verifyRetiredImportNativeManifest(source,candidate,value,[shots[0],{...shots[1],sha256:shots[0].sha256}]));
});


test('current web proof refuses historical or incomplete retirement, wrong role denial and mismatched screenshot hashes',()=>{
 const source={lane:'family-import-retired-ios'},candidate='f'.repeat(40),locale='de';
 const shots=retiredImportWebStages.map((stage,i)=>({path:'qa-artifacts/ui-after/'+source.lane+'-'+locale+'-'+stage+'.png',sha256:String(i+1).repeat(64)}));
 const value={candidate,locale,status:'owner-retired',replacement:'authorized-legacy-redirect',authorityReads:[200,200],
  writeAttempts:0,unexpectedImportReads:0,teacherStatus:404,shots};
 verifyRetiredImportWebManifest(source,candidate,locale,value,shots);
 for(const wrong of [{candidate:'a'.repeat(40)},{locale:'ar'},{status:'passed'},{teacherStatus:200},{writeAttempts:1},{unexpectedImportReads:1},{authorityReads:[200,404]},{shots:shots.slice().reverse()}]){
   assert.throws(()=>verifyRetiredImportWebManifest(source,candidate,locale,{...value,...wrong},shots));
 }
});

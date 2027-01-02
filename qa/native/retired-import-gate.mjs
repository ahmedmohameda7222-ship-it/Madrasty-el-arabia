import assert from "node:assert/strict";
export const retiredImportMarker="Verified owner-retired Native import route, unchanged private job, zero import/family/invitation writes; previous edit/picker witness not applicable.";
/** The two status reads are explicit instrumentation authority probes, not UI loads. */
export function createRetiredImportGate(){
 let savedImportId,writeAttempts=0,unexpectedImportReads=0;
 const authorityReads=[];
 const domainWrites=/^\/api\/v1\/(school\/(family-imports|families|invitations)(?:[/?]|$)|(?:auth\/)?invitations(?:[/?]|$))/;
 const importPath=/^\/api\/v1\/school\/family-imports(?:[/?]|$)/;
 const statusPath=()=>"/api/v1/school/family-imports/"+savedImportId+"/status";
 const verify=()=>{
  assert.ok(savedImportId,"Retired Import gate must be tied to a real fixture job");
  assert.equal(writeAttempts,0,"Retired Import must not write");
  assert.equal(unexpectedImportReads,0,"Retired Import must not fetch job or preview UI");
  assert.deepEqual(authorityReads,[200,200],"Exactly two explicit test authority reads, no UI import read");
 };
 return {
  bind(id){assert.equal(savedImportId,undefined);assert.match(id??"",/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/);savedImportId=id;},
  beforeForward({method,url}){
   if(!savedImportId)return;
   if(domainWrites.test(url)&&!["GET","HEAD","OPTIONS"].includes(method)){
    writeAttempts++;throw Error("Retired Native Import attempted an application write");
   }
   if(importPath.test(url)&&(method!=="GET"||url!==statusPath())){
    unexpectedImportReads++;throw Error("Retired Native Import attempted to mount or inspect an import job");
   }
  },
  observeStatus({method,url,status}){
   if(savedImportId&&method==="GET"&&url===statusPath())authorityReads.push(status);
  },
  verifyCompleted(){verify();console.log(retiredImportMarker);},
  evidence(){verify();return {authorityReads:[...authorityReads],writeAttempts,unexpectedImportReads};},
 };
}

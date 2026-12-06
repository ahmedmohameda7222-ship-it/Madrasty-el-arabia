import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import {readdirSync,readFileSync,writeFileSync} from "node:fs";
import {join} from "node:path";
import {pathToFileURL} from "node:url";

const columns=["ID","Role","Platform","Route","Action","Expected behavior","API","Actual behavior","Evidence","Severity","Fix status"];
const cell=value=>String(value??"").replace(/[\t\r\n]/g," ");
export function observedAudit(inputs,head){
  assert.match(head,/^[0-9a-f]{40}$/);
  assert.ok(inputs.length,"No route evidence files");
  const rows=[],summary={head,observedRoutes:0,failedRoutes:0,pendingRoutes:0,controls:0,apiResponses:0,personas:[],limitation:"Route and control observations only; no action or mutation acceptance inferred."};
  const seen=new Set();
  for(const {file,report} of inputs){
    assert.equal(report.head,head,"Stale route evidence: "+file);
    assert.match(report.persona,/^(admin|teacher|guardian)$/);
    assert.match(report.locale,/^(ar|de)$/);
    assert.ok(Array.isArray(report.rows)&&Array.isArray(report.pending));
    assert.ok(!seen.has(file),"Repeated route report");seen.add(file);
    summary.personas.push(report.persona+":"+report.locale);
    const platform="Web Chromium (synthetic mobile viewport; not physical PWA)";
    function add(id,route,action,expected,api,actual,evidence,severity,status){
      rows.push([file+":"+id,report.persona,platform,route,action,expected,api,actual,file+"#"+evidence+" @ "+head,severity,status]);
    }
    report.rows.forEach((route,index)=>{
      assert.equal(route.role,report.persona);assert.equal(route.locale,report.locale);
      const prefix="rows["+index+"]",observed=route.outcome==="observed";
      if(observed)summary.observedRoutes++;else summary.failedRoutes++;
      add(index+":route",route.href,"Open destination","Render intended authorized destination; verify action states separately","",route.outcome+"; HTTP "+(route.status??"unknown")+"; final "+(route.finalUrl??"unknown"),prefix,observed?"UNASSESSED":"REVIEW REQUIRED",observed?"READ-ONLY OBSERVED":"OPEN");
      (route.controls??[]).forEach((control,i)=>{
        summary.controls++;
        add(index+":control:"+i,route.href,control.kind+": "+(control.label||"[label not recorded]")+(control.href?" -> "+control.href:""),"Verify intended interaction, permissions, resulting UI and persistence where applicable","NOT MAPPED TO THIS CONTROL",control.disabled?"Rendered disabled; action not executed":"Rendered; action not executed",prefix+".controls["+i+"]","UNASSESSED","OPEN — ACTION UNVERIFIED");
      });
      (route.api??[]).forEach((api,i)=>{
        summary.apiResponses++;
        add(index+":api:"+i,route.href,"Observed network response","Verify request contract, resource scope and resulting behavior separately",api.method+" "+api.path,"Observed HTTP "+api.status,prefix+".api["+i+"]",api.status>=400?"REVIEW REQUIRED":"UNASSESSED","OPEN — CONTRACT AND ACTION NOT INFERRED");
      });
    });
    report.pending.forEach((route,i)=>{
      summary.pendingRoutes++;
      add("pending:"+i,typeof route==="string"?route:route.href,"Open destination","Observe authorized destination","","Not observed", "pending["+i+"]","UNASSESSED","OPEN");
    });
  }
  summary.missingPrimaryPersonas=["admin","teacher","guardian"].filter(role=>!summary.personas.some(value=>value.startsWith(role+":")));
  return {tsv:[columns,...rows].map(row=>row.map(cell).join("\t")).join("\n")+"\n",summary};
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
  const dir=process.argv[2]??"qa-artifacts/readiness";
  const head=process.argv[3]??execFileSync("git",["rev-parse","HEAD"],{encoding:"utf8"}).trim();
  const inputs=readdirSync(dir).filter(file=>/^routes-.*\.json$/.test(file)).sort().map(file=>({file,report:JSON.parse(readFileSync(join(dir,file),"utf8"))}));
  const result=observedAudit(inputs,head);
  writeFileSync(join(dir,"observed-actions.tsv"),result.tsv);
  writeFileSync(join(dir,"observed-summary.json"),JSON.stringify(result.summary,null,2)+"\n");
  console.log(JSON.stringify(result.summary));
}

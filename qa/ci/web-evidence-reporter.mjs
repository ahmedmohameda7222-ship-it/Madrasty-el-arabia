import {writeFileSync} from 'node:fs';
import {digestWebSelection,safeFailureSites} from './web-result.mjs';

// No test names, routes, fixture IDs, request contents, credentials, or stack
// traces are emitted. This remains safe on token-bearing recovery runs.
export default class WebEvidenceReporter{
  total={selected:0,passed:0,failed:0,skipped:0,interrupted:0};
  sites=new Set();
  selected=[];
  passed=[];
  onBegin(_config,suite){
    this.selected=suite.allTests().map(test=>test.titlePath());
    this.total.selected=this.selected.length;
  }
  onTestEnd(_test,result){
    if(result.status==='passed'){this.total.passed++;this.passed.push(_test.titlePath());}
    else if(result.status==='skipped')this.total.skipped++;
    else if(result.status==='interrupted')this.total.interrupted++;
    else{
      this.total.failed++;
      for(const error of result.errors??[])for(const site of safeFailureSites(error?.stack))this.sites.add(site);
    }
  }
  onEnd(result){writeFileSync(process.env.QA_WEB_RESULT_FILE,JSON.stringify({...this.total,status:result.status,selectionDigest:digestWebSelection(this.selected),passDigest:digestWebSelection(this.passed),sites:[...this.sites].slice(0,8)}));}
}

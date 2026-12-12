import {writeFileSync} from 'node:fs';
import {safeFailureSites} from './web-result.mjs';

// No test names, routes, fixture IDs, request contents, credentials, or stack
// traces are emitted. This remains safe on token-bearing recovery runs.
export default class WebEvidenceReporter{
  total={selected:0,passed:0,failed:0,skipped:0,interrupted:0};
  sites=new Set();
  onBegin(_config,suite){this.total.selected=suite.allTests().length;}
  onTestEnd(_test,result){
    if(result.status==='passed')this.total.passed++;
    else if(result.status==='skipped')this.total.skipped++;
    else if(result.status==='interrupted')this.total.interrupted++;
    else{
      this.total.failed++;
      for(const error of result.errors??[])for(const site of safeFailureSites(error?.stack))this.sites.add(site);
    }
  }
  onEnd(result){writeFileSync(process.env.QA_WEB_RESULT_FILE,JSON.stringify({...this.total,status:result.status,sites:[...this.sites].slice(0,8)}));}
}

import {writeFileSync} from 'node:fs';

// No test names, routes, fixture IDs, request contents, credentials, or stack
// traces are emitted. This remains safe on token-bearing recovery runs.
export default class WebEvidenceReporter{
  total={selected:0,passed:0,failed:0,skipped:0,interrupted:0};
  onBegin(_config,suite){this.total.selected=suite.allTests().length;}
  onTestEnd(_test,result){
    if(result.status==='passed')this.total.passed++;
    else if(result.status==='skipped')this.total.skipped++;
    else if(result.status==='interrupted')this.total.interrupted++;
    else this.total.failed++;
  }
  onEnd(result){writeFileSync(process.env.QA_WEB_RESULT_FILE,JSON.stringify({...this.total,status:result.status}));}
}

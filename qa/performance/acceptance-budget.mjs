// Nearest-rank percentile. Never infer a pass from incomplete measurements.
export function assessLatency(samples, budgetMs, failures=0){
  if(!Number.isFinite(budgetMs)||budgetMs<=0)throw new TypeError("Invalid latency budget");
  if(!Number.isInteger(failures)||failures<0)throw new TypeError("Invalid failure count");
  const valid=samples.every(value=>typeof value==="number"&&Number.isFinite(value)&&value>=0);
  const p95=valid&&samples.length>0?[...samples].sort((a,b)=>a-b)[Math.ceil(samples.length*.95)-1]:null;
  return {count:samples.length,failures,budgetMs,p95,pass:valid&&samples.length>=20&&failures===0&&p95<=budgetMs};
}

// A passing process alone does not establish repeated functional acceptance.
// Check the actual Playwright JSON results, including skipped and retried tests.
export function assessJourneyReport(report,required=20){
  if(![5,20].includes(required))throw new TypeError('Expected five shard or twenty full repetitions');
  const specs=suites=>Array.isArray(suites)?suites.flatMap(suite=>[
    ...(Array.isArray(suite.specs)?suite.specs:[]),...specs(suite.suites)
  ]):[];
  const entries=specs(report?.suites);
  const tests=entries.flatMap(spec=>Array.isArray(spec.tests)?spec.tests:[]);
  const passed=tests.filter(test=>test.expectedStatus==="passed"&&test.status==="expected"&&
    test.results?.length===1&&test.results[0].status==="passed"&&test.results[0].retry===0).length;
  const stats=report?.stats;
  return {required,count:tests.length,passed,pass:entries.length===1&&tests.length===required&&passed===required&&
    stats?.expected===required&&stats.unexpected===0&&stats.flaky===0&&stats.skipped===0};
}

export function checkWebResult(result){
  const counts=['selected','passed','failed','skipped','interrupted'];
  if(!result||!counts.every(key=>Number.isSafeInteger(result[key])&&result[key]>=0)||result.status!=='passed'||result.selected<1||result.passed!==result.selected||result.failed!==0||result.skipped!==0||result.interrupted!==0){
    const summary=result?Object.fromEntries(counts.map(key=>[key,result[key]])):null;
    throw new Error('V3 web selection did not execute and pass every selected test: '+JSON.stringify(summary));
  }
  return result;
}

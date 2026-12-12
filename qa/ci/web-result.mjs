export function safeFailureSites(stack){
  if(typeof stack!=='string')return [];
  return [...new Set(stack.match(/\b[a-z0-9-]+[.]spec[.]ts:\d{1,5}:\d{1,3}\b/gi)??[])].slice(0,8);
}

export function checkWebResult(result,expected){
  const counts=['selected','passed','failed','skipped','interrupted'];
  if(!result||!counts.every(key=>Number.isSafeInteger(result[key])&&result[key]>=0)||result.status!=='passed'||result.selected<1||(expected!==undefined&&result.selected!==expected)||result.passed!==result.selected||result.failed!==0||result.skipped!==0||result.interrupted!==0){
    const summary=result?Object.fromEntries(counts.map(key=>[key,result[key]])):null;
    const sites=Array.isArray(result?.sites)?safeFailureSites(result.sites.join("\n")):[];
    throw new Error('V3 web selection did not execute and pass every selected test: '+JSON.stringify(summary)+(expected===undefined?"":"; required count="+expected)+(sites.length?' at '+sites.join(', '):''));
  }
  return result;
}

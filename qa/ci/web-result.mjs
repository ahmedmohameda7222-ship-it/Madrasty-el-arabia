import {createHash} from "node:crypto";

export function safeFailureSites(stack){
  if(typeof stack!=='string')return [];
  return [...new Set(stack.match(/\b[a-z0-9-]+[.]spec[.]ts:\d{1,5}:\d{1,3}\b/gi)??[])].slice(0,8);
}

export function digestWebSelection(paths){
  const keys=paths.map(path=>JSON.stringify(path));
  if(new Set(keys).size!==keys.length)throw new Error('Duplicate test identity in V3 browser evidence');
  return createHash('sha256').update(JSON.stringify(keys.sort())).digest('hex');
}

export function checkWebResult(result,expected,requiredDigest){
  const counts=['selected','passed','failed','skipped','interrupted'];
  if(!result||!counts.every(key=>Number.isSafeInteger(result[key])&&result[key]>=0)||result.status!=='passed'||result.selected<1||(expected!==undefined&&result.selected!==expected)||(requiredDigest!==undefined&&(result.selectionDigest!==requiredDigest||result.passDigest!==requiredDigest))||result.passed!==result.selected||result.failed!==0||result.skipped!==0||result.interrupted!==0){
    const summary=result?Object.fromEntries(counts.map(key=>[key,result[key]])):null;
    const sites=Array.isArray(result?.sites)?safeFailureSites(result.sites.join("\n")):[];
    throw new Error('V3 web selection did not execute and pass every selected test: '+JSON.stringify(summary)+(expected===undefined?"":"; required count="+expected)+(requiredDigest===undefined?"":"; required selection mismatch="+(result?.selectionDigest!==requiredDigest||result?.passDigest!==requiredDigest))+(sites.length?' at '+sites.join(', '):''));
  }
  return result;
}

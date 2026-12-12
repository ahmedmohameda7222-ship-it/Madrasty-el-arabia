import {assessLatency} from "./acceptance-budget.mjs";

const meta=["profile","platform","locale","theme","width","height","os","browserVersion",
  "revisionClass","records","latencyProfile","fixtureShape","powerProfile"];
const finite=(value,min=0)=>Number.isFinite(value)&&value>=min;
const rank=(values,percent)=>[...values].sort((a,b)=>a-b)[Math.ceil(values.length*percent)-1];

function score(run){
  const valid=run.warmups===3&&finite(run.refreshIntervalMs,1)&&Array.isArray(run.samples)&&run.samples.length>=20&&run.samples.every(row=>
    finite(row.feedbackMs)&&finite(row.anchorShiftPx)&&typeof row.focusKept==="boolean"&&typeof row.visibleStall==="boolean"&&
    ["addedRequests","duplicateReads","writes"].every(k=>Number.isSafeInteger(row[k])&&row[k]>=0)&&
    Array.isArray(row.frameGapsMs)&&row.frameGapsMs.length>=2&&row.frameGapsMs.every(gap=>finite(gap,1)));
  if(!valid)return null;
  const feedback=run.samples.map(row=>row.feedbackMs);
  const sampling=run.samples.flatMap(row=>row.frameGapsMs);
  // A ~one-frame rounding band is never used to excuse missed accessible
  // focus, anchor movement, accidental requests or a visible persistent stall.
  const intervals=sampling.map(ms=>Math.max(1,Math.round(ms/run.refreshIntervalMs)));
  const totalFrames=intervals.reduce((sum,value)=>sum+value,0);
  const missedFrames=totalFrames-intervals.length;
  const integrity=run.samples.every(row=>row.focusKept&&!row.visibleStall&&row.anchorShiftPx<=1&&
    row.addedRequests===0&&row.duplicateReads===0&&row.writes===0);
  return {samples:run.samples.length,p50Ms:rank(feedback,.50),p95Ms:rank(feedback,.95),frameP95Ms:rank(sampling,.95),
    totalFrames,missedFrames,missedFrameRatio:missedFrames/totalFrames,integrity,feedbackTarget:assessLatency(feedback,100).pass};
}

export function assessFramePairs(pairs,{baseline,candidate}){
  const indeterminate=reason=>({status:"inconclusive",reason,pairs:[]});
  if(!/^[a-f0-9]{40}$/.test(baseline)||! /^[a-f0-9]{40}$/.test(candidate)||baseline===candidate)
    return indeterminate("Two exact distinct revisions required");
  if(!Array.isArray(pairs)||pairs.length!==2)return indeterminate("Two independent pairs required");
  const runs=pairs.flatMap(pair=>[pair.baseline,pair.candidate]);
  if(runs.some(run=>!run||typeof run.id!=="string"||!run.id)||new Set(runs.map(run=>run.id)).size!==4)
    return indeterminate("Four independent complete run identities required");
  const expectedMeta=runs[0].environment;
  if(!expectedMeta||!meta.every(key=>typeof expectedMeta[key]==="string"?!!expectedMeta[key]:finite(expectedMeta[key],1))||
     !runs.every(run=>meta.every(key=>run.environment?.[key]===expectedMeta[key]))||
     !Number.isSafeInteger(expectedMeta.records)||expectedMeta.revisionClass!=="production")
    return indeterminate("Unlike or incomplete environment/fixture");
  if(!runs.every(run=>finite(run.refreshIntervalMs,1))||
    Math.max(...runs.map(run=>run.refreshIntervalMs))/Math.min(...runs.map(run=>run.refreshIntervalMs))>1.05)
    return indeterminate("Unmatched calibrated refresh intervals");
  const reports=[];
  for(const entry of pairs){
    if(entry.baseline.role!=="baseline"||entry.baseline.sha!==baseline||entry.candidate.role!=="candidate"||entry.candidate.sha!==candidate)
      return indeterminate("Run pairing does not match the pinned revisions");
    const a=score(entry.baseline),b=score(entry.candidate);
    if(!a||!b)return indeterminate("Missing warmups, raw frames or measured interactions");
    const limit=Math.max(a.p95Ms*.10,entry.baseline.refreshIntervalMs);
    reports.push({baseline:a,candidate:b,latencyDeltaMs:b.p95Ms-a.p95Ms,latencyRegression:b.p95Ms-a.p95Ms>limit,
      missedFrameDelta:b.missedFrameRatio-a.missedFrameRatio,frameRegression:b.missedFrameRatio-a.missedFrameRatio>.02});
  }
  if(reports.some(pair=>!pair.candidate.integrity||!pair.candidate.feedbackTarget))
    return {status:"fail",reason:"Candidate misses local feedback, focus, scroll anchor or no-extra-request representative contract",pairs:reports};
  if(reports.every(pair=>pair.latencyRegression)||reports.every(pair=>pair.frameRegression))
    return {status:"fail",reason:"Repeated candidate regression beyond the CR-10 threshold",pairs:reports};
  if(reports.some(pair=>pair.latencyRegression||pair.frameRegression))
    return {status:"inconclusive",reason:"Regression not reproduced consistently; do not claim a pass",pairs:reports};
  return {status:"pass",reason:"Both like-for-like measured pairs meet the lab contract",pairs:reports};
}

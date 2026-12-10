// Nearest-rank percentile. Never infer a pass from incomplete measurements.
export function assessLatency(samples, budgetMs, failures=0){
  if(!Number.isFinite(budgetMs)||budgetMs<=0)throw new TypeError("Invalid latency budget");
  if(!Number.isInteger(failures)||failures<0)throw new TypeError("Invalid failure count");
  const valid=samples.every(value=>typeof value==="number"&&Number.isFinite(value)&&value>=0);
  const p95=valid&&samples.length>0?[...samples].sort((a,b)=>a-b)[Math.ceil(samples.length*.95)-1]:null;
  return {count:samples.length,failures,budgetMs,p95,pass:valid&&samples.length>=20&&failures===0&&p95<=budgetMs};
}

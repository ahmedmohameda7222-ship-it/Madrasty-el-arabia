import {pathToFileURL} from 'node:url';
import {productionSlices} from '../performance/production-shards.mjs';

export const approvedBaseline='1821d9f47fffa7729badf8465ed875225d442163';
export function performanceMatrix(mode){
  if(mode==='shadow')return {include:['baseline','candidate'].map(revision=>({revision,slice:'api-guardian'}))};
  if(mode==='guardian-finance-pair')return {include:['baseline','candidate'].map(revision=>({revision,slice:'journey-chromium-finance-3'}))};
  if(mode==='reference-recovery')return {include:['journey-chromium-finance-0','journey-chromium-finance-2','nav-webkit-normal-guardian-1'].map(slice=>({revision:'baseline',slice}))};
  if(mode!=='full')throw new Error(`Unknown performance mode: ${JSON.stringify(mode)}`);
  return {include:['baseline','candidate'].flatMap(revision=>productionSlices()
    .filter(slice=>revision==='candidate'||!slice.startsWith('invariants-')).map(slice=>({revision,slice})))};
}
if(import.meta.url===pathToFileURL(process.argv[1]??'').href){
  if(process.argv.length!==3)throw new Error('Usage: performance-selection.mjs shadow|full|guardian-finance-pair|reference-recovery');
  console.log(JSON.stringify(performanceMatrix(process.argv[2])));
}

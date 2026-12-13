import {pathToFileURL} from 'node:url';
import {productionSlices} from '../performance/production-shards.mjs';

export const approvedBaseline='1821d9f47fffa7729badf8465ed875225d442163';
export function performanceMatrix(mode){
  if(mode==='shadow')return {include:['baseline','candidate'].map(revision=>({revision,slice:'api-guardian'}))};
  if(mode==='guardian-finance-pair')return {include:['baseline','candidate'].map(revision=>({revision,slice:'journey-chromium-finance-3'}))};
  if(mode==='reference-recovery')return {include:['journey-chromium-finance-0','journey-chromium-finance-2','nav-webkit-normal-guardian-1'].map(slice=>({revision:'baseline',slice}))};
  if(mode==='guardian-preferences-navigation')return {include:['nav-chromium-normal-guardian-0','nav-webkit-normal-guardian-0'].map(slice=>({revision:'candidate',slice}))};
  // Only previously failed, uncovered R304 slices after the frozen baseline
  // Preferences oracle and current Guardian ready-frame repair. Branch
  // results never stand in for the independent exact Full completeness job.
  if(mode==='webkit-finance-and-guardian-gaps')return {include:[
    {revision:'baseline',slice:'journey-webkit-finance-0'},
    {revision:'candidate',slice:'nav-webkit-normal-guardian-2'},
    {revision:'candidate',slice:'nav-chromium-normal-guardian-1'},
  ]};
  // The R304 red remainder after the four bounded recovery selections.
  if(mode==='remaining-finance-and-guardian-gaps')return {include:[
    ...['journey-chromium-finance-1','journey-webkit-finance-1','journey-webkit-finance-2','journey-webkit-finance-3']
      .map(slice=>({revision:'baseline',slice})),
    ...['nav-chromium-normal-guardian-2','nav-chromium-normal-guardian-3','nav-webkit-normal-guardian-1','nav-webkit-normal-guardian-3',
      'nav-chromium-throttled-guardian-0','nav-chromium-throttled-guardian-1','nav-chromium-throttled-guardian-2','nav-chromium-throttled-guardian-3']
      .map(slice=>({revision:'candidate',slice})),
  ]};
  if(mode!=='full')throw new Error(`Unknown performance mode: ${JSON.stringify(mode)}`);
  return {include:['baseline','candidate'].flatMap(revision=>productionSlices()
    .filter(slice=>revision==='candidate'||!slice.startsWith('invariants-')).map(slice=>({revision,slice})))};
}
if(import.meta.url===pathToFileURL(process.argv[1]??'').href){
  if(process.argv.length!==3)throw new Error('Usage: performance-selection.mjs shadow|full|guardian-finance-pair|reference-recovery|guardian-preferences-navigation|webkit-finance-and-guardian-gaps|remaining-finance-and-guardian-gaps');
  console.log(JSON.stringify(performanceMatrix(process.argv[2])));
}

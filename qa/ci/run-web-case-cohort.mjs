import {createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {existsSync,lstatSync,mkdirSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {dirname,join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {getWebLane} from './web-selection.mjs';

import {safeFailureSites} from './web-result.mjs';
import {verifyReferenceRaster} from './compiled-reference-image-evidence.mjs';

const profiles=Object.freeze({android:'chromium',ios:'webkit',web:'chromium'});
const cohorts=Object.freeze({
  'calendar-navigation':[
    {prefix:'calendar-modal-focus-loop',file:'ui-calendar-modal-focus-loop.spec.ts',binding:'QA_V3_CALENDAR_MODAL_FOCUS_ADAPTER',crops:['de','ar']},
    {prefix:'clean-tab-context',file:'ui-clean-tab-context.spec.ts',binding:'QA_V3_CLEAN_TAB_CONTEXT_ADAPTER',crops:['kinder','attendance']},
  ],
  'finance-recovery':[
    // The exact single-invoice Summary must run before the other child adds
    // its independently addressed synthetic payment invoice.
    {prefix:'finance-summary-retry',file:'ui-finance-summary-network-retry.spec.ts',binding:'QA_V3_FINANCE_RETRY_ADAPTER',crops:['cold','stale','recovered']},
    {prefix:'payment-held-retry',file:'ui-payment-held-retry.spec.ts',binding:'QA_V3_PAYMENT_RETRY_ADAPTER',crops:['held','rejected','confirmed']},
  ],
});
const hex64=/^[a-f0-9]{64}$/;
const png=Buffer.from('89504e470d0a1a0a','hex');
function hash(bytes){return createHash('sha256').update(bytes).digest('hex');}
function rulesFor(selection){
  const family=selection.cohort.slice(0,-selection.profile.length-1);
  return cohorts[family];
}

export function cohortMatrix(family='calendar-navigation'){
  if(!Object.hasOwn(cohorts,family))throw Error('Unknown approved case cohort');
  return {include:Object.entries(profiles).map(([profile,engine])=>({lane:family+'-'+profile,project:engine,engine,artifacts:true}))};
}

export function resolveCohort(mode,id){
  for(const [family,rules] of Object.entries(cohorts))for(const [profile,engine] of Object.entries(profiles)){
    const cohort=family+'-'+profile;
    const children=rules.map(({prefix})=>prefix+'-'+profile);
    if((mode==='run'&&id===cohort)||(mode==='retry'&&children.includes(id)))
      return {cohort,profile,engine,children,selected:mode==='run'?children:[id]};
  }
  throw Error('Expected an approved calendar-navigation or finance-recovery cohort or exact child lane');
}

function declaredPaths(profile,{prefix,crops}){
  return crops.map(crop=>`qa-artifacts/ui-after/${prefix}-${profile}-${crop}.png`);
}
function approvedLane(selection,index,getLane,locks){
  const child=selection.children[index],rule=rulesFor(selection)[index];
  const lane=getLane(child);
  const spec=lane.specs?.[0],paths=declaredPaths(selection.profile,rule);
  const actualPaths=spec?.requiredPngs;
  const digests=locks[child];
  if(lane.engine!==selection.engine||lane.project!==selection.engine||lane.artifacts!==true||
    lane.trace!=='off'||lane.specs?.length!==1||spec?.file!==rule.file||spec?.expected!==1||
    (spec.trace??lane.trace)!=='off'||spec.headed===true||spec.env?.[rule.binding]!==selection.profile||
    Object.keys(spec.env??{}).length!==1||!Array.isArray(actualPaths)||actualPaths.length!==paths.length||
    new Set(actualPaths).size!==paths.length||!paths.every(path=>actualPaths.includes(path))||
    !Array.isArray(digests)||digests.length!==1||!hex64.test(digests[0])){
    throw Error('Cohort child does not match the approved one-test Web lane and lock');
  }
  return {child,paths,digest:digests[0]};
}
function readRegular(path,max){
  const stat=lstatSync(path);
  if(!stat.isFile()||stat.size<1||stat.size>max)throw Error('Missing or out-of-bounds cohort evidence file');
  return readFileSync(path);
}
function readRaster(path,root){
  const bytes=readRegular(resolve(root,path),5*1024*1024);
  if(bytes.length<33||!bytes.subarray(0,8).equals(png))throw Error('Missing cohort screenshot');
  const width=bytes.readUInt32BE(16),height=bytes.readUInt32BE(20);
  if(width<1||width>2500||height<1||height>3000)throw Error('Unsupported cohort screenshot dimensions');
  verifyReferenceRaster(bytes,width,height,path);
  return bytes;
}
function verifiedBytes({path,digest},root){
  const bytes=readRaster(path,root);
  if(bytes.length<33||!bytes.subarray(0,8).equals(png)||!hex64.test(digest)||hash(bytes)!==digest){
    throw Error('Cohort screenshot bytes do not match the exact child manifest');
  }
  return bytes;
}
function collectProof({candidate,selection,rule,source,root,destination}){
  const manifest=readRegular(join(source,'evidence.json'),8192);
  const m=JSON.parse(manifest.toString('utf8'));
  if(m.candidate!==candidate||m.lane!==rule.child||m.engine!==selection.engine||m.project!==selection.engine||
    m.selected!==1||m.passed!==1||!Array.isArray(m.selectionDigests)||m.selectionDigests.length!==1||
    m.selectionDigests[0]!==rule.digest||!Array.isArray(m.screenshots)||m.screenshots.length!==rule.paths.length||
    new Set(m.screenshots.map(item=>item.path)).size!==rule.paths.length||
    Object.keys(m).sort().join(',')!=='candidate,engine,lane,passed,project,screenshots,selected,selectionDigests'||
    m.screenshots.some(item=>!item||Object.keys(item).sort().join(',')!=='path,sha256')){
    throw Error('Cohort child did not produce the approved exact selection manifest');
  }
  const screenshots=rule.paths.map(path=>{
    const item=m.screenshots.find(entry=>entry.path===path);
    if(!item)throw Error('Cohort child omitted a required screenshot');
    return [path,verifiedBytes({path,digest:item.sha256},root)];
  });
  const dir=join(destination,'children',rule.child);
  mkdirSync(dir,{recursive:true});
  for(const [path,bytes] of screenshots){
    const target=join(dir,path);
    mkdirSync(dirname(target),{recursive:true});
    writeFileSync(target,bytes);
  }
  writeFileSync(join(dir,'evidence.json'),manifest);
  return {evidence:`children/${rule.child}/evidence.json`,evidenceSha256:hash(manifest)};
}

export function runCohort(selection,{root=process.cwd(),env=process.env,getLane=getWebLane,locks,
  childProcess=(child,options)=>spawnSync(process.execPath,['qa/ci/run-web-lane.mjs',child],options),
  now=()=>new Date()}={}){
  // Re-resolve every invocation instead of trusting arbitrary external child lists.
  const approved=selection?.selected?.length===1
    ?resolveCohort('retry',selection.selected[0]):resolveCohort('run',selection?.cohort);
  if(JSON.stringify(selection)!==JSON.stringify(approved))throw Error('Unapproved cohort selection');
  const candidate=env.GITHUB_SHA??'local';
  if(candidate!=='local'&&!/^[a-f0-9]{40}$/.test(candidate))throw Error('Invalid candidate SHA');
  const temp=resolve(env.RUNNER_TEMP??tmpdir());
  const destination=join(temp,'v3-web-cohort',selection.cohort);
  const fixtureClock=env.QA_FIXTURE_CLOCK??now().toISOString();
  if(!Number.isFinite(Date.parse(fixtureClock)))throw Error('Invalid cohort fixture clock');
  const childEnv={...env,RUNNER_TEMP:temp,QA_FIXTURE_CLOCK:fixtureClock,QA_SCREENSHOTS_ONLY:'1'};
  const fixedLocks=locks??JSON.parse(readFileSync(new URL('./web-selection-lock.json',import.meta.url),'utf8'));
  rmSync(destination,{recursive:true,force:true});
  mkdirSync(destination,{recursive:true});
  const rows=[];
  for(const [index,child] of selection.children.entries()){
    if(!selection.selected.includes(child)){rows.push({lane:child,status:'not-selected'});continue;}
    const source=join(temp,'v3-web-output',child);
    let stage='locked-selection',rule,result;
    try{
      rule=approvedLane(selection,index,getLane,fixedLocks);
      rmSync(source,{recursive:true,force:true});
      for(const path of rule.paths)if(existsSync(resolve(root,path)))rmSync(resolve(root,path),{force:true});
      stage='child-execution';
      result=childProcess(child,{cwd:root,env:childEnv,stdio:['ignore','pipe','pipe'],encoding:'utf8',maxBuffer:256*1024,timeout:300_000});
      if(!result||result.error||result.signal||result.status!==0)throw Error('Cohort child exited unsuccessfully');
      stage='child-evidence';
      rows.push({lane:child,status:'verified',...collectProof({candidate,selection,rule,source,root,destination})});
    }catch{
      // Only safe source coordinates and allowlisted crops survive a failure.
      // Neither is case proof; raw child logs never leave this process.
      rmSync(join(destination,'children',child),{recursive:true,force:true});
      const sites=safeFailureSites(String(result?.stdout??'')+'\n'+String(result?.stderr??''))
        .filter(site=>site.startsWith(rulesFor(selection)[index].file+':')).slice(0,6);
      const diagnostics=[];
      if(rule&&stage==='child-execution')for(const path of rule.paths){
        try{
          const bytes=readRaster(path,root);
          const relative='diagnostics/'+child+'/'+path;
          const output=join(destination,relative);
          mkdirSync(dirname(output),{recursive:true});
          writeFileSync(output,bytes);
          diagnostics.push({path:relative,sha256:hash(bytes)});
        }catch{/* no safe capture for this stage */}
      }
      rows.push({lane:child,status:'failed',stage,...(sites.length?{failureSites:sites}:{}),...(diagnostics.length?{diagnostics}:{})});
    }
  }
  const report={version:1,candidate,cohort:selection.cohort,profile:selection.profile,
    engine:selection.engine,project:selection.engine,children:rows};
  writeFileSync(join(destination,'cohort.json'),JSON.stringify(report));
  return report;
}

if(import.meta.url===pathToFileURL(process.argv[1]??'').href){
  const [mode,id,...rest]=process.argv.slice(2);
  if(mode==='matrix'&&rest.length===0)console.log(JSON.stringify(cohortMatrix(id)));
  else if((mode==='run'||mode==='retry')&&id&&rest.length===0){
    const report=runCohort(resolveCohort(mode,id));
    for(const row of report.children)console.log(`${row.lane}: ${row.status}${row.stage?' ('+row.stage+')':''}${row.failureSites?' at '+row.failureSites.join(', '):''}`);
    if(report.children.some(row=>row.status==='failed'))process.exitCode=1;
  }else throw Error('Usage: run-web-case-cohort.mjs matrix | run <cohort> | retry <exact-child>');
}

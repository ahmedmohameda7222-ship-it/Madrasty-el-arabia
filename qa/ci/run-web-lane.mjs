import {createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {mkdirSync,mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {getWebLane} from './web-selection.mjs';
import {checkWebResult} from './web-result.mjs';

const id=process.argv[2];
if(process.argv.length!==3)throw new Error('Usage: run-web-lane.mjs <lane>');
const lane=getWebLane(id);
const required=JSON.parse(readFileSync(new URL('./web-selection-lock.json',import.meta.url),'utf8'))[id];
if(!Array.isArray(required)||required.length!==lane.specs.length||required.some(digest=>!(/^[a-f0-9]{64}$/).test(digest)))throw new Error('Missing complete approved Web selection lock');
const evidence=resolve(process.env.RUNNER_TEMP??tmpdir(),'v3-web-output',id);
const temporary=mkdtempSync(join(tmpdir(),'madrasty-v3-web-'));
let selected=0;
const screenshots=[];
try{
  if(lane.artifacts)mkdirSync(evidence,{recursive:true});
  for(const [index,spec] of lane.specs.entries()){
    const resultFile=join(temporary,`${index}.json`);
    const trace=lane.artifacts?(spec.trace??lane.trace):'off';
    const reporters=lane.artifacts?'line,./qa/ci/web-evidence-reporter.mjs':'./qa/ci/web-evidence-reporter.mjs';
    const output=join(lane.artifacts?evidence:temporary,`test-${index}`);
    const args=['exec','playwright','test','--config',`qa/${lane.config}`,`--project=${lane.project}`,'--timeout=120000','--retries=0',`--trace=${trace}`,`--reporter=${reporters}`,`--output=${output}`,spec.file];
    if(spec.grep)args.push('--grep',spec.grep);
    if(spec.headed===true)args.push('--headed');
    const executable=spec.headed===true?'xvfb-run':'pnpm';
    const commandArgs=spec.headed===true?['-a','pnpm',...args]:args;
    for(const path of spec.requiredPngs??[])rmSync(path,{force:true});
    const child=spawnSync(executable,commandArgs,{stdio:lane.artifacts?'inherit':'ignore',env:{...process.env,...spec.env,QA_SCREENSHOTS_ONLY:'1',QA_WEB_RESULT_FILE:resultFile}});
    if(child.error)throw new Error(`V3 web runner could not start for approved lane ${id}`);
    let summary;
    try{summary=JSON.parse(readFileSync(resultFile,'utf8'));}catch{/* missing evidence fails below */}
    selected+=checkWebResult(summary,spec.expected,required[index]).selected;
    if(child.status!==0)throw new Error(`V3 web runtime failed for approved lane ${id}`);
    for(const path of spec.requiredPngs??[]){
      const bytes=readFileSync(path);
      if(bytes.length<33||!bytes.subarray(0,8).equals(Buffer.from('89504e470d0a1a0a','hex')))throw new Error(`Missing or invalid required screenshot: ${path}`);
      screenshots.push({path,sha256:createHash('sha256').update(bytes).digest('hex')});
    }
  }
  const candidate=process.env.GITHUB_SHA??'local';
  if(lane.artifacts)writeFileSync(join(evidence,'evidence.json'),JSON.stringify({candidate,lane:id,engine:lane.engine,project:lane.project,selected,passed:selected,selectionDigests:required,screenshots}));
  console.log(`V3 web lane ${id}: ${selected} selected and passed, verified result count`);
}finally{rmSync(temporary,{recursive:true,force:true});}

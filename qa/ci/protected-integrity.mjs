import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {lstatSync,readFileSync} from 'node:fs';
import {approvedBrandManifest,approvedBrandCacheRevision} from './protected-manifest-exception.mjs';

const baseline='1821d9f47fffa7729badf8465ed875225d442163';
const frozen='20fb2f01394b726a79b81417cde1e5593c90570d';
const approvedPlan='647d79d5431e1208d794f51da674afb94a11101f';
const git=(...args)=>execFileSync('git',args,{maxBuffer:24*1024*1024});
const blob=(sha,path)=>git('cat-file','blob',`${sha}:${path}`);
const registry=JSON.parse(blob(approvedPlan,'docs/superpowers/plans/native-ui-v3-task-registry.json'));
const catalog=JSON.parse(blob(frozen,'docs/design/native-ui-screen-catalog-v3.json'));
assert.equal(registry.baseline,baseline,'unexpected approved plan baseline');
const fileLookup=new Map(catalog.file_lookup.map(({id,path})=>[id,path]));
const protectedFiles=registry.preserve_file_ids.map(id=>{
  const path=fileLookup.get(id);
  assert.ok(path,`unknown frozen consumer ${id}`);
  return path;
});
const frozenFiles=git('diff-tree','--no-commit-id','--name-only','-r','-z',frozen).toString().split('\0').filter(Boolean);
assert.equal(new Set(protectedFiles).size,56);
assert.equal(new Set(frozenFiles).size,8);
let manifestUiModeExceptionApplied=false,manifestLauncherExceptionApplied=false,brandCacheRevisionExceptionApplied=false;
for(const [sha,paths] of [[baseline,protectedFiles],[frozen,frozenFiles]])for(const path of paths){
  assert.ok(lstatSync(path).isFile(),`not a regular file: ${path}`);
  const original=blob(sha,path),actual=readFileSync(path);
  if(sha===baseline&&path==='apps/android/app/src/main/AndroidManifest.xml'&&!original.equals(actual)){
    // Owner approved exactly the MainActivity uiMode and launcher resource attributes.
    assert.ok(approvedBrandManifest(original).equals(actual),`protected bytes differ beyond approved uiMode and launcher attributes: ${path}`);
    manifestUiModeExceptionApplied=true;manifestLauncherExceptionApplied=true;
  }else if(sha===baseline&&path==='apps/web/public/school-sw.js'&&!original.equals(actual)){
    assert.ok(approvedBrandCacheRevision(original).equals(actual),`protected bytes differ beyond approved public shell cache revision: ${path}`);
    brandCacheRevisionExceptionApplied=true;
  }else assert.ok(original.equals(actual),`protected bytes differ: ${path}`);
}
console.log(JSON.stringify({sha:git('rev-parse','HEAD').toString().trim(),protectedRows:protectedFiles.length,frozenFiles:frozenFiles.length,manifestUiModeExceptionApplied,manifestLauncherExceptionApplied,brandCacheRevisionExceptionApplied}));

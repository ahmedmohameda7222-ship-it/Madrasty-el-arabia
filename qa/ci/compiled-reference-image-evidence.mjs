import assert from 'node:assert/strict';
import {readdirSync,readFileSync} from 'node:fs';
import {basename,join} from 'node:path';
import {createHash} from 'node:crypto';

const roots=['start','settings','calendar','report','finance','inbox'];
const header=Buffer.from("89504e470d0a1a0a0000000d49484452","hex");

export function referenceImages(kind){
  assert.ok(kind==='parent'||kind==='phase-two','Unknown compiled capture evidence scope');
  return ['de','ar'].flatMap(locale=>['light','dark'].flatMap(theme=>[
    ...roots.map(root=>({name:`${root}-${locale}-${theme}-393.png`,width:393,height:852})),
    ...(kind==='phase-two'?[320,393,430].map(width=>({name:`kinder-${locale}-${theme}-${width}.png`,width,height:852})):[]),
  ]));
}

export function collectReferenceImages(directory,kind){
  const files=readdirSync(directory,{recursive:true}).map(String);
  return referenceImages(kind).map(({name,width,height})=>{
    const candidates=files.filter(path=>basename(path)===name);
    assert.equal(candidates.length,1,"Missing or ambiguous compiled capture: "+name);
    const path=candidates[0],png=readFileSync(join(directory,path));
    assert.ok(png.length>=33&&png.subarray(0,16).equals(header)&&png.readUInt32BE(16)===width&&png.readUInt32BE(20)===height,
      "Unexpected PNG geometry or header: "+name);
    return {path:path.split(/[\\/]/).join("/"),width,height,sha256:createHash('sha256').update(png).digest('hex')};
  });
}

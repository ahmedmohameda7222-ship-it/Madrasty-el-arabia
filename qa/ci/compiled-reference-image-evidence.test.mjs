import assert from 'node:assert/strict';
import test from 'node:test';
import {mkdtempSync,mkdirSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {collectReferenceImages,referenceImages} from './compiled-reference-image-evidence.mjs';

function header(width,height){
  const bytes=Buffer.alloc(33);
  Buffer.from("89504e470d0a1a0a0000000d49484452","hex").copy(bytes);
  bytes.writeUInt32BE(width,16);
  bytes.writeUInt32BE(height,20);
  return bytes;
}
test('compiled capture proof requires all 24 parent roots and 12 distinct Kinder screenshot geometries',()=>{
  const root=mkdtempSync(join(tmpdir(),"v3-capture-manifest-"));
  try{
    const child=join(root,"real-playwright-test-folder");
    mkdirSync(child);
    assert.equal(referenceImages('parent').length,24);
    assert.equal(referenceImages('phase-two').length,36);
    assert.throws(()=>collectReferenceImages(root,'parent'),/Missing or ambiguous/);
    for(const entry of referenceImages('phase-two'))writeFileSync(join(child,entry.name),header(entry.width,entry.height));
    const actual=collectReferenceImages(root,'phase-two');
    assert.equal(actual.length,36);
    assert.ok(actual.every(shot=>shot.path.startsWith('real-playwright-test-folder/')&&/^[a-f0-9]{64}$/.test(shot.sha256)));
    const sample=referenceImages('parent')[0];
    writeFileSync(join(root,sample.name),header(sample.width,sample.height));
    assert.throws(()=>collectReferenceImages(root,'parent'),/Missing or ambiguous/);
    rmSync(join(root,sample.name));
    writeFileSync(join(child,sample.name),header(sample.width,36));
    assert.throws(()=>collectReferenceImages(root,'parent'),/Unexpected PNG geometry/);
  }finally{rmSync(root,{recursive:true,force:true});}
});

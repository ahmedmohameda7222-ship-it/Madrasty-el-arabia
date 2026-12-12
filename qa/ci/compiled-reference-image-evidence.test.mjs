import assert from 'node:assert/strict';
import test from 'node:test';
import {mkdtempSync,mkdirSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {crc32,deflateSync} from 'node:zlib';
import {collectReferenceImages,referenceImages} from './compiled-reference-image-evidence.mjs';

function header(width,height){
  const bytes=Buffer.alloc(33);
  Buffer.from("89504e470d0a1a0a0000000d49484452","hex").copy(bytes);
  bytes.writeUInt32BE(width,16);
  bytes.writeUInt32BE(height,20);
  bytes[24]=8;bytes[25]=2;
  return bytes;
}
function chunk(kind,data){
  const contents=Buffer.concat([Buffer.from(kind),data]);
  const size=Buffer.alloc(4),crc=Buffer.alloc(4);
  size.writeUInt32BE(data.length);crc.writeUInt32BE(crc32(contents));
  return Buffer.concat([size,contents,crc]);
}
function fixturePng(width,height){
  const prefix=header(width,height),metadata=prefix.subarray(16,29);
  metadata[8]=8;metadata[9]=2;
  const scanlines=Buffer.alloc(height*(1+3*width));
  for(let y=0;y<height;y++)scanlines[y*(1+3*width)+1]=y%256;
  return Buffer.concat([prefix.subarray(0,8),chunk("IHDR",metadata),chunk("IDAT",deflateSync(scanlines)),chunk("IEND",Buffer.alloc(0))]);
}
test('compiled capture proof requires all 24 parent roots and 12 distinct Kinder screenshot geometries',()=>{
  const root=mkdtempSync(join(tmpdir(),"v3-capture-manifest-"));
  try{
    const child=join(root,"real-playwright-test-folder");
    mkdirSync(child);
    assert.equal(referenceImages('parent').length,24);
    assert.equal(referenceImages('phase-two').length,36);
    assert.throws(()=>collectReferenceImages(root,'parent'),/Missing or ambiguous/);
    for(const entry of referenceImages('phase-two'))writeFileSync(join(child,entry.name),fixturePng(entry.width,entry.height));
    const actual=collectReferenceImages(root,'phase-two');
    assert.equal(actual.length,36);
    assert.ok(actual.every(shot=>shot.path.startsWith('real-playwright-test-folder/')&&/^[a-f0-9]{64}$/.test(shot.sha256)));
    const sample=referenceImages('parent')[0];
    writeFileSync(join(root,sample.name),header(sample.width,sample.height));
    assert.throws(()=>collectReferenceImages(root,'parent'),/Missing or ambiguous/);
    rmSync(join(root,sample.name));
    const partial=header(sample.width,sample.height);
    writeFileSync(join(child,sample.name),Buffer.concat([partial.subarray(0,8),chunk("IHDR",partial.subarray(16,29))]));
    assert.throws(()=>collectReferenceImages(root,'parent'),/Incomplete PNG raster/);
    const valid=fixturePng(sample.width,sample.height);
    writeFileSync(join(child,sample.name),valid.subarray(0,valid.length-8));
    assert.throws(()=>collectReferenceImages(root,'parent'),/Incomplete PNG raster/);
    writeFileSync(join(child,sample.name),header(sample.width,36));
    assert.throws(()=>collectReferenceImages(root,'parent'),/Unexpected PNG geometry/);
  }finally{rmSync(root,{recursive:true,force:true});}
});

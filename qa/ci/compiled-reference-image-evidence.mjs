import assert from 'node:assert/strict';
import {lstatSync,readdirSync,readFileSync} from 'node:fs';
import {basename,join} from 'node:path';
import {createHash} from 'node:crypto';
import {crc32,inflateSync} from 'node:zlib';

const roots=['start','settings','calendar','report','finance','inbox'];
const header=Buffer.from("89504e470d0a1a0a0000000d49484452","hex");

/** A correct signature/geometry alone is not an actual screen capture. */
export function verifyReferenceRaster(png,width,height,name){
  assert.ok(png.length>=33&&png.subarray(0,16).equals(header)&&png.readUInt32BE(16)===width&&png.readUInt32BE(20)===height,
    "Unexpected PNG geometry or header: "+name);
  assert.ok(png.length<=12*1024*1024,"Oversized compiled capture: "+name);
  const channels=png[25]===2?3:png[25]===6?4:0;
  assert.ok(channels&&png[24]===8&&png.subarray(26,29).every(byte=>byte===0),
    "Unexpected browser screenshot encoding: "+name);
  const image=[];
  let end=false;
  for(let offset=8;offset<png.length;){
    assert.ok(offset+12<=png.length,"Incomplete PNG raster: "+name);
    const length=png.readUInt32BE(offset),next=offset+length+12;
    assert.ok(next<=png.length,"Incomplete PNG raster: "+name);
    const type=png.toString("ascii",offset+4,offset+8);
    assert.equal(crc32(png.subarray(offset+4,next-4)),png.readUInt32BE(next-4),"Bad PNG chunk CRC: "+name);
    if(type==="IDAT")image.push(png.subarray(offset+8,next-4));
    if(type==="IEND"){
      assert.ok(length===0&&next===png.length,"Incomplete PNG raster: "+name);
      end=true;
    }
    offset=next;
  }
  assert.ok(end&&image.some(chunk=>chunk.length>0),"Incomplete PNG raster: "+name);
  const stride=1+width*channels,pixels=inflateSync(Buffer.concat(image),{maxOutputLength:height*stride});
  assert.equal(pixels.length,height*stride,"Incomplete PNG raster: "+name);
  for(let row=0;row<height;row++)assert.ok(pixels[row*stride]<=4,"Invalid PNG scanline type: "+name);
}

export function referenceImages(kind){
  assert.ok(kind==='parent'||kind==='parent-back'||kind==='phase-two','Unknown compiled capture evidence scope');
  const surfaces=kind==='parent-back'?['report','finance']:roots;
  return ['de','ar'].flatMap(locale=>['light','dark'].flatMap(theme=>[
    ...surfaces.map(root=>({name:`${root}-${locale}-${theme}-393.png`,width:393,height:852})),
    ...(kind==='phase-two'?[320,393,430].map(width=>({name:`kinder-${locale}-${theme}-${width}.png`,width,height:852})):[]),
  ]));
}

export function collectReferenceImages(directory,kind){
  const files=readdirSync(directory,{recursive:true}).map(String);
  return referenceImages(kind).map(({name,width,height})=>{
    const candidates=files.filter(path=>basename(path)===name);
    assert.equal(candidates.length,1,"Missing or ambiguous compiled capture: "+name);
    const path=candidates[0],source=join(directory,path);
    const stat=lstatSync(source);
    assert.ok(stat.isFile()&&stat.size<=12*1024*1024,"Expected regular bounded screenshot: "+name);
    const png=readFileSync(source);
    verifyReferenceRaster(png,width,height,name);
    return {path:path.split(/[\\/]/).join("/"),width,height,sha256:createHash('sha256').update(png).digest('hex')};
  });
}

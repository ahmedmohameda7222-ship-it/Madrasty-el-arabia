import assert from "node:assert/strict";
import {test} from "node:test";
import {palette,readFrame} from "./theme-cold-host.mjs";

function frame(width,color,format=1,space=1){
  const w=2*width,h=1688,bytes=Buffer.alloc(16+w*h*4);
  [w,h,format,space].forEach((value,i)=>bytes.writeUInt32LE(value,4*i));
  bytes.fill(Buffer.from([...color,255]),16);
  return bytes;
}
test("packed API35 renderer samples classify light, dark and unclassified, at both exact compact widths",()=>{
  for(const width of [320,390]){
    assert.equal(palette(readFrame(frame(width,[18,18,18]),width)).appearance,"dark");
    assert.equal(palette(readFrame(frame(width,[247,248,250],2),width)).appearance,"light");
    assert.equal(palette(readFrame(frame(width,[136,136,136]),width)).appearance,"unclassified");
  }
});
test("packed screen samples reject wrong extents, unrecognized formats, unsupported color management and partial frames",()=>{
  const black=[0,0,0];
  assert.throws(()=>readFrame(frame(320,black),390));
  assert.throws(()=>readFrame(frame(320,black,4),320));
  assert.throws(()=>readFrame(frame(320,black,1,2),320));
  assert.throws(()=>readFrame(frame(320,black).subarray(0,-1),320));
});

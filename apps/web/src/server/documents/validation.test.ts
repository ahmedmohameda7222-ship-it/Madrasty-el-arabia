import assert from "node:assert/strict";
import {test} from "node:test";
import sharp from "sharp";
import {validatePrivateDocument} from "./validation";
function fixturePdf(){
  const header="%PDF-1.4\n",object="1 0 obj\n<< /Type /Catalog >>\nendobj\n";
  const xrefOffset=Buffer.byteLength(header+object);
  return Buffer.from(header+object+"xref\n0 2\n0000000000 65535 f \n"+String(header.length).padStart(10,"0")+" 00000 n \ntrailer\n<< /Size 2 /Root 1 0 R >>\nstartxref\n"+xrefOffset+"\n%%EOF\n");
}
test("private PDFs remain exact opaque documents; malformed framing is rejected",async()=>{
  const pdf=fixturePdf();
  assert.deepEqual(await validatePrivateDocument("application/pdf",pdf),pdf);
  await assert.rejects(validatePrivateDocument("application/pdf",Buffer.from("%PDF-1.4\nnot a file\n%%EOF")));
  await assert.rejects(validatePrivateDocument("application/pdf",Buffer.from("<svg xmlns='http://www.w3.org/2000/svg'/>")));
  await assert.rejects(validatePrivateDocument("application/pdf",Buffer.alloc(10*1024*1024+1)));
});
test("private JPEG and PNG must decode; re-encoding strips metadata and rejects declared mismatch",async()=>{
  const image=sharp({create:{width:24,height:18,channels:3,background:{r:120,g:32,b:80}}});
  const jpeg=await image.clone().withMetadata().jpeg().toBuffer(),png=await image.clone().withMetadata().png().toBuffer();
  for(const [mime,data] of [["image/jpeg",jpeg],["image/png",png]] as const){
    const cleaned=await validatePrivateDocument(mime,data),meta=await sharp(cleaned).metadata();
    assert.equal(meta.width,24);assert.equal(meta.height,18);assert.equal(meta.exif,undefined);assert.equal(meta.icc,undefined);
  }
  await assert.rejects(validatePrivateDocument("image/jpeg",png));
  await assert.rejects(validatePrivateDocument("image/png",Buffer.from("fake")));
});

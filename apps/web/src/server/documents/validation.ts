import sharp from "sharp";
import {privateDocumentLimit,type PrivateDocumentMime} from "@madrasty/contracts";

/** A PDF is opaque user-supplied content, NOT certified malware-free. Refuse
 * missing/bogus PDF framing; never render it inline. Images must actually
 * decode and are re-encoded without EXIF or other embedded metadata. */
export async function validatePrivateDocument(mime:PrivateDocumentMime,raw:Buffer):Promise<Buffer>{
  if(raw.length<1||raw.length>privateDocumentLimit)throw Error("invalid document size");
  if(mime==="application/pdf"){
    if(!/^%PDF-(?:1\.[0-7]|2\.0)(?:\r\n|\r|\n)/.test(raw.subarray(0,20).toString("latin1")))throw Error("invalid PDF header");
    const tail=raw.subarray(Math.max(0,raw.length-4096)).toString("latin1");
    const marker=/startxref\s+(\d{1,10})\s+%%EOF[\x00\x09\x0A\x0C\x0D\x20]*$/.exec(tail);
    const offset=marker?Number(marker[1]):-1;
    if(!Number.isSafeInteger(offset)||offset<8||offset>=raw.length-8)throw Error("invalid PDF trailer");
    const target=raw.subarray(offset,Math.min(offset+128,raw.length)).toString("latin1");
    if(!/^xref\s|^\d+\s+\d+\s+obj\s/.test(target))throw Error("invalid PDF cross-reference");
    return raw;
  }
  const image=sharp(raw,{limitInputPixels:32_000_000,autoOrient:true,failOn:"warning"});
  const metadata=await image.metadata();
  if(!metadata.width||!metadata.height||metadata.format!==(mime==="image/jpeg"?"jpeg":"png")||(metadata.pages??1)!==1)
    throw Error("invalid document image");
  const ready=await (mime==="image/jpeg"?image.jpeg({quality:95}):image.png()).toBuffer();
  if(ready.length<1||ready.length>privateDocumentLimit)throw Error("invalid validated document size");
  return ready;
}

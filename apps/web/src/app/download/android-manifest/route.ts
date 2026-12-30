import {androidRelease} from "@/server/release/android";

export const dynamic = "force-dynamic";
export function GET(){
  const release=androidRelease();
  const configured=process.env.ANDROID_SIGNED_UPDATE_ENVELOPE_BASE64;
  const headers={"Cache-Control":"no-store","Content-Type":"application/octet-stream","X-Content-Type-Options":"nosniff"};
  if(!release||!configured||configured.length>11000||!/^([A-Za-z0-9+/]+={0,2})$/.test(configured))
    return new Response(null,{status:404,headers});
  try {
    const envelope=Buffer.from(configured,"base64");
    if(envelope.toString("base64")!==configured||envelope.length>8192)throw Error();
    const [payload,signature,end,...rest]=envelope.toString("ascii").split("\n");
    if(!payload||!signature||end!==""||rest.length||!/^[A-Za-z0-9+/]+={0,2}$/.test(signature))throw Error();
    const fields=Buffer.from(payload,"base64").toString("ascii").split("\n");
    const now=Math.floor(Date.now()/1000);
    if(fields.length!==9||fields[0]!=="MADRASTY-ANDROID-UPDATE-1"||fields[1]!==release.packageId||
      fields[2]!==String(release.versions.suggestedVersionCode)||fields[3]!==release.versions.suggestedVersionName||
      fields[4]!==release.versions.downloadUrl||!/^[1-9][0-9]{0,8}$/.test(fields[5]??"")||
      Number(fields[5])>150*1024*1024||fields[6]!==release.versions.sha256||
      !/^[1-9][0-9]{0,12}$/.test(fields[7]??"")||Number(fields[7])<=now||Number(fields[7])-now>31*86400||fields[8]!=="")throw Error();
    // Public, externally signed bytes only. The Android trust anchor verifies the signature.
    return new Response(new Uint8Array(envelope),{headers});
  }catch{return new Response(null,{status:404,headers});}
}

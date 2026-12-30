import { createHash, createPrivateKey, createPublicKey, sign } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

// Run offline after verifying the exact signed school APK with apksigner.
// The private manifest signing key stays external to the repository.
const [apk, packageId, versionCode, versionName, schoolOrigin, expiry, output] = process.argv.slice(2);
const secretKeyPath = process.env.MADRASTY_UPDATE_MANIFEST_KEY_FILE;
if (!apk || !secretKeyPath || !output || !/^[A-Za-z][A-Za-z0-9_]*(\.[A-Za-z][A-Za-z0-9_]*)+$/.test(packageId ?? "") ||
    !/^[1-9][0-9]{0,9}$/.test(versionCode ?? "") || Number(versionCode) > 2100000000 ||
    !/^[A-Za-z0-9.+_-]{1,40}$/.test(versionName ?? "") || !/^[1-9][0-9]{0,12}$/.test(expiry ?? ""))
  throw Error("Provide verified APK, package ID, version code/name, HTTPS school origin, expiry epoch seconds and output path; external key file required.");
const origin = new URL(schoolOrigin);
if (origin.protocol !== "https:" || origin.username || origin.password || origin.search || origin.hash || origin.pathname !== "/")
  throw Error("An exact HTTPS origin is required.");
const now = Math.floor(Date.now()/1000);
if (Number(expiry)<=now || Number(expiry)-now>31*86400) throw Error("Expiry must be within 31 days.");
const file = readFileSync(apk);
if (!file.length || file.length>150*1024*1024) throw Error("Invalid APK size.");
const privateKey = createPrivateKey(readFileSync(secretKeyPath));
if (privateKey.asymmetricKeyType!=="rsa" || privateKey.asymmetricKeyDetails.modulusLength<2048) throw Error("RSA >=2048 key required.");
const hash = createHash("sha256").update(file).digest("hex");
const payload = Buffer.from(["MADRASTY-ANDROID-UPDATE-1",packageId,versionCode,versionName,
  new URL("/download/android",origin).href,String(file.length),hash,expiry,""].join("\n"),"ascii");
const envelope = Buffer.from(payload.toString("base64")+"\n"+sign("sha256",payload,privateKey).toString("base64")+"\n","ascii");
writeFileSync(resolve(output),envelope.toString("base64")+"\n",{flag:"wx",mode:0o600});
console.log(JSON.stringify({versionCode:Number(versionCode),versionName,bytes:file.length,sha256:hash,
  publicKeyBase64:createPublicKey(privateKey).export({format:"der",type:"spki"}).toString("base64"),expiresAt:Number(expiry)}));

import assert from "node:assert/strict";
import {writeFile} from "node:fs/promises";
import {resolve,relative} from "node:path";
import {schoolFixtures} from "../fixtures/school";
import {fixtureEmail} from "../support/target";

// Only synthetic credentials for the disposable test APK. Never include a
// provider token, service key, database password or a real user's identity.
assert.equal(process.env.GITHUB_ACTIONS,"true");
assert.equal(process.env.RUNNER_ENVIRONMENT,"github-hosted");
assert.equal(process.env.RUNNER_OS,"Linux");
assert.ok(process.env.RUNNER_TEMP);
const directory=resolve(process.env.RUNNER_TEMP);
const output=resolve(process.argv[2]??"");
const child=relative(directory,output);
assert.ok(child&&!child.startsWith("..")&&child.endsWith("/assets/native-fixture.json"));
async function main(){
const school=schoolFixtures();
try{
  const ids=await school.seed();
  for(const name of ["ahmed","omar","other","revoked","admin","admin-two","teacher","dual-role","guardian-de","guardian-ar"]){
    assert.match(ids[name]??"",/^[0-9a-f-]{36}$/);
  }
  const emails=Object.fromEntries(["admin","admin-two","teacher","dual-role","guardian-de","guardian-ar"].map(name=>[name,fixtureEmail(school.run,name)]));
  await writeFile(output,JSON.stringify({emails,password:school.password,ids}),{flag:"wx",mode:0o600});
  console.log("Seeded native synthetic identities and child references");
}finally{await school.close();}
}
void main().catch(error=>{console.error("Native seed failed ("+String(error?.name??"Error").replace(/[^a-zA-Z0-9_]/g,"")+")");process.exitCode=1;});

import assert from "node:assert/strict";
import {readFile,writeFile} from "node:fs/promises";
import {resolve,relative} from "node:path";
import {schoolFixtures} from "../fixtures/school";
import {setUpCalendar} from "../fixtures/calendar";
import {schoolClock} from "../fixtures/clock";
import {fixtureEmail} from "../support/target";

// Only synthetic credentials for the disposable test APK. Never include a
// provider token, service key, database password or a real user's identity.
// The only TOTP seed below belongs to this disposable, synthetic root account.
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
  // Configure the calendar using the normal authorized application commands.
  // This executes after the actual local web API and Auth proxy are healthy.
  const admin=await school.bearer("admin","admin");
  const {apple}=await setUpCalendar(school,admin);
  assert.match(apple.id,/^[0-9a-f-]{36}$/);
  const factor=JSON.parse(await readFile(new URL(`../.env.totp-${school.run}-admin`,import.meta.url),"utf8"));
  const expected=await school.localMfa("admin");
  assert.equal(factor.id,expected.factorId);
  assert.ok(typeof factor.secret==="string"&&/^[A-Z2-7]+$/.test(factor.secret),"Invalid synthetic TOTP seed");
  await writeFile(output,JSON.stringify({emails,password:school.password,ids,
    rootMfa:{id:factor.id,secret:factor.secret},attendance:{classId:apple.id,date:schoolClock.day}}),{flag:"wx",mode:0o600});
  console.log("Seeded native synthetic identities, assigned class and teaching day");
}finally{await school.close();}
}
void main().catch(error=>{console.error("Native seed failed ("+String(error?.name??"Error").replace(/[^a-zA-Z0-9_]/g,"")+")");process.exitCode=1;});

import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
const read=path=>readFileSync(new URL(`../../${path}`,import.meta.url),'utf8');
test('W31/U30 first-use guide is scoped to verified account/persona, dismissible and reopenable on both clients without redirect',()=>{
const web=read('apps/web/src/features/school/HomeGuide.tsx'),home=read('apps/web/src/features/school/SchoolHome.tsx');
assert.match(web,/useAccountScope\(\)/);assert.match(web,/crypto\.subtle\.digest\("SHA-256"/);assert.match(web,/accountId.*persona/);assert.match(web,/setExpanded\(false\)/);assert.match(web,/setExpanded\(true\)/);assert.match(web,/localStorage\.setItem\(key,"1"\)/);assert.ok(home.indexOf('<HomeGuide')>home.indexOf('<GuardianHome'));
const native=read('apps/android/app/src/main/java/de/madrasty/app/school/HomeGuide.kt'),nh=read('apps/android/app/src/main/java/de/madrasty/app/school/SchoolHomeScreen.kt');
assert.match(native,/model\.session\?\.actor\?:return/);assert.match(native,/SHA-256/);assert.match(native,/accountId.*persona/);assert.match(native,/putBoolean\(key,true\)/);assert.match(native,/expanded=false/);assert.match(native,/expanded=true/);assert.ok(nh.indexOf('HomeGuide(model)')>nh.indexOf('Persona.Guardian -> GuardianHome'));
assert.doesNotMatch(web,/router\.(push|replace)|fetch\(/);assert.doesNotMatch(native,/schoolCommand|schoolRequest/);
});

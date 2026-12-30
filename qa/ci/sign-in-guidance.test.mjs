import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
const read=path=>readFileSync(new URL(`../../${path}`,import.meta.url),'utf8');
test('U30/U07 sign-in explains invitation-only first access and prevents pre-render duplicate submit',()=>{
const route=read('apps/web/src/app/[locale]/account/sign-in/page.tsx'),form=read('apps/web/src/features/identity/SessionControls.tsx');
assert.match(route,/data-invitation-guidance/);assert.match(route,/رابط الدعوة/);assert.match(route,/Einladungslink/);
const signin=form.split('export function SignInForm')[1].split('export function SessionControls')[0];
assert.match(signin,/submissionActive=useRef\(false\)/);assert.match(signin,/if\(submissionActive\.current\|\|pending\|\|!hydrated\)return/);assert.match(signin,/submissionActive\.current=true/);assert.match(signin,/submissionActive\.current=false/);
const native=read('apps/android/app/src/main/java/de/madrasty/app/identity/SignInScreen.kt');assert.match(native,/RecoveryLink\(\)\s*Text\(stringResource\(R.string.sign_in_invitation_guidance\)/);
});

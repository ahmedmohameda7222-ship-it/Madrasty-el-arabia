import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync as read} from 'node:fs';
const src=(path)=>read(path,'utf8');
test('branded invitation retains exact auth fragment, separate existing mode, and text fallback across both providers',()=>{
 const email=src('apps/web/src/server/comms/invitation-email.ts'),dispatch=src('apps/web/src/server/comms/dispatch.ts'),brevo=src('apps/web/src/server/comms/providers/brevo.ts'),resend=src('apps/web/src/server/comms/providers/email.ts');
 assert.match(email,/target\.origin!==origin\.origin/);
 assert.match(email,/target\.pathname!==`\/\$\{locale\}\/invite`/);
 assert.match(email,/invitationToken\.safeParse/);assert.match(email,/providerInviteProof\.safeParse/);
 assert.match(email,/\/school-512\.png/);assert.match(email,/E-Mail-Adresse bestätigen/);
 assert.match(email,/existing\?content\.existingCta:content\.cta/);
 assert.match(email,/text:lines\.join\(/);assert.match(email,/href="\$\{href\}"/);
 assert.match(dispatch,/invitationEnvelope\(prepared\.to,prepared\.locale,prepared\.link\)/);
 assert.match(brevo,/htmlContent:envelope\.html\?\?renderHtml/);assert.match(brevo,/envelope\.credentialMail\?\{contactPixelTrackingConsent:false,removeTrackingPixel:true\}/);assert.match(resend,/envelope\.html\?\{html:envelope\.html\}/);
});
test('direct invite landing is read-only before explicit password/credential submission, and existing server authorization remains intact',()=>{
 const ui=src('apps/web/src/features/identity/Invitations.tsx').split('// Form and idempotency ownership')[0];
 const native=src('apps/android/app/src/main/java/de/madrasty/app/identity/InvitationScreens.kt');
 const service=src('apps/web/src/server/identity/invitations.ts');
 assert.match(ui,/window\.history\.replaceState/);assert.match(ui,/const secret=exact&&token.success/);assert.doesNotMatch(ui,/requestApi\(|verifyOtp\(/);
 assert.doesNotMatch(native,/!open ->/);assert.match(native,/model\.acceptInvite\(existing, body, key\)[\s\S]*completed = true/);
 assert.match(service,/app\.activation_target\(\$\{inviteHash\(input\.token\)\}, \$\{inviteHash\(input\.proof\)\}\)/);
 assert.ok(service.indexOf('app.activation_target')<service.indexOf('verifyOtp({ type: "invite"'));
 assert.match(service,/data\.user\?\.email\?\.toLowerCase\(\) !== pending\.email/);
 assert.match(service,/await claimInvite\(access, input\.token, key\)/);
 for(const name of ['invite','recovery','email-change']){const template=src(`supabase/templates/${name}.html`);assert.match(template,/\{\{ \.SiteURL \}\}\/school-512\.png/);assert.equal(template.match(/href="\{\{ \.RedirectTo \}\}\?token_hash=\{\{ \.TokenHash \}\}"/g)?.length,2);}
});

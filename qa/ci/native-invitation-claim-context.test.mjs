import {readFileSync as read} from 'node:fs';
import assert from 'node:assert/strict';
import test from 'node:test';
test('Native unavailable invitation uses the existing actionable text, never an expired claim success or transport conflation',()=>{
 const screen=read('apps/android/app/src/main/java/de/madrasty/app/identity/InvitationScreens.kt','utf8').split('fun InvitationLanding')[1].split('private fun PasswordInput',1)[0];
 assert.match(screen,/var claimUnavailable by remember\(uri\) \{ mutableStateOf\(false\) \}/);
 assert.match(screen,/if\(error.status in listOf\(401,403,404\)\)\{claimUnavailable=true;true\}/);
 assert.match(screen,/if\(claimUnavailable\) Text\(stringResource\(R.string.invite_invalid\)/);
 assert.match(screen,/submittedExisting=existing;fieldError=null;claimUnavailable=false/);
 assert.match(screen,/model.acceptInvite\(existing, body, key\)\s*password = ""; repeat = ""; completed = true/);
 assert.match(screen,/if\(error.code=="validation"&&submittedExisting==existing\)/);
});

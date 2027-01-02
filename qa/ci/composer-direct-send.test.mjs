import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync as read} from 'node:fs';
const web=read('apps/web/src/features/comms/MediaComposer.tsx','utf8');
const native=read('apps/android/app/src/main/java/de/madrasty/app/comms/MediaComposer.kt','utf8');
const webConversation=read('apps/web/src/features/comms/Conversation.tsx','utf8');
const nativeConversation=read('apps/android/app/src/main/java/de/madrasty/app/comms/Conversation.kt','utf8');
test('recorder has only discard pause/play and direct send controls, no finishing action',()=>{
  assert.doesNotMatch(web,/aria-label=\{labels.stop\}/);
  assert.match(web,/name=\{mic==="paused"\?"play":"pause"\}/);
  assert.doesNotMatch(native,/R.string.chat_media_stop\b/);
  assert.match(native,/if\(paused\)R.drawable.ic_comms_play else R.drawable.ic_comms_pause/);
});
test('uploaded attachment is not announced ready or offered second send, and uncertain payload is protected',()=>{
  assert.doesNotMatch(web,/role="status">\{labels.ready\}/);
  assert.doesNotMatch(native,/Text\(stringResource\(R.string.chat_media_ready\)\)/);
  assert.match(webConversation,/const uncertainAttachment=attempt\?\.failed===true&&!!attempt.payload.attachmentIds\?\.length/);
  assert.match(nativeConversation,/val uncertainAttachment=outgoing\?\.pending==false&&outgoing\?\.media!=null/);
});
test('explicit first-contact mic intent is consumed once',()=>{
  assert.match(webConversation,/initialVoice=\{initialVoice\}/);
  assert.match(nativeConversation,/initialVoice=restored\?\.openVoice==true/);
});

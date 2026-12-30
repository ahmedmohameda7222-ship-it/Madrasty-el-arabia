import {readFileSync as read} from 'node:fs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
test('W30 stale byte callbacks cannot alter a newer attempt or cancelled composer',()=>{
 const web=read('apps/web/src/features/comms/MediaComposer.tsx','utf8');
 const native=read('apps/android/app/src/main/java/de/madrasty/app/comms/MediaComposer.kt','utf8');
 assert.match(web,/uploadFile\(authority.url,entry.file,abort.signal,value=>\{if\(stillCurrent\(\)&&!abort.signal.aborted\)setPercent\(value\);\}\)/);
 assert.match(native,/val attempt=\+\+uploadAttempt/);
 assert.match(native,/draft===entry&&uploading&&uploadAttempt==attempt/);
 assert.match(native,/uploadAttempt\+\+\s*\n\s*resources.sending\?\.cancel\(\)/);
 assert.match(native,/if\(draft===entry&&uploadAttempt==attempt\)uploading=false/);
});

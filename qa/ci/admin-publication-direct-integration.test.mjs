import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync as file} from 'node:fs';
const web=file('apps/web/src/features/comms/SchoolPublishing.tsx','utf8');
const service=file('apps/web/src/server/comms/schoolPublishing.ts','utf8');
const native=file('apps/android/app/src/main/java/de/madrasty/app/comms/SchoolPublishing.kt','utf8');
test('direct publication commands have role-specific schemas, immutable replay and current exact edit authorization',()=>{
 for(const [kind,name,operation] of [['news','publishSchoolNews','comms.news.publish_direct'],['event','publishSchoolEventNow','comms.event.publish_now']]){
  const start=service.indexOf(`export async function ${name}(`),next=service.indexOf('\n}',start),body=service.slice(start,next);
  assert.ok(body.includes('if(actor.persona!=="admin")'));
  assert.ok(body.includes(`commitCommand(actor,"${operation}",key,hashCommand(input)`));
  assert.ok(body.includes('app.publishing_class_write'));
  assert.ok(body.includes('publication:')||body.includes('revision:receipt.revision,publication'));
  assert.ok(body.includes(`await withActor(actor,async tx=>{if(!(await read(tx,"${kind}",confirmed.id)).canEdit)`));
 }
});
test('event and news share exact uncertain attempt, no save or field change before retry',()=>{
 for(const [name,path] of [['publishEvent','events'],['publishNews','news']]){
  const body=web.slice(web.indexOf(`async function ${name}()`),web.indexOf('\n  }',web.indexOf(`async function ${name}()`)));
  assert.ok(body.includes('newsAttempt.current??'));
  assert.ok(body.includes(`command("/${path}/publish","POST",attempt.body,schoolPublishingEntry,attempt.key)`));
  assert.ok(body.includes('setNewsUncertain(true)'));
 }
 assert.match(web,/const authoringLocked=busy\|\|newsUncertain/);
 assert.match(web,/if\(!review\|\|busy\|\|flight.current\|\|newsUncertain\|\|!authoringAllowed\)return/);
 assert.match(native,/if\(directNewsUncertain&&\(request\?\.path!=path\|\|request\?\.body!=encoded\)\)return/);
 assert.match(native,/if\(eventEditor\)\{[\s\S]*?\{commit\("publishNow"\)\}/);
 assert.match(native,/else if\(newsEditor\)\{[\s\S]*?commitDirectNews\(\)/);
});

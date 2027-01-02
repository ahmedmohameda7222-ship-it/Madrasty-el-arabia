import {readFileSync as read} from 'node:fs';
import assert from 'node:assert/strict';
import test from 'node:test';
test('teacher inbox keeps archive in options, one direct compose action, compact no-photo rows and existing command path',()=>{
 const web=read('apps/web/src/features/comms/ThreadInbox.tsx','utf8');
 const native=read('apps/android/app/src/main/java/de/madrasty/app/comms/ThreadInbox.kt','utf8');
 assert.match(web,/const teacher=actor.persona==="teacher"/);
 assert.match(web,/!compact&&<div className="inbox-filter-strip"/);
 assert.match(web,/administrator=actor.persona==="admin",parent=actor.persona==="guardian",compact=teacher\|\|administrator\|\|parent/);
 assert.match(web,/\(teacher\|\|administrator\)&&<NativeButton[^>]*aria-pressed=\{archived\}/);
 assert.match(web,/confirmedEmpty&&!compact/);
 assert.match(native,/if\(!compactStaff\)FilterChip\(state.filter=="archive"/);
 assert.match(native,/if\(!parent&&compactStaff\)DropdownMenuItem/);
 assert.match(native,/compactTeacher=compactStaff/);
 assert.match(native,/leadingContent=if\(compactTeacher\)null/);
 assert.match(web,/change\("archived",!item.archived\)/);
 assert.match(native,/Triple\("archived",thread.optBoolean/);
});
test('teacher new message uses existing authorized mine directory; Admin uses authorized all and Guardian only mine',()=>{
 const web=read('apps/web/src/features/identity/ContactDirectory.tsx','utf8');
 const native=read('apps/android/app/src/main/java/de/madrasty/app/identity/DirectoryScreen.kt','utf8');
 const api=read('apps/web/src/server/identity/directory.ts','utf8');
 assert.match(web,/teacher\|\|parent\?"mine":adminDirectory\?"all":mode/);
 assert.match(web,/!compact&&<div className="comms-segments"/);
 assert.match(native,/if\(!teacher&&!admin&&!parent\)FlowRow/);
 assert.match(native,/if\(teacher\|\|parent\)"mine" else if\(admin\)"all" else view/);
 assert.match(api,/actor.persona\}='teacher' and d.target_persona='guardian' and jsonb_array_length\(d.contexts\)>0/);
 assert.match(web,/firstMessage:\{clientMessageId:firstId,body:body.trim\(\)\}/);
 assert.match(native,/payload.put\("firstMessage"/);
});

test('parent combines authorized archived history without mutation and only real child teachers/admin in directory',()=>{
 const web=read('apps/web/src/features/comms/ThreadInbox.tsx','utf8'),native=read('apps/android/app/src/main/java/de/madrasty/app/comms/ThreadInbox.kt','utf8'),api=read('apps/web/src/server/comms/threads.ts','utf8'),directory=read('apps/web/src/features/identity/ContactDirectory.tsx','utf8');
 assert.match(web,/if\(parent\)query.set\("includeArchived","true"\)/);assert.match(api,/actor.persona==="guardian"&&input.includeArchived===true/);assert.match(web,/parent&&field==="archived"/);assert.match(native,/allowArchive=!parent/);assert.match(native,/parent&&field=="archived"/);assert.match(directory,/row.role==="teacher"&&row.contexts.length>0/);assert.match(directory,/parent&&!parentContactAllowed\(detail\)/);
});

// The production ACL exposes a shared office separately from person-only mine.
test('parent can contact the single authorized school office, never individual admin identities',()=>{
 const directory=read('apps/web/src/features/identity/ContactDirectory.tsx','utf8'),native=read('apps/android/app/src/main/java/de/madrasty/app/identity/DirectoryScreen.kt','utf8');
 assert.match(directory,/row.target.kind==="office"\?row.target.id==="student_affairs":row.role==="teacher"&&row.contexts.length>0/);
 assert.match(directory,/useTimetableRead\(adminDirectory\?null:`\/directory\?role=office/);
 assert.match(directory,/parentContactAllowed\(row\)/);
 assert.match(native,/target.optString\("kind"\)=="office"\)target.optString\("id"\)=="student_affairs"/);
 assert.match(native,/if\(admin\)\{offices=AsyncState.Ready\(emptyList\(\)\)/);
 assert.match(native,/compactTeacher=compactStaff,enabled=canOpen/);
});

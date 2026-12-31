import {readFileSync as read} from 'node:fs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
test('W18 existing authorized student directory can search currently linked guardian names without serializing them',()=>{
 const server=read('apps/web/src/server/school/families.ts','utf8').split('export function listStudents')[1].split('export function readStudent')[0];
 const web=read('apps/web/src/features/school/Families.tsx','utf8');
 const native=read('apps/android/app/src/main/res/values-de/families.xml','utf8');
 assert.match(server,/await office\(ctx\)\(tx\)/);
 assert.match(server,/exists\(select 1 from app.child_link l join app.guardian_profile g on g.id=l.guardian_id/);
 assert.match(server,/l.student_id=s.id and l.state in \('approved','pending'\) and strpos\(lower\(g.display_name\),\$\{term\}\)>0/);
 assert.doesNotMatch(server,/g.display_name as/);
 assert.match(web,/Nach Name, Schülernummer oder Erziehungsberechtigten suchen/);
 assert.match(native,/Nach Name, Schülernummer oder Erziehungsberechtigten suchen/);
});

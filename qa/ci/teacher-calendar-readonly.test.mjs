import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
const page=readFileSync(new URL('../../apps/web/src/features/comms/SchoolPublishing.tsx',import.meta.url),'utf8');
test('teacher event workspace forces feed before fetch and presentation, never managed bookmarks',()=>{
 assert.match(page,/if\(actor\.persona==="teacher"\|\|actor\.persona==="admin"\)\{requested\.view="feed";requested\.classId=undefined;\}/);
 assert.match(page,/if\(teacherCalendar\|\|adminCalendar\)\{requested\.view="feed";requested\.classId=undefined;\}/);
 assert.match(page,/const canWrite=!teacherCalendar&&/);
 assert.match(page,/\{!teacherCalendar&&!adminCalendar&&options\.classes\.length>0/);
});
test('teacher calendar shares compact published event-only presentation, retaining private detail attachments',()=>{
 assert.match(page,/const compactCalendar=guardianCalendar\|\|teacherCalendar\|\|adminCalendar/);
 assert.match(page,/<MonthPicker guardian=\{compactCalendar\}/);
 assert.match(page,/record\.kind==="event"&&\(!compactCalendar\|\|record\.state==="published"&&record\.publishedAt!==null\)/);
 assert.match(page,/entry\.kind==="event"&&\(!teacherReadOnly\|\|entry\.state==="published"&&entry\.publishedAt!==null\)/);
 assert.match(page,/ready&&!teacherReadOnly&&record\.canEdit/);
 assert.match(page,/ready&&record\.document&&<PublicationDocument/);
});

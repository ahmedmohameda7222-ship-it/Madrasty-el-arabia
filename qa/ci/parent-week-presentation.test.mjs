import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {parentWeekGroups,parentWeekRange} from '../../apps/web/src/features/school/timetable/parent-week.ts';
const read=p=>readFileSync(new URL('../../'+p,import.meta.url),'utf8');

test('guardian Wochenplan uses one week range opener and a dedicated grouped actual occurrence view',()=>{
 const source=read('apps/web/src/features/school/timetable/Timetable.tsx');
 assert.match(source,/guardian\?<ParentWeekRows locale=\{locale\} week=\{week\}/);
 assert.match(source,/data-guardian-week-range/);
 assert.match(source,/guardianDateRecovery=guardian&&!!chosen&&!!confirmedLinkedChildren&&!!view.value\?\.error&&!view.pending/);
 assert.match(source,/compactDateAvailable=guardian\?guardianDateAvailable:admin\?currentAdminWeek/);
 assert.match(source,/disabled=\{!compactDateAvailable\}/);
 assert.doesNotMatch(source,/admin&&<div className=\{css.weekDates\}>/);
 assert.match(source,/data-admin-week-range/);
 const parent=read('apps/web/src/features/school/timetable/ParentWeekRows.tsx');
 assert.doesNotMatch(parent,/dayStrip|selectDay|weekDay|emptyDay/);
 assert.match(parent,/parentWeekGroups\(week\)/);
 assert.match(parent,/groups.length===0/);
 assert.match(parent,/slot\.teacherName/);
 assert.match(parent,/!slot\.teaching/);
});
test('slot groups keep only authoritative occurrences, chronological even if unsorted, including nonteaching and substitutes',()=>{
 const days=Array.from({length:7},(_,i)=>({date:'2027-01-'+String(i+4).padStart(2,'0'),teaching:i<5}));
 const a={id:'a',date:'2027-01-04',start:570,end:630,teaching:true,substitute:false};
 const b={id:'b',date:'2027-01-04',start:480,end:540,teaching:false,substitute:false};
 const c={id:'c',date:'2027-01-06',start:720,end:780,teaching:true,substitute:true};
 const week={days:[...days].reverse(),slots:[c,a,b]};
 assert.deepEqual(parentWeekGroups(week),[{date:'2027-01-04',slots:[b,a]},{date:'2027-01-06',slots:[c]}]);
 assert.deepEqual(week.slots,[c,a,b]);
 assert.deepEqual(parentWeekGroups({...week,slots:[]}),[]);
});
test('civil range includes both years when the school week crosses year-end',()=>{
 const de=parentWeekRange('2026-12-28','de'),ar=parentWeekRange('2026-12-28','ar');
 assert.match(de,/2026/);assert.match(de,/2027/);
 assert.match(ar,/٢٠٢٦|2026/);assert.match(ar,/٢٠٢٧|2027/);
});

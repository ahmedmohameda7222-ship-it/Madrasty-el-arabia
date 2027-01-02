import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import {monitorNavigation,monitorAttendanceRows,monitorDefaultYear} from '../../apps/web/src/features/school/monitor-context.ts';

test('monitor navigation preserves the requested attendance day without carrying stale student or return-class context',()=>{
  const params=new URLSearchParams('date=2026-11-22&returnToClass=1&student=old');
  const next=monitorNavigation(params,'year-1','class-1');
  assert.equal(next.toString(),'year=year-1&class=class-1&date=2026-11-22');
  assert.equal(params.get('student'),'old');
  assert.equal(monitorNavigation(next,'year-1').get('date'),'2026-11-22');
});
test('attendance day shows only matching approved records without altering the input',()=>{
  const records=[{date:'2026-11-22',id:'a'},{date:'2026-11-23',id:'b'},{date:'2026-11-22',id:'c'}];
  assert.deepEqual(monitorAttendanceRows(records,'2026-11-22').map(x=>x.id),['a','c']);
  assert.deepEqual(monitorAttendanceRows(records,'2026-11-24'),[]);
  assert.deepEqual(monitorAttendanceRows(records,undefined),records);
  assert.equal(records.length,3);
});
test('attendance deep link chooses the year containing its requested date before the active year',()=>{
  const years=[{id:'old',state:'closed',startsOn:'2025-09-01',endsExclusive:'2026-09-01'},{id:'active',state:'active',startsOn:'2026-09-01',endsExclusive:'2027-09-01'}];
  assert.equal(monitorDefaultYear(years,'2026-08-31')?.id,'old');
  assert.equal(monitorDefaultYear(years,'2026-09-01')?.id,'active');
  assert.equal(monitorDefaultYear(years,undefined)?.id,'active');
});


// Keep the implementation in the original screen owner, separate from frozen AX-026.
const owner=readFileSync(new URL('../../apps/web/src/features/school/AdminClassMonitor.tsx',import.meta.url),'utf8');
const start=owner.indexOf("function monitorUserHistoryState(");
const end=owner.indexOf("const readMonitorPanel",start);
assert.ok(start>=0&&end>start);
const {monitorQueryReplacement,monitorUserHistoryState}=new Function(
  stripTypeScriptTypes(owner.slice(start,end))+"\nreturn {monitorQueryReplacement,monitorUserHistoryState};",
)();

test('clear attendance day keeps the active tab and exact class, year and existing caller metadata',()=>{
  const before=new URLSearchParams('year=year-1&class=class-1&date=2026-11-22&monitorCaller=classes');
  const after=monitorQueryReplacement(before,{date:undefined,panel:"attendance"});
  assert.equal(after.toString(),'year=year-1&class=class-1&monitorCaller=classes&panel=attendance');
  assert.equal(before.get('date'),'2026-11-22');
  assert.equal(monitorQueryReplacement(new URLSearchParams('date=2026-11-22'),{date:undefined}).toString(),'');
});

test('monitor user query replacement keeps app history state without compiler-private router markers',()=>{
  const before={__NA:true,_N:true,__PRIVATE_NEXTJS_INTERNALS_TREE:{old:true},monitorListClass:'c1',monitorPupil:'p1',existing:{top:12}};
  assert.deepEqual(monitorUserHistoryState(before),{monitorListClass:'c1',monitorPupil:'p1',existing:{top:12}});
  assert.equal(before.__NA,true);
  assert.equal(monitorUserHistoryState(null),null);
});

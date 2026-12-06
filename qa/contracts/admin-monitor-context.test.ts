import {test} from 'node:test';
import assert from 'node:assert/strict';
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

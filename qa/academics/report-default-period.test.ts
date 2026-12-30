import assert from 'node:assert/strict';
import test from 'node:test';
import {currentTeacherReportPeriod} from '../../apps/web/src/features/academics/report-period';

const year=(yearId:string,yearStart:string,yearEnd:string)=>({yearId,yearStart,yearEnd});
const current=year('active','2026-09-01','2027-07-01');
const previous=year('past','2025-09-01','2026-07-01');

test('W26 only one distinct, authoritative current year defaults to school-year-to-date',()=>{
  assert.deepEqual(currentTeacherReportPeriod('2026-12-30',[previous,current,current]),{from:'2026-09-01',to:'2026-12-30'});
  assert.deepEqual(currentTeacherReportPeriod('2026-09-01',[current]),{from:'2026-09-01',to:'2026-09-01'});
  assert.equal(currentTeacherReportPeriod('2027-07-01',[current]),undefined);
  assert.equal(currentTeacherReportPeriod(null,[current]),undefined);
  assert.equal(currentTeacherReportPeriod('2026-12-30',[]),undefined);
  assert.equal(currentTeacherReportPeriod('2026-12-30',[current,year('overlap','2026-11-01','2027-06-01')]),undefined);
  assert.equal(currentTeacherReportPeriod('2026-12-30',[current,year('active','2026-10-01','2027-07-01')]),undefined);
});

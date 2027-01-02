import {test} from 'node:test';
import assert from 'node:assert/strict';
import type {EnrollmentStop} from '../../packages/contracts/src/index';
import {groupPauseRows,pauseStatus,resumeFact} from '../../apps/web/src/features/finance/admin-pause';
const base={id:'a',studentId:'b',studentNumber:'MA-000001',studentName:'Synthetic',requesterId:'c',lastAttendanceMonth:'2026-11',startMonth:'2026-12',endMonthExclusive:'2027-01',duration:'one_month',state:'approved',reason:'Synthetic',note:null,revision:1,createdAt:'2026-11-30T00:00:00Z',resolvedAt:'2026-11-30T00:00:00Z',canDecide:false,canWithdraw:false} satisfies EnrollmentStop;
test('approved exact one-month resume is a date across year boundary; legacy is only the recorded month',()=>{
 assert.deepEqual(resumeFact(base,'de'),{label:'Wiederaufnahme ab',value:'01.01.2027'});
 assert.deepEqual(resumeFact({...base,endMonthExclusive:'2027-02'},'de'),{label:'Erfasster Wiederaufnahmemonat',value:'Februar 2027'});
 assert.deepEqual(resumeFact({...base,duration:'indefinite',endMonthExclusive:null},'de'),{label:'Wiederaufnahme ab',value:'Unbefristet'});
 assert.equal(resumeFact({...base,state:'pending'},'de'),undefined);assert.equal(resumeFact({...base,state:'rejected'},'de'),undefined);
});
test('legacy pending is explicit, new approved status is not a request, duplicate records collapse by ID',()=>{
 assert.equal(pauseStatus(base,'de'),'Pause erfasst');assert.equal(pauseStatus({...base,state:'pending',canDecide:true},'de'),'Älterer Antrag · Klärung erforderlich');
 assert.equal(groupPauseRows([base,base,{...base,id:'d',startMonth:'2027-01'}]).length,2);const current=groupPauseRows([base,base],'2027-01');assert.equal(current[0][0],'2027-01');assert.equal(current[0][1].length,1);
});

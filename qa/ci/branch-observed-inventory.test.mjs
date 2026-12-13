import assert from 'node:assert/strict';
import test from 'node:test';
import {summarizeInventory,readInventoryInputs} from './branch-observed-inventory.mjs';

test('branch inventory reconciles every frozen ID without promoting any subset or inferred case',()=>{
  const report=summarizeInventory(readInventoryInputs());
  assert.deepEqual(Object.fromEntries(Object.entries(report.groups).map(([group,value])=>[group,value.total])),{
    cases:130,bindings:276,scenes:250,regions:181,visual:16,gates:6,
  });
  // Includes 33 actual branch closures and the separately identified frozen G1 fallback.
  assert.equal(report.groups.cases.counts['branch-closed'],34);
  assert.equal(report.groups.cases.rows.filter(row=>row.status==='branch-closed'&&row.verificationMode!=='frozen-fallback').length,33);
  assert.deepEqual(report.groups.cases.rows.filter(row=>row.verificationMode==='frozen-fallback').map(row=>row.id),['UI-T04-09']);
  assert.equal(report.groups.cases.rows.find(row=>row.id==='UI-T10-04')?.status,'branch-closed');
  assert.equal(report.groups.cases.rows.find(row=>row.id==='UI-T02-11')?.status,'branch-closed');
  assert.equal(report.groups.cases.rows.find(row=>row.id==='UI-T07-01')?.status,'branch-closed');
  assert.equal(report.groups.cases.rows.find(row=>row.id==='UI-T03-09')?.status,'branch-closed');
  assert.equal(report.groups.cases.rows.find(row=>row.id==='UI-T02-02')?.status,'branch-closed');
  assert.equal(report.groups.cases.rows.find(row=>row.id==='UI-T09-09')?.status,'branch-closed');
  assert.equal(report.groups.cases.rows.find(row=>row.id==='UI-T11-01')?.status,'branch-closed');
  assert.equal(report.groups.cases.rows.find(row=>row.id==='UI-T04-02')?.status,'branch-closed');
  assert.equal(report.groups.cases.rows.find(row=>row.id==='UI-T05-02')?.status,'branch-closed');
  assert.equal(report.groups.cases.counts['owner-deferred'],0);
  assert.equal(report.groups.cases.counts['externally-blocked'],2);
  assert.equal(report.groups.bindings.counts.partial,100);
  assert.equal(report.groups.scenes.counts.partial,80);
  for(const id of ['W-037-invoice-correction','W-027-class-roster','W-027-transfer-rollover','W-021-staff-assignment-editor']){
    assert.equal(report.groups.scenes.rows.find(row=>row.id===id)?.status,'partial');
  }
  assert.equal(report.groups.regions.counts.partial,76);
  for(const group of ['bindings','scenes','regions','visual','gates']){
    assert.equal(report.groups[group].counts['branch-closed'],0);
    assert.equal(report.groups[group].counts.unreconciled+report.groups[group].counts.partial,report.groups[group].total);
  }
  assert.equal(report.groups.gates.counts.partial,5);
  assert.equal(report.groups.gates.rows.find(row=>row.id==='G2')?.status,'partial');
  assert.equal(report.exactGaps.find(row=>row.id==='G2')?.status,'known-missing-verification');
  assert.equal(report.groups.cases.rows.find(row=>row.id==='UI-T04-05')?.status,'branch-closed');
  assert.equal(report.groups.cases.rows.find(row=>row.id==='UI-T04-10')?.status,'branch-closed');
  assert.equal(report.groups.cases.rows.find(row=>row.id==='UI-T04-03')?.status,'branch-closed');
  for(const id of ['UI-T02-09','UI-T02-01','UI-T06-10','UI-T09-08','UI-T10-06','UI-T01-08','UI-T02-03','UI-T06-06','UI-T08-03','UI-T06-04','UI-T04-06','UI-T09-11','UI-T07-05','UI-T05-03','UI-T11-09','UI-T02-05']){
    assert.equal(report.groups.cases.rows.find(row=>row.id===id)?.status,'branch-closed');
    assert.equal(report.exactGaps.some(row=>row.id===id),false);
  }
  for(const id of ['UI-T01-07','UI-T03-05','UI-T03-06','UI-T03-07']){
    assert.equal(report.groups.cases.rows.find(row=>row.id===id)?.status,'partial');
  }
  assert.equal(report.groups.cases.counts.partial,45);
  assert.equal(report.groups.cases.counts.unreconciled,49);
  assert.equal(report.observationOnly,true);
});
test('unknown, repeated or mislabeled IDs cannot be silently included in observed evidence',()=>{
  for(const [id,message] of [['invented',/Unknown observed ID/],['AK-025',/Duplicate observed ID/]]){
    const value=readInventoryInputs();
    value.observed.groups.bindings['wide-voice'].push(id);
    assert.throws(()=>summarizeInventory(value),message);
  }
  const value=readInventoryInputs();
  value.observed.exactGaps[0].status='passed';
  assert.throws(()=>summarizeInventory(value),/Unknown gap classification/);
});

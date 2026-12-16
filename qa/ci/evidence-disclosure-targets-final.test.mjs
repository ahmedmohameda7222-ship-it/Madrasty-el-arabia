import assert from 'node:assert/strict';
import test from 'node:test';
import {androidMatrix} from './android-selection.mjs';
import {disclosureSources,exactInvoiceDisclosureWitness,nativeDisclosureMarkers} from './evidence-disclosure-targets-final.mjs';
test('exact source matrix covers the existing disclosures with no invented More',()=>{
  const rows=disclosureSources();
  assert.equal(rows.length,15);
  for(const field of ['key','artifact','job'])assert.equal(new Set(rows.map(row=>row[field])).size,15);
  for(const owner of ['class','homework','invoice']){
    assert.deepEqual(rows.filter(row=>row.kind==='web'&&row.owner===owner).map(row=>row.profile),['ios','android','web']);
    const native=rows.filter(row=>row.kind==='native'&&row.owner===owner);
    assert.deepEqual(native.map(row=>row.width),[320,390]);
    for(const source of native)
      assert.equal(androidMatrix('authenticated-full').include.filter(row=>row.width===source.width&&row.journey===source.method).length,1);
  }
  assert.equal(rows.filter(row=>row.sidecar).length,3);
  assert.ok(rows.every(row=>!row.key.includes('more')));
});
test('bilingual Invoice History witness binds six exact opens, no writes and the original crops',()=>{
  const source=disclosureSources().find(row=>row.key==='invoice-history-disclosure-android');
  const captures=source.screenshots.map((path,index)=>({path,sha256:String(index).repeat(64)}));
  const disclosure=(locale,open)=>({nativeOpen:open,nativeSummary:true,
    accessibleName:locale==='ar'?'حركات كشف الحساب':'Buchungsvorgänge',chromiumExpanded:open});
  const baseline={caseId:'UI-T02-03',scope:'F15 Guardian web invoice HISTORY only',adapter:'android',requests:6,writes:[],captures,
    samples:['de','ar'].flatMap(locale=>['label','center','keyboard'].map(input=>({
      locale,input,width:324,height:56,labelAndCenterDistinct:true,oneToggle:true,authorizedSameInvoice:true,hiddenSibling:true,
      callerUnchanged:true,collapsed:disclosure(locale,false),expanded:disclosure(locale,true),
    })))};
  exactInvoiceDisclosureWitness(source,baseline,captures);
  assert.throws(()=>exactInvoiceDisclosureWitness(source,{...baseline,requests:7},captures));
  assert.throws(()=>exactInvoiceDisclosureWitness(source,{...baseline,writes:['PUT']},captures));
  assert.throws(()=>exactInvoiceDisclosureWitness(source,{...baseline,samples:baseline.samples.map(x=>({...x,height:55}))},captures),/hit rectangle/);
  assert.throws(()=>exactInvoiceDisclosureWitness(source,baseline,captures.toReversed()),/runtime witness/);
  assert.throws(()=>exactInvoiceDisclosureWitness(source,{...baseline,samples:baseline.samples.map(x=>({...x,expanded:{...x.expanded,chromiumExpanded:false}}))},captures));
  const safari=disclosureSources().find(row=>row.key==='invoice-history-disclosure-ios');
  const safariCaptures=safari.screenshots.map((path,index)=>({path,sha256:String(index).repeat(64)}));
  const safariWitness={...baseline,adapter:'ios',captures:safariCaptures,samples:baseline.samples.map(x=>({...x,
    collapsed:{...x.collapsed,chromiumExpanded:null},expanded:{...x.expanded,chromiumExpanded:null}}))};
  exactInvoiceDisclosureWitness(safari,safariWitness,safariCaptures);
  assert.throws(()=>exactInvoiceDisclosureWitness(safari,{...safariWitness,samples:safariWitness.samples.map(x=>({...x,expanded:{...x.expanded,nativeSummary:false}}))},safariCaptures));
});
test('Native Invoice requires its exact signed route/no-write observation and selected method',()=>{
  const source=disclosureSources().find(row=>row.key==='native-invoice-320');
  const base='2026-12-12T19:00:';
  const job={steps:[{name:'Verify the exact authenticated emulator method',status:'completed',conclusion:'success',
    started_at:base+'00.000Z',completed_at:base+'08.000Z'}]};
  const lines=[
    'Verified native HTTPS configuration and 320dp viewport; running real Android Auth and Compose tests',
    'Verified private native fixture; starting exact Android method '+source.method,
    'Verified three exact signed Native invoice-history opens and no finance write.',
    'Verified 1/1 selected real authenticated Android journeys',
  ];
  const log=lineArray=>lineArray.map((text,index)=>base+'0'+index+'.000Z '+text).join('\n');
  nativeDisclosureMarkers(job,log(lines),source);
  assert.throws(()=>nativeDisclosureMarkers(job,log(lines.filter((_,index)=>index!==2)),source),/authority/);
  assert.throws(()=>nativeDisclosureMarkers(job,log(lines).replace(source.method,'unrelated'),source));
  assert.throws(()=>nativeDisclosureMarkers(job,log([...lines,lines[2]]),source),/authority/);
});

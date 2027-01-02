import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';

const read=path=>JSON.parse(readFileSync(path,'utf8'));
test('guard work accounts for all exact direct consumers without treating inherited source as passing',()=>{
  const plan=read('docs/superpowers/plans/native-ui-v3-task-registry.json');
  const scope=read('docs/execution/v3-vertical-guard-consumers.json');
  const observations=read('docs/execution/v3-observed-case-map.json');
  assert.equal(scope.mode,'direct-branch-observations-only');
  assert.deepEqual(Object.keys(scope.cases),['UI-T04-04','UI-T04-05']);
  for(const [id,value] of Object.entries(scope.cases)){
    const rows=plan.consumer_bindings.filter(row=>row.case_ids.includes(id));
    const direct=rows.filter(row=>row.direct_case_ids.includes(id)).map(row=>row.file_id).sort();
    assert.deepEqual(Object.keys(value),['observed','open']);
    assert.deepEqual([...Object.keys(value.observed),...Object.keys(value.open)].sort(),direct);
    assert.deepEqual([direct.length,rows.length-direct.length],id==='UI-T04-04'?[8,97]:[13,12]);
    assert.ok([...Object.values(value.observed),...Object.values(value.open)].every(note=>typeof note==='string'&&note.length>10));
    assert.ok(observations.partial[id] || observations.branchClosed[id]);
    if(Object.keys(value.open).length){
      assert.ok(observations.partial[id]);
      assert.ok(!observations.branchClosed[id]);
    }
  }
});

test('the 12 pending-case inherited associations are mapped separately from direct evidence and completion',()=>{
  const plan=read('docs/superpowers/plans/native-ui-v3-task-registry.json');
  const scope=read('docs/execution/v3-vertical-pending-inherited.json');
  assert.equal(scope.case,'UI-T04-05');
  assert.equal(scope.mode,'inherited-associations-only');
  assert.deepEqual(Object.keys(scope.groups),['mapped-caller','equivalent-guard-owner','only-if-condition-applies','additional-runtime-needed']);
  const expected=plan.consumer_bindings
    .filter(x=>x.case_ids.includes(scope.case)&&!x.direct_case_ids.includes(scope.case)).map(x=>x.file_id).sort();
  const actual=Object.values(scope.groups).flatMap(Object.entries);
  assert.equal(actual.length,12);
  assert.deepEqual(actual.map(([id])=>id).sort(),expected);
  assert.ok(actual.every(([,note])=>typeof note==='string'&&note.length>30));
});

test('all 25 inherited dirty-edit Web callers are mapped to actual owners, never passed by routing alone',()=>{
  const plan=read('docs/superpowers/plans/native-ui-v3-task-registry.json');
  const scope=read('docs/execution/v3-vertical-dirty-route-map.json');
  assert.equal(scope.case,'UI-T04-04');
  assert.equal(scope.mode,'inherited-web-caller-mapping-only');
  assert.deepEqual(Object.keys(scope.groups),['runtime-mapped','read-only-in-scope','separate-held-observation','client-owner-mapping-needed']);
  const expected=plan.consumer_bindings
    .filter(x=>x.case_ids.includes(scope.case)&&!x.direct_case_ids.includes(scope.case)&&x.file_id.startsWith('WR-'));
  const actual=Object.values(scope.groups).flatMap(Object.entries);
  assert.equal(actual.length,25);
  assert.deepEqual(actual.map(([id])=>id).sort(),expected.map(x=>x.file_id).sort());
  for(const [id,note] of actual){
    const row=expected.find(x=>x.file_id===id);
    const source=readFileSync(row.path,'utf8');
    if(note.component==='FamilyImport'){ // Historical inherited route: owner retired the UI, not the backend.
      assert.match(source,/mayUse\(session,"students.manage"\)/);
      assert.match(source,/if\(!allowed\)notFound\(\);[\s\S]*redirect\(`\/\$\{locale.data\}\/school\/students`\)/);
      assert.doesNotMatch(source,/import[^\n]*\bFamilyImport\b/);
    }else assert.match(source,new RegExp('import[^\n]*\\b'+note.component+'\\b'));
    assert.doesNotMatch(source,/^\s*["']use client["']/);
    assert.ok(note.note.trim().length>30);
  }
});

test('Finance shell closure maps the exact 11 direct and 13 inherited associations without inventing scope evidence',()=>{
  const plan=read('docs/superpowers/plans/native-ui-v3-task-registry.json');
  const scope=read('docs/execution/v3-vertical-finance-caller-map.json');
  assert.equal(scope.case,'UI-T03-09');
  assert.equal(scope.mode,'selected-invoice-caller-mapping-only');
  const rows=plan.consumer_bindings.filter(x=>x.case_ids.includes(scope.case));
  for(const [key,direct,count] of [['direct',true,11],['inherited',false,13]]){
    assert.equal(Object.keys(scope[key]).length,count);
    assert.deepEqual(Object.keys(scope[key]).sort(),rows.filter(x=>x.direct_case_ids.includes(scope.case)===direct).map(x=>x.file_id).sort());
    assert.ok(Object.values(scope[key]).every(note=>note.length>30));
  }
  assert.ok(scope.genuinelyRemaining.some(note=>note.includes('quick')));
});

test('all non-route inherited T04-04 associations map to distinct owners without qualifying runtime',()=>{
  const plan=read('docs/superpowers/plans/native-ui-v3-task-registry.json');
  const scope=read('docs/execution/v3-vertical-dirty-inherited.json');
  assert.equal(scope.case,'UI-T04-04');
  assert.equal(scope.mode,'associate-nonroute-owners-without-qualification');
  const relevant=plan.consumer_bindings.filter(row=>row.case_ids.includes(scope.case)&&
    !row.direct_case_ids.includes(scope.case)&&!row.file_id.startsWith('WR-'));
  const listed=Object.values(scope.groups).flatMap(group=>group.ids);
  assert.equal(listed.length,72);
  assert.equal(new Set(listed).size,72);
  assert.deepEqual(listed.sort(),relevant.map(row=>row.file_id).sort());
  assert.deepEqual(scope.groups['exact-existing-selected-slice'].ids,['AK-049','AK-062']);
  assert.ok(Object.values(scope.groups).every(group=>group.note.length>50));
});

test('the preserved native PublicationDraftExit trace is not a planned changed-consumer binding',()=>{
  const plan=read('docs/superpowers/plans/native-ui-v3-task-registry.json');
  const frozen=read('docs/design/native-ui-acceptance-registry-v3.json');
  for(const id of ['UI-T04-04','UI-T04-05']){
    const row=frozen.cases.find(item=>item.id===id);
    assert.ok(row.trace_assertions.some(assertion=>assertion.file_ids.includes('AK-030')));
    assert.ok(!plan.consumer_bindings.some(binding=>binding.file_id==='AK-030'&&binding.case_ids.includes(id)));
  }
});

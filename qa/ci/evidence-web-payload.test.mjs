import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {test} from 'node:test';
import {verifyWebEvidencePayload} from './evidence-web-payload.mjs';

const candidate='a'.repeat(40);
const path='qa-artifacts/ui-after/actual-picker.png';
const png=Buffer.alloc(40);
Buffer.from('89504e470d0a1a0a','hex').copy(png);
const payload={candidate,lane:'guardian-scope-webkit',engine:'webkit',project:'webkit',selected:1,passed:1,
  selectionDigests:['b'.repeat(64)],screenshots:[{path,sha256:createHash('sha256').update(png).digest('hex')}]};
const locked={lane:payload.lane,engine:payload.engine,project:payload.project,requiredCount:1,
  selectionDigests:payload.selectionDigests,requiredPngs:[path]};
const proof={candidate,digest:'sha256:'+'c'.repeat(64)};
const readPng=()=>png;

test('a passed Web artifact needs the exact candidate, selection identities and all required screenshot bytes',()=>{
  const ok=verifyWebEvidencePayload({payload,locked,proof,readPng});
  assert.equal(ok.requiredPngs,1);
  assert.equal(ok.selected,1);
  for(const edited of [
    {...payload,candidate:'d'.repeat(40)},
    {...payload,lane:'something-else'},
    {...payload,selectionDigests:['d'.repeat(64)]},
    {...payload,passed:0},
    {...payload,screenshots:[]},
    {...payload,screenshots:[...payload.screenshots,...payload.screenshots]},
    {...payload,screenshots:[{...payload.screenshots[0],path:'../private.png'}]},
  ])assert.throws(()=>verifyWebEvidencePayload({payload:edited,locked,proof,readPng}));
  assert.throws(()=>verifyWebEvidencePayload({payload,locked,proof,readPng:()=>Buffer.from('not PNG')}));
  assert.throws(()=>verifyWebEvidencePayload({payload,locked,proof,readPng:()=>Buffer.concat([png,Buffer.from('tampered')])}));
});

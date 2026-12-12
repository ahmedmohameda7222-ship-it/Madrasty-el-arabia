import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';

const digestPattern=/^[a-f0-9]{64}$/;
const screenshotPath=/^qa-artifacts\/ui-after\/[a-zA-Z0-9_-]+[.]png$/;
const pngPrefix=Buffer.from('89504e470d0a1a0a','hex');

// Takes a manifest and files read from the same independently verified upload.
// Passing this verifier proves this producer's *bounded* observations only;
// scope-wide case approval still needs the assertion/consumer/profile ledger.
export function verifyWebEvidencePayload({payload,locked,proof,readPng}){
  assert.match(proof.candidate,/^[a-f0-9]{40}$/,'full candidate SHA is required');
  assert.match(proof.digest,/^sha256:[a-f0-9]{64}$/,'trusted archive digest is required');
  assert.equal(payload.candidate,proof.candidate);
  for(const key of ['lane','engine','project'])assert.equal(payload[key],locked[key],key);
  assert.ok(Number.isInteger(locked.requiredCount)&&locked.requiredCount>0);
  assert.equal(payload.selected,locked.requiredCount,'wrong selected count');
  assert.equal(payload.passed,locked.requiredCount,'required tests did not pass');
  assert.ok(Array.isArray(locked.selectionDigests)&&locked.selectionDigests.length>0&&locked.selectionDigests.every(value=>digestPattern.test(value)));
  assert.deepEqual(payload.selectionDigests,locked.selectionDigests,'wrong exact test identities');
  assert.ok(Array.isArray(locked.requiredPngs)&&new Set(locked.requiredPngs).size===locked.requiredPngs.length);
  assert.ok(Array.isArray(payload.screenshots));
  assert.deepEqual(payload.screenshots.map(item=>item.path).sort(),[...locked.requiredPngs].sort(),'wrong mandatory screenshots');
  for(const {path,sha256} of payload.screenshots){
    assert.match(path,screenshotPath,'unapproved screenshot path');
    assert.match(sha256,digestPattern);
    const bytes=readPng(path);
    assert.ok(Buffer.isBuffer(bytes)&&bytes.length>=33&&bytes.length<=12*1024*1024&&bytes.subarray(0,8).equals(pngPrefix),'invalid PNG');
    assert.equal(createHash('sha256').update(bytes).digest('hex'),sha256,'screenshot hash differs from producer manifest');
  }
  return Object.freeze({candidate:proof.candidate,lane:payload.lane,selected:payload.selected,requiredPngs:locked.requiredPngs.length,archiveDigest:proof.digest});
}

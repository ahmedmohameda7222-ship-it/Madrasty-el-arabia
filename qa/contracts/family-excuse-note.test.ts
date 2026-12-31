import assert from "node:assert/strict";
import { test } from "node:test";
import { hasUnsentAttendance } from "../../apps/web/public/attendance-vault.mjs";
import { familyExcuseInput, familyExcuseCommandReceipt } from "../../packages/contracts/src/attendance/excuses";
const child="00000000-0000-4000-8000-000000000001";
const id="00000000-0000-4000-8000-000000000002";
const base={schoolDate:"2026-12-30",reason:"  QA reason  "};
test("W12 optional private note is trimmed, bounded, and omitted for legacy commands",()=>{
  assert.deepEqual(familyExcuseInput.parse(base),{schoolDate:base.schoolDate,reason:"QA reason"});
  assert.deepEqual(familyExcuseInput.parse({...base,note:"  إضافات QA  "}),{schoolDate:base.schoolDate,reason:"QA reason",note:"إضافات QA"});
  assert.equal(familyExcuseInput.safeParse({...base,note:"a".repeat(501)}).success,false);
  assert.equal(familyExcuseInput.safeParse({...base,reason:"",note:"note only"}).success,false);
});
test("W12 immutable command receipt must never retain sensitive note or reason",()=>{
  const parsed=familyExcuseCommandReceipt.parse({id,studentId:child,schoolDate:base.schoolDate,reason:"private reason",note:"private note",state:"pending",revision:1,rowRevision:2,submittedAt:"2026-12-30T12:00:00.000Z",withdrawable:true});
  assert.equal(Object.hasOwn(parsed,"reason"),false);
  assert.equal(Object.hasOwn(parsed,"note"),false);
});

test("W12 note-only device drafts remain unsent and legacy reason-only records are compatible",()=>{
  assert.equal(hasUnsentAttendance({kind:"excuse",reason:"",note:" QA "}),true);
  assert.equal(hasUnsentAttendance({kind:"excuse",reason:"QA reason"}),true);
  assert.equal(hasUnsentAttendance({kind:"excuse",reason:"",note:"  "}),false);
  assert.equal(hasUnsentAttendance({kind:"excuse",reason:""}),false);
});

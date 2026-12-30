import {test} from 'node:test';
import assert from 'node:assert/strict';
import {homeworkCreate,homeworkEntry} from '../../packages/contracts/src/academics/homework';
import {homeworkGradeRow,homeworkGradingItem} from '../../packages/contracts/src/academics/gradebook';
import {importPreviewRowSchema} from '../../packages/contracts/src/school/imports';
import {broadcastDraft,broadcastPreview,broadcastReceipt,broadcastSent} from '../../packages/contracts/src/comms/broadcasts';
import {cashbookMonth,financeLedgerEntry} from '../../packages/contracts/src/finance/cashbook';
import {queueItemSchema} from '../../packages/contracts/src/school/work-queues';

// Release evidence: do not infer missing data from unrelated fields. These tests
// intentionally pin the reviewed current contract, not hypothetical new fields.
const keys=(schema:{shape:Record<string,unknown>})=>Object.keys(schema.shape);
test('current W09/10/27 contracts distinguish nullable score from missing submission/publication evidence',()=>{
 for(const field of ['title','instructions','lessonId','issuedOn','dueOn','offeringId'])assert.ok(keys(homeworkCreate).includes(field));
 for(const field of ['attachmentIds','publishAt','submissionStatus'])assert.ok(!keys(homeworkCreate).includes(field));
 assert.ok(keys(homeworkEntry).includes('score'));
 assert.ok(keys(homeworkGradeRow).includes('score'));assert.ok(keys(homeworkGradeRow).includes('visible'));
 assert.ok(!keys(homeworkGradeRow).includes('submissionStatus'));assert.ok(!keys(homeworkGradeRow).includes('attachmentIds'));
 assert.ok(keys(homeworkGradingItem).includes('graded'));assert.ok(keys(homeworkGradingItem).includes('total'));
});
test('current W13 import and W20 queue expose single issue and typed target only, not fabricated multiple-error/count projections',()=>{
 assert.ok(keys(importPreviewRowSchema).includes('reason'));assert.ok(keys(importPreviewRowSchema).includes('column'));assert.ok(!keys(importPreviewRowSchema).includes('issues'));
 assert.ok(keys(queueItemSchema).includes('target'));assert.ok(!keys(queueItemSchema).includes('unmarkedCount'));
});
test('current W22 publication receipt and delivery contracts are distinct; W29 cash and ledger are distinct',()=>{
 assert.deepEqual(keys(broadcastDraft).sort(),['audience','copy']);
 assert.ok(keys(broadcastPreview).includes('counts'));assert.ok(keys(broadcastPreview).includes('expiresAt'));
 assert.deepEqual(keys(broadcastReceipt).sort(),['publicationId','recipientCount']);
 assert.ok(keys(broadcastSent).includes('dispatch'));assert.ok(keys(broadcastSent).includes('emailDelivery'));
 assert.ok(keys(cashbookMonth).includes('openingMinor'));assert.ok(keys(cashbookMonth).includes('closingMinor'));
 assert.ok(keys(financeLedgerEntry).includes('channel'));assert.ok(keys(financeLedgerEntry).includes('receiptId'));assert.ok(!keys(financeLedgerEntry).includes('bankOpeningMinor'));
});

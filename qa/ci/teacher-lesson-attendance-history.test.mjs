import {test} from 'node:test';
import assert from 'node:assert/strict';
import {validateTeacherHistory,appendTeacherHistory} from '../../apps/web/src/features/attendance/lesson-ui-model.ts';
const counts={present:2,late:1,absent_unexcused:0,absent_excused:1,unmarked:0};
const first={slotId:'b',schoolDate:'2026-12-30',start:720,sheetId:'s1',state:'approved',counts};
const second={...first,slotId:'a',start:660,sheetId:'s2'};
const third={...first,slotId:'b',schoolDate:'2026-12-29',sheetId:'s3'};
test('approved exact date+slot history requires a counted saved sheet, not a draft',()=>{assert.equal(validateTeacherHistory([first,second,third]),true);assert.equal(validateTeacherHistory([first,{...third,state:'open'}]),false);assert.equal(validateTeacherHistory([{...first,sheetId:null}]),false);assert.equal(validateTeacherHistory([{...first,counts:null}]),false);assert.equal(validateTeacherHistory([first,{...first,sheetId:'again'}]),false);});
test('chronology and cursor append never duplicate or reorder previously confirmed records',()=>{assert.equal(validateTeacherHistory([third,first]),false);assert.deepEqual(appendTeacherHistory([first,second],[third]),[first,second,third]);assert.equal(appendTeacherHistory([first,second],[first]),undefined);assert.equal(appendTeacherHistory([third],[second]),undefined);});

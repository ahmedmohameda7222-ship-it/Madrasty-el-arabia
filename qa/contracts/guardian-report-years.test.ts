import assert from "node:assert/strict";
import {test} from "node:test";
import {scopedAcademicReportQuery,chooseReportYear} from "../../packages/contracts/src/academics/reports";
const id="00000000-0000-4000-8000-000000000001",old="00000000-0000-4000-8000-000000000002";
const years=[{id,startsOn:"2026-09-01",endsExclusive:"2027-07-01",current:true},{id:old,startsOn:"2025-09-01",endsExclusive:"2026-07-01",current:false}];
test("year query cannot mix client-supplied dates or subjects; teacher legacy query remains valid",()=>{
 assert.ok(scopedAcademicReportQuery.safeParse({yearId:id}).success);
 assert.equal(scopedAcademicReportQuery.safeParse({yearId:id,from:"2026-09-01",to:"2026-12-01"}).success,false);
 assert.equal(scopedAcademicReportQuery.safeParse({yearId:id,subjectId:old}).success,false);
 assert.ok(scopedAcademicReportQuery.safeParse({from:"2026-09-01",to:"2026-12-01",subjectId:id}).success);
});
test("year selection respects authorized explicit year, current year, unique legacy range, and empty history",()=>{
 assert.equal(chooseReportYear(years),id);assert.equal(chooseReportYear(years,old),old);
 assert.equal(chooseReportYear(years,"unknown"),undefined);
 assert.equal(chooseReportYear(years,undefined,{from:"2025-10-01",to:"2025-11-01"}),old);
 assert.equal(chooseReportYear(years,undefined,{from:"2025-10-01",to:"2026-11-01"}),undefined);
 assert.equal(chooseReportYear([]),undefined);
});

import assert from "node:assert/strict";
import {test} from "node:test";
import {officialStudentNumberKey,reservedOfficialStudentNumber,officialNumberAvailabilityInput,officialNumberAvailabilitySchema,createFamilyChildInput} from "../../packages/contracts/src/school/families";

test("official number comparison normalizes numeric aliases but preserves display references",()=>{
  for(const alias of ["012","١٢","۰۰۱۲","\u00a00012\t"])assert.equal(officialStudentNumberKey(alias),"n:12");
  assert.equal(officialStudentNumberKey("۰٠0"),"n:0");
  assert.notEqual(officialStudentNumberKey("Ref-A"),officialStudentNumberKey("ref-a"));
  assert.equal(officialStudentNumberKey("A-٠١٢"),"t:A-٠١٢");
  assert.equal(reservedOfficialStudentNumber("ma-٠٠٠١٢٣"),true);
  assert.equal(reservedOfficialStudentNumber("MA-1"),false);
  assert.equal(createFamilyChildInput.parse({displayName:"Synthetic",officialNumber:"00012"}).officialNumber,"00012");
});
test("availability accepts bounded request-local numbers and only position-aligned booleans",()=>{
  assert.deepEqual(officialNumberAvailabilityInput.parse({officialNumbers:[" 009 ","٩"]}),{officialNumbers:["009","٩"]});
  assert.equal(officialNumberAvailabilityInput.safeParse({officialNumbers:[]}).success,false);
  assert.equal(officialNumberAvailabilityInput.safeParse({officialNumbers:[" "]}).success,false);
  assert.equal(officialNumberAvailabilityInput.safeParse({officialNumbers:Array(51).fill("1")}).success,false);
  assert.equal(officialNumberAvailabilityInput.safeParse({officialNumbers:["1"],pupilId:"unauthorized"}).success,false);
  assert.deepEqual(officialNumberAvailabilitySchema.parse({available:[false,true]}),{available:[false,true]});
  assert.equal(officialNumberAvailabilitySchema.safeParse({available:[false],pupilId:"forbidden"}).success,false);
});

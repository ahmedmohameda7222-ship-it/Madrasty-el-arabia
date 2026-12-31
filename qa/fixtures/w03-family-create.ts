import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {familyGroupDetail,familyGroupSummary} from "../../packages/contracts/src/school/families";
import {fixtureApi} from "../support/api";
import type {setUpCalendar} from "./calendar";
import type {FixtureSchool} from "./school";

export async function w03FamilyCreation(school:FixtureSchool,adminToken:string,calendar:Awaited<ReturnType<typeof setUpCalendar>>){
 const {year,command}=calendar;
 // A new class avoids changing the attendance/academic fixture roster.
 const classroom=await command("/school/classes","w03-owner-family-class",{yearId:year.id,code:"QA_W03",nameAr:"فصل التسجيل",nameDe:"Aufnahmeklasse W03",capacity:10});
 const prefix="QA W03 "+randomUUID().slice(0,8);
 const scenarios=[{family:prefix+" Einfach",adults:[prefix+" Mutter A"],children:[prefix+" Kind A"],approved:[1],pending:[0],placed:[true]},
  {family:prefix+" Erweitert",adults:[prefix+" Mutter B",prefix+" Vater B"],children:[prefix+" Kind B",prefix+" Kind C"],approved:[1,2],pending:[1,0],placed:[true,false]}];
 const auth={token:adminToken,persona:"admin" as const};
 const find=async(name:string)=>familyGroupSummary.array().parse((await fixtureApi(school,`/school/families?limit=100&query=${encodeURIComponent(name)}`,auth)).payload.data).filter(row=>row.displayName===name);
 const detail=async(id:string)=>familyGroupDetail.parse((await fixtureApi(school,`/school/families/${id}`,auth)).payload.data);
 for(const draft of scenarios)assert.deepEqual(await find(draft.family),[]);
 return {auth,find,detail,acceptance:{yearId:year.id,yearLabel:`${year.startsOn} – ${year.endsExclusive}`,classId:classroom.id,classCode:classroom.code,className:classroom.nameDe,scenarios}};
}

import {randomUUID} from "node:crypto";
import assert from "node:assert/strict";
import {setUpCalendar} from "./calendar";
import type {FixtureSchool} from "./school";
import {fixtureApi} from "../support/api";

// The plus-icon presentation tests need a real nonempty inbox. A confirmed
// empty inbox instead exposes one labeled primary start action (W21).
export async function provisionPopulatedInboxEntry(school:FixtureSchool){
  const token=await school.bearer("guardian-de","guardian"),auth={token,persona:"guardian" as const};
  const admin=await school.bearer("admin","admin");
  await setUpCalendar(school,admin);
  const contacts=(await fixtureApi(school,"/directory?view=mine&limit=100",auth)).payload.data;
  const target=contacts.find((row:{role:string;target?:unknown})=>row.role==="teacher"&&row.target)?.target;
  assert.ok(target,"An authorized teacher is required for the nonempty inbox fixture.");
  const key=randomUUID();
  await fixtureApi(school,"/threads",{...auth,method:"POST",key,status:[200,201],body:{target,firstMessage:{clientMessageId:key,body:"QA populated inbox entry"}}});
  const rows=(await fixtureApi(school,"/threads?limit=30&includeEmpty=false&archived=false",auth)).payload.data;
  assert.ok(rows.some((row:{id:string})=>!!row.id),"Expected actual signed nonempty inbox.");
  return token;
}

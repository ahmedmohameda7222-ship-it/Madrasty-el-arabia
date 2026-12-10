import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { setUpCalendar } from "../fixtures/calendar";
import { schoolFixtures, type Persona, type Principal } from "../fixtures/school";
import { fixtureApi } from "../support/api";

type Contact = { id: string; role: string; displayName: string | null; contexts: {id:string}[]; workEmail?: string | null; workPhone?: string | null; target: { kind: "person" | "office"; id: string } };

test("directory and initiation enforce current persona-specific contact scope", async () => {
 const school=schoolFixtures();
 try {
  const admin=await school.bearer("admin","admin");
  await setUpCalendar(school,admin);
  const actors:[Principal,Persona][]=[["guardian-ar","guardian"],["teacher","teacher"],["admin","admin"]];
  const allowed=new Map<string,Contact[]>();
  for(const [principal,persona] of actors){
   const token=principal==="admin"?admin:await school.bearer(principal,persona);
   const contacts:Contact[]=(await fixtureApi(school,"/directory?limit=100",{token,persona})).payload.data;
   allowed.set(persona,contacts);
   const offices=contacts.filter(c=>c.target.kind==="office");
   assert.equal(offices.length,persona==="admin"?0:1);
   if(persona!=="admin")assert.equal(offices[0].target.id,"student_affairs");
   if(persona==="guardian")assert.ok(contacts.every(c=>c.role==="teacher"||c.target.kind==="office"));
   if(persona==="teacher")assert.ok(contacts.every(c=>["teacher","guardian"].includes(c.role)||c.target.kind==="office"));
   for(const c of contacts){
    const body={target:c.target,...(persona==="admin"?{sendAs:"personal"}:{})};
    const first=await fixtureApi(school,"/threads",{token,persona,method:"POST",key:randomUUID(),body});
    const second=await fixtureApi(school,"/threads",{token,persona,method:"POST",key:randomUUID(),body});
    assert.equal(first.payload.data.threadId,second.payload.data.threadId);
   }
  }
  const guardian=await school.bearer("guardian-ar","guardian");
  // Earlier suites intentionally add a valid support and subject assignment
  // for Johannes in class A. His display name is not evidence of disallowed scope.
  const guardianIds=new Set(allowed.get("guardian")!.map(c=>c.id));
  const denied=allowed.get("admin")!.filter(c=>!guardianIds.has(c.id));
  assert.ok(denied.length>0);
  for(const contact of denied){
   await fixtureApi(school,"/directory/"+contact.id,{token:guardian,persona:"guardian",status:404});
   await fixtureApi(school,"/threads",{token:guardian,persona:"guardian",method:"POST",key:randomUUID(),body:{target:contact.target},status:404});
  }
 }finally{await school.close();}
});

test("recommended contacts prioritize the assigned teacher, all people retains the same authorization, and pagination does not omit contacts", async () => {
  const school = schoolFixtures();
  try {
    const admin = await school.bearer("admin", "admin");
    const {apple}=await setUpCalendar(school, admin);
    const token = await school.bearer("guardian-ar", "guardian");
    const request = (path: string) => fixtureApi(school, path, { token, persona: "guardian" });
    const mine: Contact[] = (await request("/directory?view=mine&limit=100")).payload.data;
    assert.equal(mine[0]?.role, "teacher", "assigned teachers precede administration");
    assert.ok(mine.some(c => c.displayName === "يوسف عبد الرحمن محمود"));
    assert.ok(mine.filter(c=>c.role==="teacher").every(c=>c.contexts.length>0));
    // Search and paging cannot widen current assignment scope.
    assert.ok(mine.every(c=>c.contexts.every(context=>context.id===apple.id)));
    // Independent teacher-assignment projection: all current primary/subject/
    // support teachers for this class must be visible, not teachers of unrelated classes.
    const assigned=(await fixtureApi(school,`/school/classes/${apple.id}/assignments`,{token:admin})).payload.data;
    const directIds=new Set(assigned.map((a:{staffId:string})=>a.staffId));
    for(const c of mine)if(c.displayName==="Johannes Peter Schneider")assert.ok(directIds.has(c.id));
    assert.ok(mine.every(c => c.target.kind === "person"));
    const all: Contact[] = (await request("/directory?view=all&limit=100")).payload.data;
    assert.ok(all.every(c=>c.contexts.every(context=>context.id===apple.id)));
    assert.deepEqual(mine.filter(c=>c.role==="teacher").map(c=>c.id),all.filter(c=>c.role==="teacher"&&c.contexts.length>0).map(c=>c.id));
    assert.ok(all.every(c => c.role === "teacher"));
    assert.ok(all.every(c => c.target.kind === "person"));
    assert.ok(!all.some(c => c.displayName === "سلمى عبد الرحمن محمد"), "no self contact");
    const seen: string[] = [];
    let cursor: string | undefined;
    do {
      const response = (await request("/directory?view=all&limit=2" + (cursor ? "&cursor=" + encodeURIComponent(cursor) : ""))).payload;
      seen.push(...response.data.map((c: Contact) => c.id));
      cursor = response.meta?.nextCursor;
      assert.ok(seen.length <= all.length, "pagination cannot loop or duplicate");
    } while (cursor);
    assert.deepEqual(seen, all.map(c => c.id));
  } finally {
    await school.close();
  }
});

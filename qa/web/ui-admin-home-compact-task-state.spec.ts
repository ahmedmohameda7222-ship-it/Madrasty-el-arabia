import {randomUUID} from "node:crypto";
import {expect,test} from "@playwright/test";
import {workQueuesSchema} from "../../packages/contracts/src/school/work-queues";
import {setUpCalendar} from "../fixtures/calendar";
import {schoolClock as clock} from "../fixtures/clock";
import {schoolFixtures} from "../fixtures/school";
import {fixtureApi} from "../support/api";
import {localOrigin,performanceProduction} from "../support/target";

test("Compact Admin Home rerenders actual confirmed open-task state without fabricated zero or duplicate shortcuts",async({page,context})=>{
 test.setTimeout(150000);const school=schoolFixtures();
 try{
  await school.seed();const admin=await school.bearer("admin","admin"),auth={token:admin,persona:"admin" as const};
  const {berry,ids,command}=await setUpCalendar(school,admin);
  const {payload:staff}=await fixtureApi(school,"/school/staff",auth),{payload:subjects}=await fixtureApi(school,"/school/subjects",auth);
  const teacher=staff.data.find((r:{accountId:string})=>r.accountId===ids["teacher-other"]),subject=subjects.data.find((r:{code:string})=>r.code==="FIQH");
  await command(`/school/classes/${berry.id}/assignments`,"compact-home-complete-b",{staffId:teacher.id,kind:"subject",subjectId:subject.id,from:clock.startsOn,untilExclusive:clock.endsExclusive,capabilities:["academics.plan","academics.log","academics.grade","academics.publish"]});
  const read=async()=>workQueuesSchema.parse((await fixtureApi(school,"/school/work-queues",auth)).payload.data);
  const before=await read();if(before.setupRequired)throw Error("configured fixture required");
  expect(before.queues.find(row=>row.key==="family_imports")).toBeUndefined();
  await context.addCookies([{name:performanceProduction?"__Host-madrasty-session":"madrasty-session",value:admin,url:localOrigin,httpOnly:true,secure:performanceProduction,sameSite:"Lax"}]);
  await page.setViewportSize({width:390,height:844});await page.goto("/de/school/home");
  const tasks=page.locator("[data-admin-home-tasks]");await expect(tasks).toBeVisible({timeout:30000});
  await expect(tasks.getByText("Offene Familienimporte",{exact:true})).toHaveCount(0);
  if(before.queues.every(row=>row.state==="ready"&&row.count===0)&&before.overview?.finance?.outstanding===0&&!before.overview.lessonAttendance?.pendingApprovals)await expect(tasks.getByText("Alles erledigt",{exact:true})).toBeVisible();
  await expect(page.locator("a[data-admin-home-card]")).toHaveCount(4);await expect(page.locator(".admin-start-hero,.admin-start-actions")).toHaveCount(0);
  const id=randomUUID(),csv=["familyKey,familyName,childKey,childName,guardianKey,guardianName,email,communicationLocale,payerCandidate",[id,"QA Compact Family",id+"-child","QA Pupil",id+"-guardian","QA Guardian",id+"@madrasty.invalid","de","yes"].join(",")].join("\n");
  await fixtureApi(school,"/school/family-imports",{...auth,method:"POST",key:id,status:201,body:{fileName:"qa-compact-home.csv",mime:"text/csv",bytesBase64:Buffer.from(csv,"utf8").toString("base64")}});
  const after=await read();if(after.setupRequired)throw Error("configured fixture required");expect(after.queues.find(row=>row.key==="family_imports")).toBeUndefined();expect(after.queues).toEqual(before.queues);
  const response=page.waitForResponse(r=>new URL(r.url()).pathname==="/api/v1/school/work-queues"&&r.ok());
  await page.evaluate(()=>window.dispatchEvent(new FocusEvent("focus")));expect(workQueuesSchema.parse((await (await response).json()).data)).toEqual(after);
  await expect(tasks.getByRole("link",{name:/Offene Familienimporte/})).toHaveCount(0);
  await expect(page.locator('a[href*="family_imports"]')).toHaveCount(0);
  await fixtureApi(school,"/school/work-queues/family_imports",{...auth,status:404});
 }finally{await school.close();}
});

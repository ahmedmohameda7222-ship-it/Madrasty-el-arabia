import {test,expect} from "@playwright/test";
import {randomBytes} from "node:crypto";
import {schoolFixtures} from "../fixtures/school";
import {setUpCalendar} from "../fixtures/calendar";
import {fixtureApi} from "../support/api";
import {localOrigin,performanceProduction} from "../support/target";

test("W04 registration succeeds independently from invitation failure; correcting and reissuing preserves exact family",async({page,context})=>{
 test.setTimeout(180000);
 const school=schoolFixtures();
 try{
  await school.seed();
  const admin=await school.bearer("admin","admin"),{apple,command}=await setUpCalendar(school,admin);
  const family=await command("/school/families","w04-family",{
    displayName:"QA W04 Family",situation:"unknown",
    guardians:[{displayName:"QA W04 Parent A",contactEmail:null,contactPhone:null,correspondenceLocale:"de"},{displayName:"QA W04 Parent B",contactEmail:null,contactPhone:null,correspondenceLocale:"de"}],
    children:["QA W04 Child A","QA W04 Child B"].map(displayName=>({displayName,classId:apple.id,guardianLinks:[{guardianIndex:0,relationship:"mother",approved:true},{guardianIndex:1,relationship:"father",approved:false}]})),
  });
  const read=async(path:string)=>(await fixtureApi(school,path,{token:admin,persona:"admin"})).payload.data;
  const [guardian]=family.guardianIds,recipient=`/school/guardians/${guardian}`,list=recipient+"/invitations";
  const children=family.children.map((row:{id:string})=>row.id);
  const before=await Promise.all(children.map((id:string)=>read("/school/students/"+id)));
  const placements=await Promise.all(children.map((id:string)=>read("/school/students/"+id+"/enrollments")));
  expect(family.registrationResults).toHaveLength(2);
  for(const row of family.registrationResults){expect(row.profile).toBe("created");expect(row.approvedLinks).toBe(1);expect(row.pendingLinks).toBe(1);expect(row.placement.classId).toBe(apple.id);}
  expect(await read(list)).toEqual([]);
  const issueBody={recipientId:guardian,kind:"guardian",locale:"de"};
  await fixtureApi(school,"/invitations",{token:admin,persona:"admin",method:"POST",key:school.run+".w04-missing-email",body:issueBody,status:404});
  expect(await read(list)).toEqual([]);
  const adult=await read(recipient);
  expect(adult.invitationEligible).toBe(false);
  const email=`qa-w04-${school.run}@example.invalid`;
  await fixtureApi(school,recipient,{token:admin,persona:"admin",method:"PATCH",key:school.run+".w04-correct-email",body:{revision:adult.revision,displayName:adult.displayName,contactEmail:email,contactPhone:adult.contactPhone,correspondenceLocale:adult.correspondenceLocale,birthDate:adult.birthDate??null,emergencyAddress:adult.emergencyAddress??null}});
  expect((await read(recipient)).invitationEligible).toBe(true);
  await context.addCookies([{name:performanceProduction?"__Host-madrasty-session":"madrasty-session",value:admin,url:localOrigin,httpOnly:true,secure:performanceProduction,sameSite:"Lax"},{name:performanceProduction?"__Host-madrasty-csrf":"madrasty-csrf",value:randomBytes(32).toString("hex"),url:localOrigin,httpOnly:false,secure:performanceProduction,sameSite:"Lax"},{name:"madrasty-ui-locale",value:"de",url:localOrigin}]);
  await page.goto("/de/school/students?view=guardians&guardian="+guardian);
  const panel=page.locator(".family-guardian-invitation");
  await expect(panel.getByText("Noch keine Einladung",{exact:true})).toBeVisible({timeout:30000});
  const issued=page.waitForResponse(r=>new URL(r.url()).pathname==="/api/v1/invitations"&&r.request().method()==="POST");
  await panel.getByRole("button",{name:"Einladung senden",exact:true}).click();
  expect([200,201]).toContain((await issued).status());
  await expect(panel.getByText("Einladung ausstehend",{exact:true})).toBeVisible();
  const first=(await read(list))[0];expect(first.recipientId).toBe(guardian);expect(first.email).toBe(email);
  const label={ready:"Zum Versand vorbereitet",queued:"Versand eingeplant",sent:"Versand bestätigt, Zustellung nicht bestätigt",bounced:"Einladung konnte nicht zugestellt werden"} as const;
  expect(first.delivery in label).toBe(true);
  await expect(panel.getByText(label[first.delivery as keyof typeof label],{exact:true})).toBeVisible();
  expect(first.generation).toBe(1);expect(first.delivery).not.toBe("bounced");
  expect(await school.markW04InvitationBounced(first.id,guardian,first.generation)).toBe(true);
  const bounced=(await read(list))[0];expect(bounced).toMatchObject({id:first.id,recipientId:guardian,email,validity:"pending",delivery:"bounced",generation:first.generation,revision:first.revision+1});
  expect(await school.markW04InvitationBounced(first.id,guardian,first.generation)).toBe(false);expect(await read(list)).toEqual([bounced]);
  expect(await Promise.all(children.map((id:string)=>read("/school/students/"+id)))).toEqual(before);
  expect(await Promise.all(children.map((id:string)=>read("/school/students/"+id+"/enrollments")))).toEqual(placements);
  // The retired invitation queue may only resolve its exact guardian owner.
  await page.goto("/de/school/students?invite="+first.id);
  await expect(page).toHaveURL(new RegExp("/school/students\\?guardian="+guardian+"$"));
  await expect(page.locator(".family-inline-invitations")).toHaveCount(0);
  await expect(panel.getByText("Einladung konnte nicht zugestellt werden",{exact:true})).toBeVisible();
  await expect(panel.getByText("Einladung ausstehend",{exact:true})).toBeVisible();
  await panel.getByRole("button",{name:"Einladung neu ausstellen",exact:true}).click();
  const corrected=`qa-w04-corrected-${school.run}@example.invalid`;
  await panel.getByLabel("Korrigierte E-Mail (optional)").fill(corrected);
  const reissued=page.waitForResponse(r=>new URL(r.url()).pathname===`/api/v1/invitations/${first.id}/reissue`&&r.request().method()==="POST");
  await panel.getByRole("button",{name:"Bestätigen",exact:true}).click();
  expect([200,201]).toContain((await reissued).status());
  await expect(panel.getByText("Einladung gespeichert.",{exact:true})).toBeVisible();
  await expect(page.locator(".guardian-contact-summary")).toContainText(corrected);
  const after=await read(list);
  expect(after).toHaveLength(2);
  expect(after[0]).toMatchObject({recipientId:guardian,email:corrected,validity:"pending",generation:first.generation+1});
  expect(after[1]).toMatchObject({id:first.id,validity:"replaced",delivery:"bounced",generation:first.generation});
  expect(await Promise.all(children.map((id:string)=>read("/school/students/"+id)))).toEqual(before);
  expect(await Promise.all(children.map((id:string)=>read("/school/students/"+id+"/enrollments")))).toEqual(placements);
  const guardianToken=await school.bearer("guardian-de","guardian");
  await fixtureApi(school,list,{token:guardianToken,persona:"guardian",status:403});
 }finally{await school.close();}
});

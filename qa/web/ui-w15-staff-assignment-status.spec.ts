import {test,expect} from "@playwright/test";
import {schoolFixtures} from "../fixtures/school";
import {setUpCalendar} from "../fixtures/calendar";
import {schoolClock as clock} from "../fixtures/clock";
import {fixtureApi} from "../support/api";
import {localOrigin,performanceProduction} from "../support/target";

test("W15 staff directory reports exact school-date assignment, correction, and temporary scope",async({page,context})=>{
 test.setTimeout(180000);
 const school=schoolFixtures();
 try{
  await school.seed();
  const admin=await school.bearer("admin","admin"),{primary,offering,apple,substitute,ids,command}=await setUpCalendar(school,admin);
  const delegated=await school.bearer("substitute","teacher"),guardian=await school.bearer("guardian-de","guardian");
  const list=async()=>(await fixtureApi(school,"/school/staff?limit=100",{token:admin,persona:"admin"})).payload.data;
  const status=async()=>{const group=await list();return group.find((row:{id:string})=>row.id===substitute.id).assignmentToday;};
  expect(await status()).toEqual({asOf:clock.day,state:"missing"});
  expect((await list()).find((row:{accountId:string})=>row.accountId===ids.teacher).assignmentToday).toEqual({asOf:clock.day,state:"assigned"});
  await fixtureApi(school,"/school/staff?limit=100",{token:delegated,persona:"teacher",status:403});
  await fixtureApi(school,"/school/staff?limit=100",{token:guardian,persona:"guardian",status:403});
  await command(`/school/assignments/${offering.id}/substitutes`,"w15-future-cover",{staffId:substitute.id,from:clock.holiday,untilExclusive:clock.endsExclusive,revision:offering.revision,capabilities:["academics.plan"]});
  expect(await status()).toEqual({asOf:clock.day,state:"missing"});
  await fixtureApi(school,`/attendance/classes/${apple.id}/days/${clock.day}`,{token:delegated,persona:"teacher",status:404});
  await context.addCookies([{name:performanceProduction?"__Host-madrasty-session":"madrasty-session",value:admin,url:localOrigin,httpOnly:true,secure:performanceProduction,sameSite:"Lax"},{name:"madrasty-ui-locale",value:"de",url:localOrigin}]);
  await page.goto("/de/school/more/assignments");
  const row=page.locator("#staff-row-"+substitute.id);
  await expect(row).toHaveCount(1,{timeout:30000});
  await expect(row).not.toContainText("Keine Zuordnung am");
  await row.click();
  await expect(page.locator("[data-staff-detail]")).toHaveAttribute("data-staff-detail",substitute.id);
  await expect(page.locator("[data-staff-detail]")).toContainText(clock.day);
  const correction=page.getByRole("link",{name:"Zuordnung vervollständigen",exact:true});
  await expect(correction).toBeVisible();
  await correction.click();
  await expect(page).toHaveURL(url=>url.pathname.endsWith("/school/more/assignments")&&url.searchParams.get("advanced")==="1"&&url.searchParams.get("staff")===substitute.id);
  await expect(page.locator(`[data-staff-assignment-context="${substitute.id}"]`)).toContainText(substitute.displayName);
  await command(`/school/assignments/${primary.id}/substitutes`,"w15-current-cover",{staffId:substitute.id,from:clock.day,untilExclusive:clock.holiday,revision:primary.revision,capabilities:["attendance.read","attendance.mark"]});
  expect(await status()).toEqual({asOf:clock.day,state:"assigned"});
  await fixtureApi(school,`/attendance/classes/${apple.id}/days/${clock.day}`,{token:delegated,persona:"teacher"});
  await fixtureApi(school,`/attendance/classes/${apple.id}/days/${clock.holiday}`,{token:delegated,persona:"teacher",status:404});
  await page.goto("/de/school/more/assignments");
  await expect(row).toHaveCount(1);
  await expect(row).not.toContainText("Keine Zuordnung am");
  await row.click();
  await expect(correction).toHaveCount(0);
  await expect(page.locator("[data-staff-detail] a[href*='class="+apple.id+"']")).toBeVisible();
 }finally{await school.close();}
});

import {test,expect} from "@playwright/test";
import {schoolFixtures} from "../fixtures/school";
import {setUpCalendar} from "../fixtures/calendar";
import {prepareW06ChildHome} from "../fixtures/w06-child-home-summary";
import {fixtureApi} from "../support/api";
import {localOrigin,performanceProduction} from "../support/target";

test.use({viewport:{width:390,height:844},hasTouch:true,reducedMotion:"reduce",serviceWorkers:"block"});
test("W06 rapidly selected linked children retain only their signed Home child scope through an old timetable response and revocation",async({page,context},info)=>{
 test.setTimeout(180000);
 const school=schoolFixtures();
 let release:()=>void=()=>{};
 try{
  await school.seed();
  const admin=await school.bearer("admin","admin"),calendar=await setUpCalendar(school,admin);
  const scope=await prepareW06ChildHome(school,admin,calendar);
  const {first,second,work,exam,link}=scope;
  await context.addCookies([{name:performanceProduction?"__Host-madrasty-session":"madrasty-session",value:scope.familyAuth.token,url:localOrigin,httpOnly:true,secure:performanceProduction,sameSite:"Lax"},{name:"madrasty-ui-locale",value:"de",url:localOrigin}]);
  let armed=false,entered=false,finished=false,claimed=false;
  const gate=new Promise<void>(resolve=>{release=resolve;});
  await context.route(url=>url.pathname==="/api/v1/school/timetable"&&url.searchParams.get("view")==="today"&&url.searchParams.get("childId")===first.id,async route=>{
   if(!armed||claimed){await route.continue();return;}
   claimed=true;
   const response=await route.fetch();
   expect(response.status()).toBe(200);
   entered=true;await gate;
   // If the app canceled the old scope, transport abort is legitimate.
   try{await route.fulfill({response});}catch(error){
    const reason=route.request().failure()?.errorText??String(error);
    expect(reason).toMatch(/cancel|abort|interception|already handled/i);
   }finally{finished=true;}
  });

  await page.goto("/de/school/home");
  const hero=page.locator('.role-hero[data-persona="guardian"]');
  const summary=page.locator("[data-home-summary]");
  const trigger=hero.locator(".guardian-child-trigger");
  const kinder=page.locator('.school-nav a[href*="/school/children"]');
  const start=page.locator('.school-nav a[href*="/school/home"]');
  async function pick(child:{id:string;displayName:string}){
   await expect(trigger).toBeVisible({timeout:30000});
   const authorized=(await fixtureApi(school,"/me/children?limit=100&home=1",scope.familyAuth)).payload.data as {id:string;displayName:string;currentClass?:{nameDe:string}|null}[];
   await trigger.click();
   for(const option of authorized){
    const choice=hero.getByRole("button",{name:option.displayName,exact:true});
    await expect(choice).toHaveCount(1);
    await expect(choice.locator("bdi")).toHaveText(option.displayName);
    if(option.currentClass)await expect(choice.locator("small")).toHaveText(option.currentClass.nameDe);
    else await expect(choice.locator("small")).toHaveCount(0);
    await expect(choice).not.toContainText("Kommende Aufgaben");
   }
   await expect(hero.locator('.guardian-child-choice[aria-pressed="true"]')).toHaveCount(1);
   await trigger.click();
   if(await trigger.locator("bdi").innerText()!==child.displayName){
    await trigger.click();
    const choice=hero.locator(".guardian-child-choice").filter({hasText:child.displayName});
    await expect(choice).toHaveCount(1);await choice.click();
   }
   await expect(hero.locator("a.hero-action")).toHaveCount(0);
   await expect(kinder).toHaveAttribute("href",`/de/school/children?child=${child.id}`);
   await expect(summary).toHaveCount(0);
  }
  async function scopedHome(child:{id:string;displayName:string}){
   await expect(trigger.locator("bdi")).toHaveText(child.displayName);
   await expect(summary).toHaveCount(0);
   await expect(page.getByRole("region",{name:`Unterricht heute · ${child.displayName}`,exact:true})).toBeVisible();
   await expect(page.getByText(work.title,{exact:true})).toHaveCount(0);
   await expect(page.getByText(exam.title,{exact:true})).toHaveCount(0);
  }
  async function firstVisible(){await scopedHome(first);}
  async function secondVisible(){await scopedHome(second);}
  async function scopedKinder(child:{id:string}){
   await expect(page.locator("[data-children-scope]")).toHaveAttribute("data-children-scope",child.id);
   const actions=page.locator(".guardian-child-panel");
   const paths=[
    ["Abwesenheit entschuldigen",`/de/school/children/${child.id}/excuse?returnChild=${child.id}`],
    ["Hausaufgaben",`/de/school/more/homework?returnChild=${child.id}&child=${child.id}`],
    ["Prüfungen",`/de/school/more/exams?returnChild=${child.id}&child=${child.id}`],
    ["Finanzen",`/de/school/more/finance-reports?returnChild=${child.id}&student=${child.id}`],
   ];
   for(const [name,href] of paths)await expect(actions.getByRole("link",{name,exact:true})).toHaveAttribute("href",href);
  }
  const authorised=(await fixtureApi(school,"/me/children?limit=100&home=1",scope.familyAuth)).payload.data as {id:string;homeSummary?:{visibleItemCount?:number}}[];
  expect(authorised.find(row=>row.id===first.id)?.homeSummary?.visibleItemCount).toBe(2);
  expect(authorised.find(row=>row.id===second.id)?.homeSummary?.visibleItemCount).toBe(1);
  await pick(second);await secondVisible();
  // Park the second child in Kinder, then select the first child on Home.
  // The actual Kinder tab must use the newly selected child, not its old parked href.
  await kinder.click();await scopedKinder(second);
  await start.click();await secondVisible();
  await pick(first);await firstVisible();
  await kinder.click();await scopedKinder(first);
  await start.click();await firstVisible();
  await pick(second);await secondVisible();
  // Clear only the document/client cache with a real reload, preserve selected child.
  await page.reload();await expect(kinder).toHaveAttribute("href",`/de/school/children?child=${second.id}`);await secondVisible();
  await expect(page.getByRole("region",{name:`Unterricht heute · ${second.displayName}`,exact:true}).getByRole("link",{name:"Wochenplan öffnen",exact:true})).toBeVisible();
  armed=true;
  const began=performance.now();await pick(first);await firstVisible();
  await expect.poll(()=>entered,{timeout:15000}).toBe(true);
  await pick(second);await secondVisible();
  const switchMs=Math.round(performance.now()-began);
  expect(finished).toBe(false);release();
  await expect.poll(()=>finished,{timeout:10000}).toBe(true);
  for(let i=0;i<5;i++){await page.evaluate(()=>new Promise<void>(resolve=>requestAnimationFrame(()=>resolve())));await secondVisible();}
  console.log("W06 observed local child-switch and scoped Kinder witness ms="+switchMs);
  await page.screenshot({path:info.outputPath("w06-second-selected-after-release.png"),animations:"disabled",fullPage:true});
  await pick(first);await firstVisible();
  await page.screenshot({path:info.outputPath("w06-first-selected.png"),animations:"disabled",fullPage:true});
  const revoked=await fixtureApi(school,`/school/guardian-links/${link.id}/revoke`,{token:admin,persona:"admin",method:"POST",key:school.run+".w06-home-revoke",body:{revision:link.revision,reason:"QA exact child Home revocation"}});
  expect(revoked.payload.data.state).toBe("revoked");
  await fixtureApi(school,"/me/children/"+first.id,{...scope.familyAuth,status:404});
  await page.reload();
  await expect(page.locator("[data-home-summary]")).toHaveCount(0,{timeout:30000});
  await expect(page.getByText(work.title,{exact:true})).toHaveCount(0);
  await expect(page.getByText(exam.title,{exact:true})).toHaveCount(0);
  const recovery=page.locator(".guardian-home-recovery");
  const picker=recovery.locator(".guardian-child-trigger");await expect(picker).toBeVisible();
  await picker.click();
  await expect(recovery.locator(".guardian-child-choice").filter({hasText:first.displayName})).toHaveCount(0);
  await recovery.locator(".guardian-child-choice").filter({hasText:second.displayName}).click();
  await secondVisible();
  await page.screenshot({path:info.outputPath("w06-recovered-after-revocation.png"),animations:"disabled",fullPage:true});
 }finally{release();await school.close();}
});

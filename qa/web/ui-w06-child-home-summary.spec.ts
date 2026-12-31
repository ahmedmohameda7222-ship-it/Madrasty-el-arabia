import {test,expect} from "@playwright/test";
import {schoolFixtures} from "../fixtures/school";
import {setUpCalendar} from "../fixtures/calendar";
import {prepareW06ChildHome} from "../fixtures/w06-child-home-summary";
import {fixtureApi} from "../support/api";
import {localOrigin,performanceProduction} from "../support/target";

test.use({viewport:{width:390,height:844},hasTouch:true,reducedMotion:"reduce",serviceWorkers:"block"});
test("W06 rapidly selected linked children retain only their signed Home summary through an old timetable response and revocation",async({page,context},info)=>{
 test.setTimeout(180000);
 const school=schoolFixtures();
 let release:()=>void=()=>{};
 try{
  await school.seed();
  const admin=await school.bearer("admin","admin"),calendar=await setUpCalendar(school,admin);
  const scope=await prepareW06ChildHome(school,admin,calendar);
  const {first,second,work,exam,visible,link}=scope;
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
  const part=(key:string)=>summary.locator(`[data-home-summary-part="${key}"]`);
  const trigger=hero.locator(".guardian-child-trigger");
  const date=(day:string)=>new Intl.DateTimeFormat("de",{dateStyle:"medium",timeZone:"UTC"}).format(new Date(day+"T00:00:00Z"));
  const cash=new Intl.NumberFormat("de",{style:"currency",currency:visible.currency});
  const amount=cash.format(visible.balanceMinor/10**(cash.resolvedOptions().maximumFractionDigits??2));
  async function pick(child:{id:string;displayName:string}){
   await expect(trigger).toBeVisible({timeout:30000});
   if(await trigger.locator("bdi").innerText()!==child.displayName){
    await trigger.click();
    const choice=hero.locator(".guardian-child-choice").filter({hasText:child.displayName});
    await expect(choice).toHaveCount(1);await choice.click();
   }
   await expect(hero.locator("a.hero-action")).toHaveAttribute("href",`/de/school/children?child=${child.id}`);
   await expect(summary).toBeVisible();
  }
  async function firstVisible(){
   await expect(part("attendance")).toContainText("Anwesend");
   await expect(part("count")).toContainText(/: 2$/);
   await expect(part("notice")).toContainText("Prüfungstermin");
   await expect(part("homework")).toContainText(work.title);await expect(part("homework")).toContainText(date(work.dueOn));
   await expect(part("exam")).toContainText(exam.title);await expect(part("exam")).toContainText(date(exam.date));
   await expect(part("fee")).toContainText("Keine sichtbare offene Rechnung");
   const firstOrder=work.dueOn<=exam.date?["homework","exam","fee"]:["exam","homework","fee"];
   expect(await summary.locator("ul [data-home-summary-part]").evaluateAll(nodes=>nodes.map(node=>node.getAttribute("data-home-summary-part")))).toEqual(firstOrder);
   await expect(summary).not.toContainText(amount);
  }
  async function secondVisible(){
   await expect(part("attendance")).toContainText("Nicht erfasst");
   await expect(part("count")).toContainText(/: 1$/);
   await expect(part("notice")).toHaveCount(0);
   await expect(part("homework")).toContainText("Keine kommende Hausaufgabe");
   await expect(part("exam")).toContainText("Keine kommende Prüfung");
   await expect(part("fee")).toContainText(amount);await expect(part("fee")).toContainText(date(visible.dueDate));
   expect(await summary.locator("ul [data-home-summary-part]").evaluateAll(nodes=>nodes.map(node=>node.getAttribute("data-home-summary-part")))).toEqual(["fee","homework","exam"]);
   await expect(summary).not.toContainText(work.title);await expect(summary).not.toContainText(exam.title);
  }
  await pick(second);await secondVisible();
  // Clear only the document/client cache with a real reload, preserve selected child.
  await page.reload();await expect(hero.locator("a.hero-action")).toHaveAttribute("href",`/de/school/children?child=${second.id}`);await secondVisible();
  await expect(page.getByRole("region",{name:`Unterricht heute · ${second.displayName}`,exact:true}).getByRole("link",{name:"Wochenplan öffnen",exact:true})).toBeVisible();
  armed=true;
  const began=performance.now();await pick(first);await firstVisible();
  await expect.poll(()=>entered,{timeout:15000}).toBe(true);
  await pick(second);await secondVisible();
  const switchMs=Math.round(performance.now()-began);
  expect(finished).toBe(false);release();
  await expect.poll(()=>finished,{timeout:10000}).toBe(true);
  for(let i=0;i<5;i++){await page.evaluate(()=>new Promise<void>(resolve=>requestAnimationFrame(()=>resolve())));await secondVisible();}
  console.log("W06 observed local child-switch and summary witness ms="+switchMs);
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

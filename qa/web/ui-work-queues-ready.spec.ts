import assert from "node:assert/strict";
import {expect,test} from "@playwright/test";
import {dashboardModuleKeySchema,schoolQueueKeySchema,workQueuesSchema} from "../../packages/contracts/src/school/work-queues";
import {setUpCalendar} from "../fixtures/calendar";
import {schoolFixtures} from "../fixtures/school";
import {schoolClock as clock} from "../fixtures/clock";
import {fixtureApi} from "../support/api";
import {localOrigin,performanceProduction} from "../support/target";

test("configured administrator sees scoped queue counts and opens every authorized work list",async({page,context})=>{
  test.setTimeout(120_000);
  const school=schoolFixtures();
  try{
    await school.seed();
    const token=await school.bearer("admin","admin");
    await setUpCalendar(school,token);
    const response=await fixtureApi(school,"/school/work-queues",{token,persona:"admin"});
    const summary=workQueuesSchema.parse(response.payload.data);
    assert.ok(summary.asOf,"the test must use a configured school");
    const names=new Set([...schoolQueueKeySchema.options,...dashboardModuleKeySchema.options]);
    assert.equal(names.size,7,"the remaining API queue catalogue keeps seven keys");
    assert.ok(summary.queues.every(row=>row.key!=="noncontinuation_requests"));
    assert.ok(summary.queues.length>0);
    assert.equal(new Set(summary.queues.map(row=>row.key)).size,summary.queues.length);
    assert.ok(summary.queues.every(row=>names.has(row.key)));
    await context.addCookies([{name:performanceProduction?"__Host-madrasty-session":"madrasty-session",value:token,url:localOrigin,httpOnly:true,secure:performanceProduction,sameSite:"Lax"}]);
    await page.setViewportSize({width:390,height:844});
    await page.goto("/ar/school/home");
    const main=page.locator(".school-content");
    await expect(main).toBeVisible();
    await expect(main.locator(".admin-start-hero .role-hero img")).toHaveAttribute("src","/notebook-admin.svg");
    await expect(main.locator(".admin-start-metrics")).toBeVisible();
    await expect(main.locator("a.group-row")).toHaveCount(0);
    const tasks=main.locator(".admin-start-hero .hero-action");
    await expect(tasks).toHaveAttribute("href",/\/school\/home\/tasks/);
    await tasks.click();
    await expect(page).toHaveURL(/\/school\/home\/tasks/,{timeout:performanceProduction?5000:20000});
    const workspace=main.locator(".admin-task-workspace[data-task-state]");
    const zeroQueues=main.locator(".admin-start-zero");
    await expect(workspace).toHaveAttribute("data-task-state","ready");
    let openedZero=false;
    for(const row of summary.queues){
      if(row.state!=="ready")continue;
      const url=`/ar${row.route}?asOf=${row.filters.asOf}`;
      const link=main.locator(`a#admin-task-${row.key}`);
      if(row.count===0&&!openedZero){
        await expect(zeroQueues).toHaveJSProperty("open",false);
        await zeroQueues.locator("summary").click();
        await expect(zeroQueues).toHaveJSProperty("open",true);
        openedZero=true;
      }
      await expect(link).toBeVisible();
      await expect(link).toHaveAttribute("href",url);
      await expect(link.locator("bdi.confirmed-number")).toHaveText(await page.evaluate(count=>new Intl.NumberFormat("ar").format(count),row.count));
      const detail=await fixtureApi(school,`/school/work-queues/${row.key}?asOf=${row.filters.asOf}&limit=25`,{
        token,persona:"admin"
      });
      assert.equal(detail.payload.data.asOf,row.filters.asOf);
      if(row.count<=25)assert.equal(detail.payload.data.items.length,row.count);
      const pending=page.waitForResponse(res=>new URL(res.url()).pathname===`/api/v1/school/work-queues/${row.key}`);
      await link.click();
      const loaded=await pending;
      expect(loaded.status(),`authorized work queue ${row.key}`).toBe(200);
      await expect(page).toHaveURL(new RegExp(`/ar/school/home/queues/${row.key}\\?asOf=`));
      await expect(main.locator('[data-async-state="forbidden"],[data-async-state="error"]')).toHaveCount(0);
      await page.goBack();
      await expect(main.locator('.admin-start-filter')).toBeVisible();
      await expect(workspace).toHaveAttribute("data-task-state","ready");
      if(openedZero)await expect(zeroQueues).toHaveJSProperty("open",true);
    }
    const overflow=await page.evaluate(()=>document.documentElement.scrollWidth-window.innerWidth);
    expect(overflow,"mobile administration work list must not overflow").toBeLessThanOrEqual(1);
  }finally{await school.close();}
});

test("single pending attendance has exact direct Home and Tasks links; multiple pending sheets retain queue",async({page,context})=>{
  test.setTimeout(120_000);
  const school=schoolFixtures();
  try{
    await school.seed();
    const token=await school.bearer("admin","admin");
    const {apple,berry}=await setUpCalendar(school,token);
    const teacher=await school.bearer("teacher","teacher");
    const otherTeacher=await school.bearer("teacher-other","teacher");
    const open=async(classId:string,teacherToken:string,key:string)=>fixtureApi(school,`/attendance/classes/${classId}/days/${clock.day}/open`,{
      token:teacherToken,persona:"teacher",method:"POST",key:school.run+".direct-web."+key});
    await open(apple.id,teacher,"apple");
    await context.addCookies([{name:performanceProduction?"__Host-madrasty-session":"madrasty-session",value:token,url:localOrigin,httpOnly:true,secure:performanceProduction,sameSite:"Lax"}]);
    await page.goto("/de/school/home");
    const exact=`/de/school/more/attendance?class=${apple.id}&date=${clock.day}`;
    // Existing server-authorized attendance route redirects admin to canonical oversight.
    const home=page.locator(".admin-start-hero .hero-highlight-link").filter({hasText:"Offene Anwesenheitsfreigaben"});
    await expect(home).toHaveAttribute("href",exact);
    await home.click();
    await expect(page).toHaveURL(url=>["/de/school/more/attendance","/de/school/more/oversight"].includes(url.pathname)&&url.searchParams.get("class")===apple.id&&url.searchParams.get("date")===clock.day);
    await page.goBack();
    await expect(home).toHaveAttribute("href",exact);
    await page.locator("#admin-home-open-tasks").click();
    const row=page.locator("#admin-task-unapproved_attendance");
    await expect(row).toHaveAttribute("href",exact);
    await page.setViewportSize({width:1440,height:900});
    const previewTrigger=page.getByRole("button",{name:"Vorschau Offene Anwesenheitsfreigaben",exact:true});
    const detailReads:string[]=[];
    page.on("request",r=>{if(new URL(r.url()).pathname==="/api/v1/school/work-queues/unapproved_attendance")detailReads.push(r.url());});
    await previewTrigger.focus();await previewTrigger.press("Enter");
    await expect(previewTrigger).toHaveAttribute("aria-pressed","true");
    const preview=page.getByRole("complementary",{name:"Aufgabenvorschau"});
    await expect(preview.getByRole("heading",{name:"Offene Anwesenheitsfreigaben",exact:true})).toBeVisible();
    await expect(preview).toContainText("Bestätigte Anzahl: 1");
    await expect(preview.getByRole("link",{name:"Aufgabe öffnen",exact:true})).toHaveAttribute("href",exact);
    expect(detailReads).toEqual([]);
    const adjacent=await preview.evaluate(el=>{const panel=el.getBoundingClientRect();const list=el.parentElement!.querySelector("section")!.getBoundingClientRect();return panel.left>=list.right&&Math.abs(panel.top-list.top)<2;});
    expect(adjacent).toBe(true);
    await page.getByRole("button",{name:"Größte Anzahl zuerst",exact:true}).click();
    await expect(page.getByRole("button",{name:"Größte Anzahl zuerst",exact:true})).toHaveAttribute("aria-pressed","true");
    const counts=await page.locator(".admin-start-list > div .admin-task-row bdi.confirmed-number").allTextContents();
    expect(counts.map(Number)).toEqual([...counts.map(Number)].sort((a,b)=>b-a));
    await page.setViewportSize({width:390,height:844});
    await expect(preview).not.toBeVisible();await expect(previewTrigger).not.toBeVisible();
    await row.click();
    await expect(page).toHaveURL(url=>["/de/school/more/attendance","/de/school/more/oversight"].includes(url.pathname)&&url.searchParams.get("class")===apple.id&&url.searchParams.get("date")===clock.day);
    await page.goBack();
    await expect(row).toHaveAttribute("href",exact);
    await open(berry.id,otherTeacher,"berry");
    await page.reload();
    await expect(row).toHaveAttribute("href",`/de/school/home/queues/unapproved_attendance?asOf=${clock.day}`);
    await page.setViewportSize({width:1440,height:900});await previewTrigger.click();
    await expect(preview).toContainText("Bestätigte Anzahl: 2");
    await expect(preview.getByRole("link",{name:"Aufgabe öffnen",exact:true})).toHaveAttribute("href",`/de/school/home/queues/unapproved_attendance?asOf=${clock.day}`);
    await expect(preview).not.toContainText("Eine Anwesenheitsliste ist direkt verfügbar.");
    await page.setViewportSize({width:390,height:844});await row.click();
    await expect(page.locator(".admin-queue-row")).toHaveCount(2);
  }finally{await school.close();}
});

import {randomUUID} from "node:crypto";
import {expect,test} from "@playwright/test";
import {schoolFixtures} from "../fixtures/school";
import {setUpCalendar} from "../fixtures/calendar";
import {schoolClock} from "../fixtures/clock";
import {fixtureApi} from "../support/api";
import {localOrigin,performanceProduction} from "../support/target";

test("Teacher's actual notification inbox opens exactly its published event after read receipt and marks all on explicit instruction",async({page,context})=>{
  test.setTimeout(150000);
  const school=schoolFixtures();
  try{
    await school.seed();
    const admin=await school.bearer("admin","admin"),teacher=await school.bearer("teacher","teacher"),guardian=await school.bearer("guardian-ar","guardian");
    const {apple}=await setUpCalendar(school,admin);
    const worker=process.env.SCHOOL_WORKER_SECRET;
    expect(worker,"isolated event projector is required").toBeTruthy();
    const published=[];
    for(const day of ["24","25"]){
      const title="Synthetischer Termin "+randomUUID().slice(0,8);
      const event=(await fixtureApi(school,"/events",{token:admin,persona:"admin",method:"POST",key:randomUUID(),status:[200,201],
        body:{audience:{kind:"class",classId:apple.id},sourceLocale:"de",copy:{de:{title,body:"Synthetischer Testtermin."}},timing:{start:{date:schoolClock.nextMonth+"-"+day,time:null},end:null,allDay:true}}})).payload.data;
      await fixtureApi(school,"/events/"+event.id,{token:admin,persona:"admin",method:"PATCH",key:randomUUID(),body:{action:"publish",revision:event.revision}});
      let notice:string|undefined;
      for(let attempt=0;attempt<24;attempt++){
        notice=(await school.notificationSourceEvidence("teacher",event.id)).notices.find(row=>row.template==="school_publication"&&!row.superseded)?.id;
        if(notice)break;
        await fixtureApi(school,"/internal/dispatch",{token:worker,method:"POST"});
      }
      expect(notice,"actual publication must project a Teacher notice").toBeTruthy();
      if(!notice)throw new Error("Missing projected notice");
      const destination=(await fixtureApi(school,"/notifications/"+notice+"?locale=de",{token:teacher,persona:"teacher"})).payload.data;
      expect(destination.state).toBe("open");
      expect(destination.targets).toEqual([{kind:"event",id:event.id}]);
      expect(destination.contexts[0].title).toBe(title);
      expect((await fixtureApi(school,"/notifications/"+notice,{token:guardian,persona:"guardian"})).payload.data.state).toBe("unavailable");
      published.push({event:event.id,notice,title});
    }
    const prefix=performanceProduction?"__Host-":"";
    const cookie={url:localOrigin,sameSite:"Lax" as const,secure:performanceProduction};
    await context.addCookies([
      {...cookie,name:prefix+"madrasty-session",value:teacher,httpOnly:true},
      {...cookie,name:prefix+"madrasty-csrf",value:randomUUID().replaceAll("-","")},
      {...cookie,name:"madrasty-ui-locale",value:"de"}
    ]);
    const inbox="/de/school/more/notifications";
    await page.setViewportSize({width:390,height:844});
    await page.goto(inbox);
    await expect(page.locator(".school-shell")).toHaveAttribute("data-persona","teacher");
    const row=(id:string)=>page.locator("#notice-open-"+id);
    await expect(row(published[0]!.notice)).toBeVisible({timeout:30000});
    await expect(row(published[1]!.notice)).toBeVisible();
    await expect(page.locator(".comms-notice-action,#notice-filter-all,#notice-filter-unread,#notice-preferences")).toHaveCount(0);
    await expect(page.getByRole("button",{name:"Alle als gelesen markieren",exact:true})).toHaveCount(1);
    await expect(row(published[0]!.notice)).toContainText(published[0]!.title);
    await expect(row(published[0]!.notice).locator('[data-unread=true]')).toBeVisible();
    await expect(row(published[0]!.notice)).toHaveAccessibleName(/Ungelesen/);
    const receipt=page.waitForResponse(r=>new URL(r.url()).pathname==="/api/v1/notifications/"+published[0]!.notice&&r.request().method()==="PATCH");
    const target=page.waitForResponse(r=>new URL(r.url()).pathname==="/api/v1/events/"+published[0]!.event&&r.request().method()==="GET");
    await row(published[0]!.notice).click();
    const read=await receipt;
    expect(read.status()).toBe(200);
    expect((await read.json()).data.id).toBe(published[0]!.notice);
    expect((await target).status()).toBe(200);
    await expect(page).toHaveURL(url=>url.pathname==="/de/school/calendar"&&url.searchParams.get("item")===published[0]!.event,{timeout:30000});
    await expect(page.getByText(published[0]!.title,{exact:true})).toBeVisible();
    const pageData=async()=> (await fixtureApi(school,"/notifications?limit=100&locale=de",{token:teacher,persona:"teacher"})).payload.data as {id:string;readAt:string|null}[];
    expect((await pageData()).find(row=>row.id===published[0]!.notice)?.readAt).toBeTruthy();
    expect((await pageData()).find(row=>row.id===published[1]!.notice)?.readAt).toBeNull();
    await page.goto(inbox);
    await expect(row(published[1]!.notice).locator('[data-unread=true]')).toBeVisible({timeout:30000});
    const all=page.waitForResponse(r=>new URL(r.url()).pathname==="/api/v1/notifications/read-all"&&r.request().method()==="POST");
    await page.getByRole("button",{name:"Alle als gelesen markieren",exact:true}).click();
    expect((await all).status()).toBe(200);
    await expect(row(published[1]!.notice).locator('[data-unread=true]')).toHaveCount(0,{timeout:30000});
    expect((await pageData()).find(row=>row.id===published[1]!.notice)?.readAt).toBeTruthy();
  }finally{await school.close();}
});

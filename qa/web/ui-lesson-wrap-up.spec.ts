import {randomUUID} from "node:crypto";
import {expect,test} from "@playwright/test";
import {setUpCalendar} from "../fixtures/calendar";
import {schoolClock as clock} from "../fixtures/clock";
import {schoolFixtures} from "../fixtures/school";
import {fixtureApi} from "../support/api";
import {localOrigin,performanceProduction} from "../support/target";

test("Teacher's actual lesson summary retains verified parts when homework read fails",async({page,context})=>{
 test.setTimeout(120_000);
 const school=schoolFixtures();
 try{
  await school.seed();
  const admin=await school.bearer("admin","admin"),token=await school.bearer("teacher","teacher");
  const {offering}=await setUpCalendar(school,admin);
  const id=offering.offeringId;
  const title="QA lesson wrap "+randomUUID().slice(0,8),note=title+" internal note";
  const make=(path:string,body:object)=>fixtureApi(school,path,{token,persona:"teacher",method:"POST",key:randomUUID(),status:201,body});
  await make("/academics/homework",{offeringId:id,title:title+" homework",instructions:"Synthetic instructions",lessonId:null,issuedOn:clock.day,dueOn:clock.homeworkDue});
  await make("/academics/activities",{offeringId:id,title:title+" activity",date:clock.day,maxScore:10});
  const assignments=(await fixtureApi(school,`/academics/teaching-log/assignments?offeringId=${id}&date=${clock.day}`,{token,persona:"teacher"})).payload.data as {id:string}[];
  expect(assignments.length).toBeGreaterThan(0);
  await make("/academics/teaching-log",{offeringId:id,assignmentId:assignments[0].id,lessonId:null,lessonVersionId:null,actualDate:clock.day,deliveredNotes:note});
  await context.addCookies([
    {name:performanceProduction?"__Host-madrasty-session":"madrasty-session",value:token,url:localOrigin,httpOnly:true,secure:performanceProduction,sameSite:"Lax"},
    {name:performanceProduction?"__Host-madrasty-csrf":"madrasty-csrf",value:randomUUID().replaceAll("-","")+randomUUID().replaceAll("-",""),url:localOrigin,secure:performanceProduction,sameSite:"Lax"},
  ]);
  let writes=0,failHomework=false;
  await page.route("**/api/v1/**",async route=>{
    const url=new URL(route.request().url()),method=route.request().method();
    if(method!=="GET"&&/^\/api\/v1\/(academics|attendance)\//.test(url.pathname))writes++;
    if(failHomework&&method==="GET"&&url.pathname==="/api/v1/academics/homework"&&url.searchParams.get("offeringId")===id){
      return route.fulfill({status:503,contentType:"application/json",body:JSON.stringify({error:{code:"unavailable",messageKey:"error.unavailable"}})});
    }
    await route.continue();
  });
  await page.goto("/de/school/more/academics");
  const selector=page.getByRole("combobox",{name:"Fach, Klasse und Schuljahr",exact:true});
  await expect(selector).toBeVisible({timeout:25_000});
  await selector.selectOption(id);
  const hub=page.locator("[data-lesson-wrap-up]");
  await hub.getByRole("button",{name:"Unterricht nachbereiten",exact:true}).click();
  await hub.getByLabel("Datum der Einträge").fill(clock.day);
  const log=hub.getByRole("region",{name:"Unterrichtsdokumentation"}),activities=hub.getByRole("region",{name:"Aktivitäten"}),homework=hub.getByRole("region",{name:"Hausaufgaben"});
  await expect(log.getByText("Vorschau der für Familien sichtbaren Angaben",{exact:false})).toBeVisible({timeout:25_000});
  await expect(activities.getByText(title+" activity")).toBeVisible();
  await expect(homework.getByText(title+" homework")).toBeVisible();
  await expect(log.getByText(note,{exact:true})).toBeHidden();
  await log.getByText("Lehrkraftnotizen (schulintern)",{exact:true}).click();
  await expect(log.getByText(note,{exact:true})).toBeVisible();
  failHomework=true;
  await hub.getByRole("button",{name:"Übersicht aktualisieren"}).click();
  await expect(homework.getByText("Dieser Teil kann derzeit nicht bestätigt werden.")).toBeVisible({timeout:25_000});
  await expect(activities.getByText(title+" activity")).toBeVisible();
  await expect(log.getByText("Vorschau der für Familien sichtbaren Angaben",{exact:false})).toBeVisible();
  expect(writes).toBe(0);
  failHomework=false;
  await homework.getByRole("button",{name:"Erneut versuchen"}).click();
  await expect(homework.getByText(title+" homework")).toBeVisible();
 }finally{await school.close();}
});

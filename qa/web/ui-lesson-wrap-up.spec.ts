import {randomUUID} from "node:crypto";
import {expect,test} from "@playwright/test";
import {setUpCalendar} from "../fixtures/calendar";
import {schoolClock as clock} from "../fixtures/clock";
import {schoolFixtures} from "../fixtures/school";
import {fixtureApi} from "../support/api";
import {localOrigin,performanceProduction} from "../support/target";

// Network-fault QA must observe actual browser transport rather than a worker-controlled page.
test.use({serviceWorkers:"block"});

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
  let writes=0,failHomework=false,failedHomeworkReads=0,successfulHomeworkReads=0;
  const observedPaths=new Set<string>();
 const homeworkPath=(url:string,method:string)=>{
  const parsed=new URL(url);
  return parsed.origin===localOrigin&&method==="GET"&&parsed.pathname==="/api/v1/academics/homework"&&parsed.searchParams.get("offeringId")===id;
 };
  context.on("response",response=>{if(homeworkPath(response.url(),response.request().method())&&response.status()===200)successfulHomeworkReads++;});
  await context.route(url=>url.origin===new URL(localOrigin).origin&&url.pathname.startsWith("/api/v1/"),async route=>{
    const url=new URL(route.request().url()),method=route.request().method();
    if(url.pathname.startsWith("/api/v1/academics/"))observedPaths.add(method+" "+url.pathname);
    if(method!=="GET"&&/^\/api\/v1\/(academics|attendance)\//.test(url.pathname))writes++;
    if(homeworkPath(route.request().url(),method)){
      if(failHomework){
        failedHomeworkReads++;
        return route.fulfill({status:503,contentType:"application/json",headers:{"Cache-Control":"no-store"},body:JSON.stringify({error:{code:"unavailable",messageKey:"error.unavailable"}})});
      }
    }
    await route.continue();
  });
  await page.goto("/de/school/more/academics?legacy=1");
  const selector=page.getByRole("combobox",{name:"Fach, Klasse und Schuljahr",exact:true});
  await expect(selector).toBeVisible({timeout:25_000});
  await selector.selectOption(id);
  const hub=page.locator("[data-lesson-wrap-up]");
  await hub.getByRole("button",{name:"Unterricht nachbereiten",exact:true}).click();
  const date=hub.getByLabel("Datum der Einträge");
  // Select the real official date if needed, but a same-value fill is not
  // relied on to emit an input/change event (notably on WebKit).
  await expect(date).toBeVisible();
  if(await date.inputValue()!==clock.day)await date.fill(clock.day);
  await expect(date).toHaveValue(clock.day);
  const log=hub.getByRole("region",{name:"Unterrichtsdokumentation"}),activities=hub.getByRole("region",{name:"Aktivitäten"}),homework=hub.getByRole("region",{name:"Hausaufgaben"});
  await expect(log.getByText("Vorschau der für Familien sichtbaren Angaben",{exact:false})).toBeVisible({timeout:25_000});
  await expect(activities.getByText(title+" activity")).toBeVisible();
  await expect(homework.getByText(title+" homework")).toBeVisible();
  await expect(log.getByText(note,{exact:true})).toBeHidden();
  await log.getByText("Lehrkraftnotizen (schulintern)",{exact:true}).click();
  await expect(log.getByText(note,{exact:true})).toBeVisible();
  expect(successfulHomeworkReads,`Observed intercepted API paths: ${[...observedPaths].join(", ")}`).toBeGreaterThan(0);
  failHomework=true;
  const before=await hub.getAttribute("data-lesson-wrap-version");
  expect(before).not.toBeNull();
  const rejected=page.waitForResponse(response=>homeworkPath(response.url(),response.request().method())&&response.status()===503,{timeout:25_000});
  await hub.getByRole("button",{name:"Übersicht aktualisieren"}).click();
  await expect(hub).not.toHaveAttribute("data-lesson-wrap-version",before!);
  await expect(date).toHaveValue(clock.day);
  await rejected;
  expect(failedHomeworkReads).toBeGreaterThan(0);
  await expect(homework.getByText("Dieser Teil kann derzeit nicht bestätigt werden.")).toBeVisible({timeout:25_000});
  await expect(activities.getByText(title+" activity")).toBeVisible();
  await expect(log.getByText("Vorschau der für Familien sichtbaren Angaben",{exact:false})).toBeVisible();
  expect(writes).toBe(0);
  failHomework=false;
  const successfulBefore=successfulHomeworkReads;
  const recovered=page.waitForResponse(response=>homeworkPath(response.url(),response.request().method())&&response.status()===200,{timeout:25_000});
  await homework.getByRole("button",{name:"Erneut versuchen"}).click();
  await recovered;
  expect(successfulHomeworkReads).toBeGreaterThan(successfulBefore);
  await expect(date).toHaveValue(clock.day);
  await expect(homework.getByText(title+" homework")).toBeVisible();
 }finally{await school.close();}
});

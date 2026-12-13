import {createHash,randomUUID} from "node:crypto";
import {mkdir,writeFile} from "node:fs/promises";
import {expect,test} from "@playwright/test";
import {dayExceptionSchema,settingsSchema,yearSchema} from "../../packages/contracts/src/school/calendar";
import {schoolFixtures} from "../fixtures/school";
import {fixtureApi} from "../support/api";
import {localOrigin,performanceProduction} from "../support/target";
import {browserOptionsFor} from "../support/editor-platform";

const active=process.env.QA_V3_CALENDAR_CIVIL_LEAP_ACTIVE==="1";
const profile=process.env.QA_V3_CALENDAR_CIVIL_LEAP_ADAPTER??"android";
if(!["ios","android","web"].includes(profile))throw Error("Expected an established Calendar civil date profile");
const words={
 de:{title:"Schuljahr und Kalender",next:"Nächster Monat",previous:"Vorheriger Monat",today:"Heute",
   teaching:"Unterricht findet statt",free:"Unterricht fällt aus",closed:"Unterrichtsfrei",reason:"Grund / Notiz",
   week:["Mo","Di","Mi","Do","Fr","Sa","So"],newMonth:"März"},
 ar:{title:"السنة الدراسية والتقويم",next:"الشهر التالي",previous:"الشهر السابق",today:"اليوم",
   teaching:"يوجد دراسة",free:"لا توجد دراسة",closed:"إجازة",reason:"السبب / ملاحظة",
   week:["إث","ثل","أر","خم","جم","سب","أح"],newMonth:"مارس"},
} as const;
test.use({...browserOptionsFor(profile),serviceWorkers:"block"});
if(active)test("UI-T10-04 signed Calendar retains civil dates through December January and genuine leap February",async({page,context,browserName})=>{
 test.setTimeout(110_000);
 expect(browserName).toBe(profile==="ios"?"webkit":"chromium");
 const school=schoolFixtures();
 try{
  await school.seed();
  const token=await school.bearer("admin","admin"),auth={token,persona:"admin" as const};
  const settings=async()=>settingsSchema.parse((await fixtureApi(school,"/school/settings",auth)).payload.data);
  const years=async()=>yearSchema.array().parse((await fixtureApi(school,"/school/years",auth)).payload.data);
  const timezone="Europe/Berlin";
  await fixtureApi(school,"/school/settings",{...auth,key:randomUUID(),method:"PATCH",
    body:{timezone,nameAr:"مدرسة اختبار",nameDe:"QA-Schule",currency:"EUR",dueDay:25,revision:0}});
  const fixtureYear={startsOn:"2023-12-01",endsExclusive:"2024-04-01",teachingWeekdays:[1,2,3,4,5],state:"active"};
  const year=yearSchema.parse((await fixtureApi(school,"/school/years",{...auth,key:randomUUID(),method:"POST",
    body:fixtureYear,status:[200,201]})).payload.data);
  const path="/school/years/"+year.id+"/days";
  const reason="QA signed leap-day exception";
  const leap=dayExceptionSchema.parse((await fixtureApi(school,path+"/2024-02-29",{...auth,key:randomUUID(),method:"PUT",
    body:{classId:null,teaching:false,reason,revision:0}})).payload.data);
  const days=async()=>dayExceptionSchema.array().parse((await fixtureApi(school,path,auth)).payload.data);
  const baseline={settings:await settings(),years:await years(),days:await days()};
  expect(baseline.settings.timezone).toBe(timezone);
  expect(baseline.years).toEqual([year]);
  expect(baseline.days).toEqual([leap]);
  expect(leap).toMatchObject({schoolDate:"2024-02-29",teaching:false,reason});
  const browserZone=await page.evaluate(()=>Intl.DateTimeFormat().resolvedOptions().timeZone);
  expect(browserZone.length).toBeGreaterThan(0);
  const prefix=performanceProduction?"__Host-":"";
  await context.addCookies([{name:prefix+"madrasty-session",value:token,url:localOrigin,httpOnly:true,
    secure:performanceProduction,sameSite:"Lax"}]);
  let writes=0,daysReads=0;
  await context.route(url=>url.origin===localOrigin&&url.pathname.startsWith("/api/v1/school/"),async route=>{
    const req=route.request(),u=new URL(req.url());
    if(!["GET","HEAD","OPTIONS"].includes(req.method())){writes++;await route.abort();return;}
    if(u.pathname==="/api/v1"+path&&req.method()==="GET")daysReads++;
    await route.continue();
  });
  const imageDir="qa-artifacts/ui-after";
  const manifestDir="qa-artifacts/ui-manifests";
  await mkdir(imageDir,{recursive:true});
  await mkdir(manifestDir,{recursive:true});
  const shots:{path:string;sha256:string}[]=[];
  const samples=[];
  for(const locale of ["de","ar"] as const){
    const t=words[locale];
    await context.addCookies([{name:"madrasty-ui-locale",value:locale,url:localOrigin}]);
    const exactDays=page.waitForResponse(r=>new URL(r.url()).pathname==="/api/v1"+path&&r.request().method()==="GET");
    await page.goto("/"+locale+"/school/more/calendar");
    const delivered=await exactDays;
    expect(delivered.status()).toBe(200);
    expect(dayExceptionSchema.array().parse((await delivered.json()).data)).toEqual([leap]);
    await expect(page.locator("html")).toHaveAttribute("dir",locale==="ar"?"rtl":"ltr");
    await expect(page.locator(".school-shell")).toHaveAttribute("data-platform",profile);
    await expect(page.locator(".school-shell")).toHaveAttribute("data-persona","admin");
    const grid=page.getByRole("region",{name:t.title,exact:true});
    const dayPanel=page.locator('section[class*="dayPanel"]');
    const fallback=grid.locator('input[type="date"]');
    await expect(fallback).toHaveAttribute("min","2023-12-01");
    await expect(fallback).toHaveAttribute("max","2024-03-31");
    const week=grid.locator('[class*="weekHead"] > span');
    await expect(week).toHaveText([...t.week]);
    const format=(day:string,mode:"full"|"short"|"month"|"weekday")=>page.evaluate(({day,mode,locale})=>{
      const options={
       full:{day:"numeric",month:"long",year:"numeric"},short:{day:"numeric",month:"long"},
       month:{month:"long",year:"numeric"},weekday:{weekday:"long",year:"numeric"},
      } as const;
      return new Intl.DateTimeFormat(locale==="de"?"de-DE":"ar-EG",{...options[mode],timeZone:"UTC"})
        .format(new Date(day+"T12:00:00Z"));
    },{day,mode,locale});
    const month=async(day:string,expectedCount:number,firstColumn:number)=>{
      await expect(grid.getByRole("heading",{level:2,name:await format(day,"month"),exact:true})).toBeVisible();
      const cells=grid.locator('[class*="calendarGrid"]');
      await expect(cells.getByRole("button")).toHaveCount(expectedCount);
      const column=await cells.evaluate(el=>Array.from(el.children).findIndex(child=>child.localName==="button"));
      expect(column).toBe(firstColumn);
    };
    const activate=async(control:ReturnType<typeof page.getByRole>)=>profile==="web"?control.click():control.tap();
    const day=async(date:string,status:string,weekday?:string)=>{
      const name=(await format(date,"full"))+" · "+status;
      const button=grid.getByRole("button",{name,exact:true});
      await expect(button).toBeEnabled();
      await activate(button);
      await expect(button).toHaveAttribute("aria-pressed","true");
      await expect(grid.locator('button[aria-pressed="true"]')).toHaveCount(1);
      await expect(fallback).toHaveValue(date);
      await expect(dayPanel.getByRole("heading",{level:2,name:await format(date,"short"),exact:true})).toBeVisible();
      if(weekday)await expect(dayPanel.getByText(weekday,{exact:false})).toHaveCount(1);
      return name;
    };

    await month("2023-12-01",31,4); // 1 Dec 2023 Friday, Monday-first
    const december=await day("2023-12-31",t.free);
    await activate(grid.getByRole("button",{name:t.next,exact:true}));
    await month("2024-01-01",31,0); // 1 Jan 2024 Monday
    const january=await day("2024-01-01",t.teaching);
    await activate(grid.getByRole("button",{name:t.previous,exact:true}));
    await month("2023-12-01",31,4);
    await day("2023-12-31",t.free);
    await activate(grid.getByRole("button",{name:t.next,exact:true}));
    await activate(grid.getByRole("button",{name:t.next,exact:true}));
    await month("2024-02-01",29,3); // 1 Feb 2024 Thursday
    await expect(dayPanel.getByRole("textbox",{name:t.reason,exact:true})).toHaveValue("");
    const leapLabel=await day("2024-02-29",t.closed,locale==="ar"?"الخميس":"Donnerstag");
    await expect(dayPanel.getByRole("textbox",{name:t.reason,exact:true})).toHaveValue(reason);
    const bytes=await grid.screenshot();
    const file=imageDir+"/calendar-civil-leap-"+profile+"-"+locale+".png";
    await writeFile(file,bytes);
    shots.push({path:file,sha256:createHash("sha256").update(bytes).digest("hex")});
    await activate(grid.getByRole("button",{name:t.next,exact:true}));
    await month("2024-03-01",31,4); // 1 Mar 2024 Friday
    const march=await day("2024-03-01",t.teaching);
    await expect(dayPanel.getByRole("textbox",{name:t.reason,exact:true})).toHaveValue("");
    await activate(grid.getByRole("button",{name:t.previous,exact:true}));
    await month("2024-02-01",29,3);
    await day("2024-02-29",t.closed);
    await expect(dayPanel.getByRole("textbox",{name:t.reason,exact:true})).toHaveValue(reason);
    // Historical range: distinct, supported fallback, not proof of in-range Today.
    await activate(grid.getByRole("button",{name:t.today,exact:true}));
    await month("2023-12-01",31,4);
    await expect(fallback).toHaveValue("2023-12-01");
    expect(await page.evaluate(()=>Intl.DateTimeFormat().resolvedOptions().timeZone)).toBe(browserZone);
    expect({settings:await settings(),years:await years(),days:await days()}).toEqual(baseline);
    samples.push({locale,dates:["2023-12-31","2024-01-01","2024-02-29","2024-03-01"],labels:[december,january,leapLabel,march],
      monthLengths:[31,31,29,31],firstColumnsMondayZero:[4,0,3,4],mondayFirst:true,
      officialLeapReasonMatchedOnlyIntendedSelection:true,historicalTodaySelectedStart:true});
  }
  expect(writes).toBe(0);
  expect(daysReads).toBe(2);
  await writeFile(manifestDir+"/calendar-civil-leap-"+profile+".json",JSON.stringify({
    caseId:"UI-T10-04",owner:"WF-061",profile,fixture:"signed-isolated-school-leap-calendar",timezone,
    noBrowserClockOrTimezoneOverride:true,noBrowserWrites:true,authorityUnchanged:true,samples,screenshots:shots,
  },null,2)+"\n");
 }finally{await school.close();}
});

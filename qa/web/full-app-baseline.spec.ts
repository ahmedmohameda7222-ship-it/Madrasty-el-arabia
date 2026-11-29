import {mkdirSync,writeFileSync} from "node:fs";
import {createHash} from "node:crypto";
import {test,expect,type Page} from "@playwright/test";
import {schoolFixtures,type Principal,type Persona} from "../fixtures/school";
import {setUpCalendar} from "../fixtures/calendar";
import {fixtureApi} from "../support/api";
import {localOrigin} from "../support/target";

const baseline = "b90fab0bec705b4bf25eb8e43f4f6f8eaa6de77a";
const staticRoutes = [
  "account/preferences",
  "account/profile",
  "account/security",
  "directory",
  "",
  "school/home/tasks",
  "school/more/academics",
  "school/more/assignments",
  "school/more/attendance/history",
  "school/more/attendance",
  "school/more/bank",
  "school/more/broadcasts",
  "school/more/calendar",
  "school/more/classes",
  "school/more/curriculum",
  "school/more/enrollment-stops",
  "school/more/evaluations",
  "school/more/events",
  "school/more/exams",
  "school/more/fee-settings",
  "school/more/finance-reports",
  "school/more/grading",
  "school/more/homework",
  "school/more/invoices",
  "school/more/issue-invoices",
  "school/more/message-reports",
  "school/more/news",
  "school/more/notifications",
  "school/more/oversight",
  "school/more/receipts",
  "school/more/record-payment",
  "school/more/reports",
  "school/more/stop-reviews",
  "school/more/timetable",
  "school/students/import",
  "staff/access",
  "staff/invitations"
] as const;
const publicRoutes = ["account/sign-in","install","invite","account/security/recover","account/security/email","account/security/activate"];
const common = ["school/home","school/messages","school/calendar","school/more"];
const scenarios = [
  ["admin","admin"],["admin-two","admin"],["office","admin"],["finance","admin"],["supervisor","admin"],
  ["teacher","teacher"],["teacher-other","teacher"],["substitute","teacher"],["dual-role","teacher"],
  ["guardian-ar","guardian"],["guardian-de","guardian"],["guardian-other","guardian"],
] as const satisfies readonly (readonly [Principal,Persona])[];
type Target = {route:string;required:boolean;label?:string};
type Record = {route:string;required:boolean;label?:string;role:string;locale:string;viewport:string;theme:string;status?:number;finalPath?:string;state:string;files:string[];error?:string};
const views=[{name:"mobile",width:390,height:844},{name:"desktop",width:1280,height:900}];
function safe(s:string){return s.replace(/[^a-zA-Z0-9_-]+/g,"-").slice(0,110)}
async function snapshot(page:Page,dir:string,record:Record,target:Target,view:typeof views[number],theme:"light"|"dark"){
  const id=safe(target.label??target.route)+"-"+createHash("sha256").update(target.route).digest("hex").slice(0,10);
  const options={animations:"disabled",style:"nextjs-portal{display:none!important}"} as const;
  try{
    await page.setViewportSize({width:view.width,height:view.height});
    await page.emulateMedia({colorScheme:theme,reducedMotion:"reduce"});
    const response=await page.goto("/"+record.locale+"/"+target.route,{waitUntil:"domcontentloaded",timeout:30000});
    record.status=response?.status();
    record.finalPath=new URL(page.url()).pathname+new URL(page.url()).search;
    if(record.status===403||record.status===404){record.state="denied-or-not-found";return}
    if(record.finalPath.split("?")[0]!=="/"+record.locale+"/"+target.route.split("?")[0]){record.state="redirect";return}
    const schoolContent=page.locator(".school-content").first();
    const main=await schoolContent.count()?schoolContent:page.locator("main").first();
    await expect(main).toBeVisible({timeout:15000});
    await expect(main.locator('[data-async-state="loading"]')).toHaveCount(0,{timeout:20000});
    await expect(page.locator("html")).toHaveAttribute("lang",record.locale);
    await page.evaluate(()=>document.fonts.ready);
    record.state=await main.evaluate(el=>{
      if(el.querySelector('[data-async-state="forbidden"]'))return "forbidden";
      if(el.querySelector('[data-async-state="error"]'))return "error";
      if(el.querySelector('[data-async-state="offline"]'))return "offline";
      if(el.querySelector('[data-async-state="empty"],[data-async-state="filtered-empty"]'))return "empty";
      return el.textContent?.trim()?"rendered":"blank";
    });
    if(record.status===undefined||record.status<200||record.status>=300)record.state="http-error";
    const prefix=dir+"/"+view.name+"/"+theme+"/"+id;
    mkdirSync(dir+"/"+view.name+"/"+theme,{recursive:true});
    const write=async(suffix:string)=>{const file=prefix+"-"+suffix+".png";await page.screenshot({...options,path:file});record.files.push(file)};
    const scroll=page.locator(".school-content").first();
    if(await scroll.count()){
      const {height,max}=await scroll.evaluate(el=>({height:el.clientHeight,max:Math.max(0,el.scrollHeight-el.clientHeight)}));
      const positions=[0];for(let y=Math.max(100,height-100);y<max;y+=Math.max(100,height-100))positions.push(y);
      if(max>0)positions.push(max);
      for(const [i,y] of positions.entries()){await scroll.evaluate((el,p)=>el.scrollTop=p,y);await write("scroll-"+String(i).padStart(3,"0"));}
    }else{
      await page.evaluate(()=>window.scrollTo(0,0));await write("viewport");
      const max=await page.evaluate(()=>document.documentElement.scrollHeight-innerHeight);
      for(let y=view.height-100,i=1;y<max;y+=view.height-100,i++){await page.evaluate(p=>window.scrollTo(0,p),y);await write("scroll-"+i)}
      if(max>0){await page.evaluate(()=>window.scrollTo(0,document.documentElement.scrollHeight));await write("bottom")}
    }
  }catch(e){record.error=String(e).slice(0,500);record.state="failed"}
}
for(const [principal,persona] of scenarios)for(const locale of ["ar","de"] as const){
  test("baseline "+principal+" "+locale,async({browser})=>{
    test.setTimeout(2400000);
    const school=schoolFixtures();
    const dir="qa-artifacts/baseline/"+principal+"/"+locale;
    mkdirSync(dir,{recursive:true});
    const records:Record[]=[];
    const context=await browser.newContext({baseURL:localOrigin,locale:locale==="ar"?"ar-EG":"de-DE"});
    try{
      await school.seed();
      const admin=await school.bearer("admin","admin");
      const fixture=await setUpCalendar(school,admin);
      const token=principal==="admin"?admin:await school.bearer(principal,persona);
      await context.addCookies([{name:"madrasty-session",value:token,url:localOrigin,httpOnly:true,sameSite:"Lax"}]);
      const page=await context.newPage();
      page.setDefaultTimeout(15000);
      const targets=new Map<string,Target>();
      const add=(route:string,required=false,label?:string)=>targets.set(route,{route,required:required||Boolean(targets.get(route)?.required),label});
      for(const route of staticRoutes)add(route);
      for(const route of common)add(route,true);
      if(persona==="admin"){add("school/students",principal==="admin");add("school/home/tasks",principal==="admin");}
      if(persona==="teacher")add("school/attendance",principal==="teacher");
      if(persona==="guardian")add("school/children",true);
      // Discover all links exposed by the actual permission-aware navigation.
      await page.goto("/"+locale+"/school/more");
      await expect(page.locator(".more-index")).toBeVisible({timeout:30000});
      for(const summary of await page.locator(".more-index details:not([open]) > summary").all())await summary.click().catch(()=>{});
      for(const href of await page.locator(".more-index a[href]").evaluateAll(els=>els.map(el=>el.getAttribute("href")))){
        if(href?.startsWith("/"+locale+"/"))add(href.slice(locale.length+2),true);
      }
      if(principal==="admin"){
        add("school/students?view=guardians",true);add("school/students?add=family",true);add("school/students/import",true);
        add("school/more/classes?year="+fixture.year.id+"&class="+fixture.apple.id,true,"class-detail");
        const q=await fixtureApi(school,"/school/work-queues",{token,persona});
        for(const row of q.payload.data.queues??[])if(row.state==="ready"&&typeof row.route==="string"){
          add((row.route.startsWith("/")?row.route.slice(1):row.route)+(row.filters?.asOf?"?asOf="+row.filters.asOf:""),true,"queue-"+row.key);
        }
      }
      if(persona==="guardian"&&principal!=="guardian-other"){
        const c=await fixtureApi(school,"/me/children",{token,persona});
        const data=c.payload.data;const children=Array.isArray(data)?data:(data.children??[]);
        for(const child of children){const id=child.id??child.childId;if(typeof id==="string"){
          add("school/children?child="+id,true,"child-"+id);
          add("school/children/"+id+"/attendance",false,"child-attendance-"+id);
          add("school/children/"+id+"/excuse",false,"child-excuse-"+id);
        }}
      }
      for(const target of targets.values())for(const view of views)for(const theme of ["light","dark"] as const){
        const record:Record={...target,role:principal,locale,viewport:view.name,theme,state:"not-run",files:[]};
        records.push(record);await snapshot(page,dir,record,target,view,theme);
        // Persist continuously so a timeout cannot silently erase evidence.
        writeFileSync(dir+"/manifest.json",JSON.stringify({baseline,head:process.env.GITHUB_SHA,persona,records},null,2));
      }
      // Public pages use a clean session; no application state or session token is exported.
      if(principal==="admin"){
        const anonymous=await browser.newContext({baseURL:localOrigin});try{
          const publicPage=await anonymous.newPage();
          for(const route of publicRoutes)for(const view of views)for(const theme of ["light","dark"] as const){
            const target={route,required:true};
            const record:Record={...target,role:"public",locale,viewport:view.name,theme,state:"not-run",files:[]};
            records.push(record);await snapshot(publicPage,dir+"/public",record,target,view,theme);
          }
        }finally{await anonymous.close()}
      }
    }finally{
      writeFileSync(dir+"/manifest.json",JSON.stringify({baseline,head:process.env.GITHUB_SHA,persona,records},null,2));
      await context.close();await school.close();
    }
    const missing=records.filter(r=>r.required&&(!["rendered","empty"].includes(r.state)||!r.files.length));
    expect(missing.map(r=>[r.route,r.state,r.error]),"Required route evidence must not be missing or denied").toEqual([]);
  });
}

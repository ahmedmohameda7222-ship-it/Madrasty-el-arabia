import {createHash,randomUUID} from "node:crypto";
import {mkdir,writeFile} from "node:fs/promises";
import {expect,test,type Locator,type Response} from "@playwright/test";
import {financeFamilySummary} from "../../packages/contracts/src/finance/families";
import {invoiceSummary} from "../../packages/contracts/src/finance/invoices";
import {schoolFixtures} from "../fixtures/school";
import {schoolClock} from "../fixtures/clock";
import {fixtureApi} from "../support/api";
import {browserOptionsFor} from "../support/editor-platform";
import {localOrigin,performanceProduction} from "../support/target";

const adapter=process.env.QA_V3_FAMILY_FINANCE_EMPTY_ADAPTER??"android";
const browserOptions=browserOptionsFor(adapter);
test.use({...browserOptions,viewport:adapter==="web"?browserOptions.viewport:{width:320,height:844},serviceWorkers:"block"});
const presentations=[
 {locale:"de",heading:"Familienrechnungen",query:"Familie, Schüler oder Erziehungsberechtigte suchen",find:"Suchen",clear:"Suche leeren",
  back:"Zurück zu Familien",trueEmpty:"Es gibt noch keine Einträge",noBills:"Keine Rechnungen in diesem Zeitraum",filtered:"Keine Treffer für diese Suche"},
 {locale:"ar",heading:"فواتير العائلات",query:"بحث باسم العائلة أو الطالب أو ولي الأمر",find:"بحث",clear:"مسح البحث",
  back:"العودة إلى العائلات",trueEmpty:"لا توجد سجلات بعد",noBills:"لا توجد فواتير لهذه الفترة",filtered:"لا توجد نتائج لهذا البحث"},
] as const;

test("UI-T09-08 signed Family Finance distinguishes zero family invoices from a nonmatching family query",async({page,context,browserName})=>{
 test.setTimeout(110_000);
 expect(browserName).toBe(adapter==="ios"?"webkit":"chromium");
 const school=schoolFixtures();
 try{
  await school.seed();
  const token=await school.bearer("admin","admin"),auth={token,persona:"admin" as const};
  const period=schoolClock.month,name="QA Finance "+randomUUID().slice(0,8),missing="QA missing family "+randomUUID();
  const {payload}=await fixtureApi(school,"/school/families",{
   ...auth,method:"POST",key:randomUUID(),status:201,body:{displayName:name,situation:"separated",
    guardians:[{displayName:"QA Parent",contactEmail:null,contactPhone:null,correspondenceLocale:"de"}],
    children:[{displayName:"QA Child",guardianLinks:[{guardianIndex:0,relationship:"mother",approved:true}]}],
   },
  });
  const family=payload.data.familyId as string;
  expect(family).toMatch(/^[a-f0-9-]{36}$/);
  const familyExp=new URLSearchParams({limit:"25",period,q:""});
  const invoicesExp=new URLSearchParams({limit:"25",period,familyId:family});
  const readFamilies=async()=>financeFamilySummary.array().parse((await fixtureApi(school,"/finance/families?"+familyExp,auth)).payload.data);
  const readInvoices=async()=>invoiceSummary.array().parse((await fixtureApi(school,"/finance/invoices?"+invoicesExp,auth)).payload.data);
  const baseline=(await readFamilies()).map(row=>row.id);
  expect(baseline).toContain(family);
  expect(await readInvoices()).toEqual([]);
  const browserWrites:string[]=[];
  await context.route(url=>url.origin===localOrigin,async route=>{
   const request=route.request(),path=new URL(request.url()).pathname;
   if(path.startsWith("/api/v1/")&&!["GET","HEAD","OPTIONS"].includes(request.method())){
    browserWrites.push(request.method()+" "+path);await route.abort();
   }else await route.continue();
  });
  const wait=(path:string,exact:Record<string,string>)=>page.waitForResponse((response:Response)=>{
   const u=new URL(response.url());
   return u.origin===localOrigin&&u.pathname==="/api/v1"+path&&u.searchParams.get("period")===period&&
    Object.entries(exact).every(([key,value])=>u.searchParams.get(key)===value)&&response.request().method()==="GET";
  });
  const rows=async(expected:Promise<Response>)=>{
   const response=await expected;expect(response.status()).toBe(200);
   return (await response.json()).data;
  };
  const activate=(locator:Locator)=>adapter==="web"?locator.click():locator.tap();
  await mkdir("qa-artifacts/ui-after",{recursive:true});
  await mkdir("qa-artifacts/ui-manifests",{recursive:true});
  const observations=[];
  for(const copy of presentations){
   await context.addCookies([{
    name:performanceProduction?"__Host-madrasty-session":"madrasty-session",value:token,url:localOrigin,
    httpOnly:true,secure:performanceProduction,sameSite:"Lax",
   },{name:"madrasty-ui-locale",value:copy.locale,url:localOrigin}]);
   const path="/"+copy.locale+"/school/more/invoices";
   const capture=async(stage:string,locator:Locator)=>{
    const target="qa-artifacts/ui-after/family-finance-empty-"+adapter+"-"+copy.locale+"-"+stage+".png";
    const bytes=await locator.screenshot({path:target,animations:"disabled"});
    return {path:target,sha256:createHash("sha256").update(bytes).digest("hex")};
   };
   const genuine=wait("/finance/invoices",{familyId:family});
   await page.goto(path+"?"+new URLSearchParams({family,period}));
   expect(invoiceSummary.array().parse(await rows(genuine))).toEqual([]);
   await expect(page.locator(".school-shell")).toHaveAttribute("data-platform",adapter);
   const area=page.getByRole("heading",{name:copy.heading,exact:true}).locator("..");
   const familyRow=area.locator('a[id="family-finance-row-'+family+'"]');
   const assertFamilyRow=async()=>{
    await expect(familyRow).toBeVisible();
    await expect(familyRow.locator("strong bdi").first()).toHaveText(name);
    await expect(familyRow).toHaveAccessibleName(new RegExp("^"+name+" "));
    const href=new URL((await familyRow.getAttribute("href"))!,localOrigin);
    expect(href.searchParams.get("family")).toBe(family);
    expect(href.searchParams.get("period")).toBe(period);
   };
   const zero=area.locator('[data-async-state="empty"][role="status"]');
   await expect(zero).toHaveText(copy.trueEmpty);
   await expect(zero.locator("a,button")).toHaveCount(0);
   await expect(area.getByText(copy.noBills,{exact:true})).toBeVisible();
   const shots=[await capture("true-zero",zero)];
   const existingCaller=area.getByRole("link",{name:copy.back,exact:true});
   const list=wait("/finance/families",{q:""});
   await activate(existingCaller);
   expect(financeFamilySummary.array().parse(await rows(list)).map(row=>row.id)).toEqual(baseline);
   await assertFamilyRow();
   const input=area.getByRole("searchbox",{name:copy.query,exact:true});
   await input.fill(missing);
   const misses=wait("/finance/families",{q:missing});
   await activate(area.getByRole("button",{name:copy.find,exact:true}));
   expect(financeFamilySummary.array().parse(await rows(misses))).toEqual([]);
   const filtered=area.locator('[data-async-state="empty"][role="status"],[data-async-state="filtered-empty"][role="status"]');
   await expect(filtered).toBeVisible();
   shots.push(await capture("query-zero",filtered));
   await expect(filtered).toHaveAttribute("data-async-state","filtered-empty");
   await expect(filtered).toHaveText(copy.filtered);
   await expect(filtered.locator("a,button")).toHaveCount(0);
   await expect(area.locator('[role="alert"],[data-async-state="empty"]')).toHaveCount(0);
   await expect(familyRow).toHaveCount(0);
   const restore=wait("/finance/families",{q:""});
   await activate(area.getByRole("button",{name:copy.clear,exact:true}));
   expect(financeFamilySummary.array().parse(await rows(restore)).map(row=>row.id)).toEqual(baseline);
   await expect(input).toHaveValue("");
   await expect(input).toBeFocused();
   await assertFamilyRow();
   await expect(filtered).toHaveCount(0);
   await expect.poll(()=>new URL(page.url()).searchParams.get("q")).toBeNull();
   const current=new URL(page.url());
   expect(current.searchParams.get("period")).toBe(period);
   expect(current.searchParams.get("q")).toBeNull();
   expect(shots[0].sha256).not.toBe(shots[1].sha256);
   observations.push({locale:copy.locale,trueInvoices:0,matchingFamilies:0,restoredFamilies:baseline.length,noNoticeActions:true,shots});
  }
  expect((await readFamilies()).map(row=>row.id)).toEqual(baseline);
  expect(await readInvoices()).toEqual([]);
  expect(browserWrites).toEqual([]);
  await writeFile("qa-artifacts/ui-manifests/family-finance-empty-"+adapter+".json",JSON.stringify({
   candidate:process.env.GITHUB_SHA,fixture:school.run,caseId:"UI-T09-08",owner:"WF-031",adapter,period,writes:0,observations,
  }));
 }finally{await school.close();}
});

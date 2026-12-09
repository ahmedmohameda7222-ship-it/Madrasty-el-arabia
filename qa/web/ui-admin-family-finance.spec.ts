import {expect,test} from "@playwright/test";
import {randomUUID} from "node:crypto";
import {schoolFixtures} from "../fixtures/school";
import {fixtureApi} from "../support/api";
import {schoolClock} from "../fixtures/clock";
import {localOrigin,performanceProduction} from "../support/target";

for(const locale of ["de","ar"] as const){
 test("family invoice default, payer warning and return context "+locale,async({page,context},info)=>{
  test.setTimeout(120000);
  const school=schoolFixtures();
  try{
   await school.seed();
   const token=await school.bearer("admin","admin");
   const name="QA Finance "+randomUUID().slice(0,8);
   const childName="QA Child "+randomUUID().slice(0,8);
   const {payload}=await fixtureApi(school,"/school/families",{token,persona:"admin",method:"POST",status:201,key:randomUUID(),body:{
    displayName:name,situation:"separated",guardians:[{displayName:"QA Parent",contactEmail:null,contactPhone:null,correspondenceLocale:locale}],
    children:[{displayName:childName,guardianLinks:[{guardianIndex:0,relationship:"mother",approved:true}]}]
   }});
   const prefix=performanceProduction?"__Host-madrasty-":"madrasty-";
   await context.addCookies([{name:prefix+"session",value:token,url:localOrigin,httpOnly:true,secure:performanceProduction,sameSite:"Lax"}]);
   await page.setViewportSize({width:locale==="de"?320:430,height:844});
   await page.emulateMedia({colorScheme:locale==="de"?"light":"dark"});
   await page.goto("/"+locale+"/school/more/invoices");
   await expect(page.getByRole("heading",{name:locale==="ar"?"فواتير العائلات":"Familienrechnungen",exact:true})).toBeVisible();
   const search=page.getByRole("searchbox");
   await expect(search).toBeVisible();
   await search.fill(name);
   await page.getByRole("button",{name:locale==="ar"?"بحث":"Suchen",exact:true}).click();
   const family=page.getByRole("link",{name,exact:true});
   await expect(family).toBeVisible();
   await page.screenshot({path:info.outputPath("family-finance-list.png"),fullPage:true});
   await family.click();
   await expect.poll(()=>new URL(page.url()).searchParams.get("family")).toBe(payload.data.familyId);
   await expect(page.getByText(childName,{exact:true})).toBeVisible();
   await expect(page.getByText(locale==="ar"?/مسؤول الدفع: غير محدد أو غير متاح/:/Zahlungspflichtig: Nicht festgelegt oder nicht verfügbar/)).toBeVisible();
   await expect(page.getByRole("link",{name:locale==="ar"?"إنشاء فاتورة":"Rechnung erstellen",exact:true})).toHaveAttribute("href",new RegExp("kind=custom_monthly"));
   await page.screenshot({path:info.outputPath("family-finance-detail.png"),fullPage:true});
   await page.getByRole("link",{name:locale==="ar"?"رجوع للعائلات":"Zurück zu Familien",exact:true}).click();
   await expect(search).toHaveValue(name);
   await expect(family).toBeVisible();
   expect(new URL(page.url()).searchParams.get("period")).toBe(schoolClock.month);
  }finally{await school.close();}
 });
}

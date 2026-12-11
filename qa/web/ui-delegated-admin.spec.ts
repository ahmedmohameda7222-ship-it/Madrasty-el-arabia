import {expect,test} from "@playwright/test";
import {schoolFixtures} from "../fixtures/school";
import {setUpCalendar} from "../fixtures/calendar";
import {fixtureApi} from "../support/api";
import {localOrigin, performanceProduction} from "../support/target";

// Use actual restricted fixture identities, not an intercepted capability response.
// Inspect the visible menu, execute an authorized journey, and probe denied APIs
// with real resource identifiers. No writes or capabilities are granted by the test.
const roles=[
  {principal:"office",students:true,finance:true,supervision:true,route:"/school/more/assignments",heading:"Lehrkräfte und Verwaltung"},
  {principal:"finance",students:true,finance:true,supervision:true,route:"/school/more/invoices",heading:"Familienrechnungen"},
  {principal:"supervisor",students:true,finance:true,supervision:true,route:"/school/more/oversight",heading:"Klassen"},
  {principal:"admin-two",students:true,finance:true,supervision:true,route:"/school/more/oversight",heading:"Klassen"},
] as const;

for(const role of roles){
  test("delegated "+role.principal+" menu and server permissions agree",async({page,context})=>{
    test.setTimeout(120_000);
    const school=schoolFixtures();
    try{
      await school.seed();
      const admin=await school.bearer("admin","admin");
      const {year,apple,ids}=await setUpCalendar(school,admin);
      const token=await school.bearer(role.principal,"admin");
      await context.addCookies([
        {name:performanceProduction?"__Host-madrasty-session":"madrasty-session",value:token,url:localOrigin,httpOnly:true,secure:performanceProduction,sameSite:"Lax"},
        {name:"madrasty-ui-locale",value:"de",url:localOrigin,sameSite:"Lax"},
      ]);
      await page.setViewportSize({width:390,height:844});
      await page.goto("/de/school/more");
      await expect(page.locator(".more-index")).toBeVisible();
      const nav=page.locator(".school-nav > a");
      await expect(nav).toHaveCount(role.students?5:4);
      await expect(page.locator('.school-nav > a[href="/de/school/students"]')).toHaveCount(role.students?1:0);
      // The existing management page is Hauptadmin-only, even for an
      // former access administrator: R8 removes non-root grant access.
      await expect(page.locator('.more-index a[href="/de/staff/access"]')).toHaveCount(0);
      await expect(page.locator('.more-index a[href="/de/school/more/invoices"]')).toHaveCount(role.finance?1:0);
      await expect(page.locator('.more-index a[href="/de/school/more/oversight"]')).toHaveCount(role.supervision?1:0);

      const allowedLink=page.locator('.more-index a[href="/de'+role.route+'"]');
      const group=page.locator(".more-index .more-group").filter({has:page.locator('a[href="/de'+role.route+'"]')});
      await expect(group).toHaveCount(1);
      await expect(allowedLink).toBeVisible();
      await allowedLink.click();
      await expect(page).toHaveURL(url=>url.pathname==="/de"+role.route,{timeout:30_000});
      await expect(page.getByRole("heading",{name:role.heading,exact:true,level:1})).toBeVisible({timeout:30000});
      if(role.route.endsWith("assignments"))await expect(page.getByRole("button",{name:"Lehrkraft hinzufügen",exact:true})).toBeVisible();
      if(role.route.endsWith("oversight"))await expect(page.getByRole("button",{name:new RegExp(apple.code)})).toBeVisible();
      if(role.finance&&role.route.endsWith("invoices"))await expect(page.getByRole("searchbox")).toBeVisible();
      const options={token,persona:"admin" as const};
      // Native clients use the same bearer-authenticated capability response.
      // Keep the old data array and prove the root-only flag is independent.
      const rootAccess=(await fixtureApi(school,"/auth/capabilities",{token:admin,persona:"admin"})).payload;
      expect(rootAccess.data).toContain("access.manage");
      expect(rootAccess.meta.mayManageStaffAccess).toBe(true);
      const delegatedAccess=(await fixtureApi(school,"/auth/capabilities",options)).payload;
      expect(Array.isArray(delegatedAccess.data)).toBe(true);
      expect(delegatedAccess.meta.mayManageStaffAccess).toBe(false);
      expect(delegatedAccess.data).not.toContain("access.manage");
      expect([...delegatedAccess.data].sort()).toEqual(rootAccess.data.filter((key:string)=>key!=="access.manage").sort());
      for(const check of [
        {path:"/school/students?limit=100",allowed:role.students},
        {path:"/finance/invoices?limit=25",allowed:role.finance},
        {path:"/school/monitor/classes?yearId="+year.id,allowed:role.supervision},
      ]){
        const result=await fixtureApi(school,check.path,{...options,status:check.allowed?200:403});
        if(!check.allowed){
          expect(result.payload.error.code).toBe("forbidden");
          expect(result.payload.data).toBeUndefined();
        }else{
          expect(Array.isArray(result.payload.data)).toBe(true);
          if(check.path.startsWith("/school/students"))expect(result.payload.data.some((row:{id:string})=>row.id===ids.ahmed)).toBe(true);
          if(check.path.startsWith("/school/monitor"))expect(result.payload.data.some((row:{classId:string;studentCount:number})=>row.classId===apple.id&&row.studentCount===2)).toBe(true);
        }
      }
      const rootGrants=(await fixtureApi(school,"/staff/"+ids.office+"/grants",{token:admin,persona:"admin"})).payload.data;
      if(role.principal==="admin-two"){
        const denied=await fixtureApi(school,"/staff/"+ids.office+"/grants",{...options,method:"PATCH",
          body:{revision:rootGrants.revision,personas:rootGrants.personas,capabilities:rootGrants.capabilities,inboxAssignments:rootGrants.inboxAssignments},
          status:403});
        expect(denied.payload.error.code).toBe("forbidden");
        const after=(await fixtureApi(school,"/staff/"+ids.office+"/grants",{token:admin,persona:"admin"})).payload.data;
        expect(after).toEqual(rootGrants);
      }else{
        await fixtureApi(school,"/staff/"+ids.office+"/grants",{...options,status:403});
      }
    }finally{await school.close();}
  });
}


test("non-admin capability projection fails closed without changing the array contract",async()=>{
  const school=schoolFixtures();
  try{
    await school.seed();
    for(const entry of [{principal:"teacher",persona:"teacher"},{principal:"guardian-de",persona:"guardian"}] as const){
      const token=await school.bearer(entry.principal,entry.persona);
      const {payload}=await fixtureApi(school,"/auth/capabilities",{token,persona:entry.persona});
      expect(payload.data).toEqual([]);
      expect(payload.meta.mayManageStaffAccess).toBe(false);
    }
    const denied=await fixtureApi(school,"/auth/capabilities",{status:401});
    expect(denied.payload.error.code).toBe("unauthenticated");
    expect(denied.payload.data).toBeUndefined();
  }finally{await school.close();}
});

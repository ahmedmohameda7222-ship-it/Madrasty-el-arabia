import {expect,test} from "@playwright/test";
import {schoolFixtures} from "../fixtures/school";
import {setUpCalendar} from "../fixtures/calendar";
import {fixtureApi} from "../support/api";
import {localOrigin} from "../support/target";

// Use actual restricted fixture identities, not an intercepted capability response.
// Inspect the visible menu, execute an authorized journey, and probe denied APIs
// with real resource identifiers. No writes or capabilities are granted by the test.
const roles=[
  {principal:"office",students:true,finance:false,supervision:false,route:"/school/more/assignments",heading:"Lehrkraft hinzufügen"},
  {principal:"finance",students:false,finance:true,supervision:false,route:"/school/more/invoices",heading:"Rechnungen"},
  {principal:"supervisor",students:false,finance:false,supervision:true,route:"/school/more/oversight",heading:"Klassen"},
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
        {name:"madrasty-session",value:token,url:localOrigin,httpOnly:true,sameSite:"Lax"},
        {name:"madrasty-ui-locale",value:"de",url:localOrigin,sameSite:"Lax"},
      ]);
      await page.setViewportSize({width:390,height:844});
      await page.goto("/de/school/more");
      await expect(page.locator(".more-index")).toBeVisible();
      const nav=page.locator(".school-nav > a");
      await expect(nav).toHaveCount(role.students?5:4);
      await expect(page.locator('.school-nav > a[href="/de/school/students"]')).toHaveCount(role.students?1:0);
      // The existing management page is Hauptadmin-only, even for an
      // additional access administrator whose API may allow grant reads.
      await expect(page.locator('.more-index a[href="/de/staff/access"]')).toHaveCount(0);
      await expect(page.locator('.more-index a[href="/de/school/more/invoices"]')).toHaveCount(role.finance?1:0);
      await expect(page.locator('.more-index a[href="/de/school/more/oversight"]')).toHaveCount(role.supervision?1:0);

      const allowedLink=page.locator('.more-index a[href="/de'+role.route+'"]');
      const group=page.locator(".more-index details").filter({has:page.locator('a[href="/de'+role.route+'"]')});
      await expect(group).toHaveCount(1);
      if(await group.getAttribute("open")===null)await group.locator("summary").click();
      await expect(allowedLink).toBeVisible();
      await allowedLink.click();
      await expect(page).toHaveURL("/de"+role.route,{timeout:30_000});
      await expect(page.getByRole("heading",{name:role.heading,exact:true,level:1})).toBeVisible();
      if(role.supervision)await expect(page.getByRole("button",{name:new RegExp(apple.code)})).toBeVisible();
      if(role.finance&&role.route.endsWith("invoices"))await expect(page.getByText("Keine Rechnungen für diese Auswahl.",{exact:true})).toBeVisible();
      const options={token,persona:"admin" as const};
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

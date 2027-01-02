import {test,expect} from "@playwright/test";
import {randomUUID} from "node:crypto";
import {schoolFixtures} from "../fixtures/school";
import {setUpCalendar} from "../fixtures/calendar";
import {fixtureApi} from "../support/api";
import {fixtureEmail,localOrigin,performanceProduction} from "../support/target";

test("Admin staff tabs show one exact dual-role identity, role-gated add and direct profile",async({page,context})=>{
 test.setTimeout(120000);
 const school=schoolFixtures();try{
   await school.seed();const token=await school.bearer("admin","admin"),auth={token,persona:"admin" as const};
   await setUpCalendar(school,token);
   const target=(await fixtureApi(school,"/staff/admin-candidates?q="+encodeURIComponent(fixtureEmail(school.run,"teacher")),auth)).payload.data[0];
   const promoted=(await fixtureApi(school,"/staff/"+target.accountId+"/admin-membership",{...auth,method:"PATCH",key:randomUUID(),body:{enabled:true,revision:target.revision}})).payload.data;
   const teacher=(await fixtureApi(school,"/school/staff?directoryRole=teacher&query="+encodeURIComponent(fixtureEmail(school.run,"teacher")),auth)).payload.data[0];
   const admin=(await fixtureApi(school,"/school/staff?directoryRole=admin&query="+encodeURIComponent(fixtureEmail(school.run,"teacher")),auth)).payload.data[0];
   expect(admin.id).toBe(teacher.id);expect(admin.accountId).toBe(promoted.accountId);
   await context.addCookies([{name:performanceProduction?"__Host-madrasty-session":"madrasty-session",value:token,url:localOrigin,httpOnly:true,secure:performanceProduction,sameSite:"Lax"}]);
   await page.goto("/de/school/more/assignments");
   const row=page.locator("#staff-row-"+teacher.id);
   await expect(row).toBeVisible();await expect(page.locator("[data-staff-detail]")).toHaveCount(0);
   await page.getByRole("button",{name:"Admins",exact:true}).click();
   await expect(row).toBeVisible();await expect(page.getByRole("button",{name:"Admin hinzufügen",exact:true})).toBeVisible();
   await row.click();
   await expect(page).toHaveURL(url=>url.searchParams.get("staff")===teacher.id);
   await expect(page.locator("[data-staff-detail]")).toHaveAttribute("data-staff-detail",teacher.id);
   await expect(row).toHaveCount(0);
   await expect(page.getByRole("region",{name:"Admin-Berechtigungen"})).toBeVisible();
   await page.getByRole("button",{name:"Zurück",exact:true}).click();await expect(row).toBeVisible();
   await expect(page.getByRole("button",{name:"Admins",exact:true})).toHaveAttribute("aria-pressed","true");
 }finally{await school.close();}
});

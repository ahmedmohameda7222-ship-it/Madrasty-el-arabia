import { expect, test } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { schoolFixtures } from "../fixtures/school";
import { fixtureApi } from "../support/api";
import { localOrigin, performanceProduction } from "../support/target";

for (const scenario of [
  { actor:"guardian-de", persona:"guardian", locale:"de", path:"homework", expected:"Keine offenen Hausaufgaben" },
  { actor:"guardian-ar", persona:"guardian", locale:"ar", path:"exams", expected:"لا توجد سجلات بعد" },
  { actor:"teacher-other", persona:"teacher", locale:"de", path:"evaluations", expected:"Für Sie sind derzeit keine Klassen zur Beurteilung verfügbar." },
] as const) {
  test(scenario.persona + " " + scenario.locale + " " + scenario.path + " explains missing academic records without unauthorized action", async ({page,context}) => {
    test.setTimeout(120_000);
    const school=schoolFixtures();
    let isolated=false;
    try {
      // The main fixture is intentionally shared by the populated workflow
      // suite. Reserve the existing unused collision namespace for this
      // read-only case, rather than assuming that a previous test never
      // announced an exam or assigned a teacher.
      await school.seed();
      expect(await school.references(school.collisionRun)).toEqual({});
      const ids=await school.seed(school.collisionRun);
      isolated=true;
      const token=await school.bearer(scenario.actor,scenario.persona,school.collisionRun);
      let childQuery="";
      if(scenario.persona==="guardian"){
        const {payload}=await fixtureApi(school,"/me/children?limit=100",{token,persona:"guardian"});
        expect(payload.data.some((child:{id:string})=>child.id===ids.ahmed)).toBe(true);
        childQuery="?child="+ids.ahmed;
        const read=await fixtureApi(school,"/academics/"+scenario.path+"?limit=25&childId="+ids.ahmed,{token,persona:"guardian"});
        expect(read.payload.data,"empty-state fixture must have no records for the exact authorized child").toHaveLength(0);
      }
      if(scenario.persona==="teacher"){
        const {payload}=await fixtureApi(school,"/academics/offerings",{token,persona:"teacher"});
        expect(payload.data.filter((offering:{canGrade:boolean;canPublish:boolean})=>offering.canGrade||offering.canPublish),"empty-offering fixture must have no grading/publishing assignment").toHaveLength(0);
      }
      await context.addCookies([{name:"madrasty-session",value:token,url:localOrigin,httpOnly:true,sameSite:"Lax"}]);
      await page.route("**/*",route=>new URL(route.request().url()).origin===localOrigin?route.continue():route.abort());
      await page.setViewportSize({width:390,height:844});
      await page.goto("/"+scenario.locale+"/school/more/"+scenario.path+childQuery);
      const message=page.locator(".school-content [data-async-state='empty']").filter({hasText:scenario.expected}).first();
      await expect(message).toBeVisible({timeout:30_000});
      if(scenario.path==="exams"){
        await expect(page.getByRole("heading",{name:"الامتحانات القادمة",exact:true})).toBeVisible();
        await expect(page.getByRole("heading",{name:"نتائج الامتحانات",exact:true})).toHaveCount(0);
        await page.getByRole("button",{name:"النتائج",exact:true}).click();
        await expect(page.getByRole("heading",{name:"نتائج الامتحانات",exact:true})).toBeVisible();
        await expect(page.getByRole("heading",{name:"الامتحانات القادمة",exact:true})).toHaveCount(0);
        await expect(page.locator(".reference-exam-section:visible [data-async-state='empty']").filter({hasText:scenario.expected})).toHaveCount(1);
        await page.getByRole("button",{name:"القادمة",exact:true}).click();

      }
      await expect(message).toHaveAttribute("role","status");
      await expect(message.locator("a,button")).toHaveCount(0);
      await expect(page.locator("html")).toHaveAttribute("dir",scenario.locale==="ar"?"rtl":"ltr");
      mkdirSync("qa-artifacts/ui-after",{recursive:true});
      await page.screenshot({path:"qa-artifacts/ui-after/UIX08-"+scenario.persona+"-"+scenario.locale+"-"+scenario.path+"-390-empty.png",animations:"disabled"});
    } finally {
      try {
        await page.close();
        // Existing restricted fixture procedure refuses business-used data;
        // never purge the populated main run or another namespace.
        if(isolated)expect(await school.purgeUnused(school.collisionRun)).toBe(12);
      }finally{await school.close();}
    }
  });
}

test("Admin old academic exam link redirects to safe class monitoring, not an exam editor",async({page,context})=>{
  const school=schoolFixtures();
  try{
    await school.seed();
    const token=await school.bearer("admin","admin");
    await context.addCookies([{name:"madrasty-session",value:token,url:localOrigin,httpOnly:true,sameSite:"Lax"}]);
    await page.setViewportSize({width:390,height:844});
    await page.goto("/ar/school/more/exams");
    await expect(page).toHaveURL(/\/ar\/school\/more\/classes(?:\?.*)?$/,{timeout:20_000});
    await expect(page.getByRole("heading",{name:"الفصول وقيد الطلبة",exact:true})).toBeVisible();
    await expect(page.getByRole("button",{name:"إضافة امتحان"})).toHaveCount(0);
    await expect(page.locator("html")).toHaveAttribute("dir","rtl");
    mkdirSync("qa-artifacts/ui-after",{recursive:true});
    await page.screenshot({path:"qa-artifacts/ui-after/UIX08-admin-ar-exams-safe-monitor-390.png",animations:"disabled"});
  }finally{await school.close();}
});

test("Admin legacy teacher editors redirect to official class monitoring",async({page,context})=>{
  const school=schoolFixtures();
  try{
    await school.seed();
    const token=await school.bearer("admin","admin");
    await context.addCookies([{name:"madrasty-session",value:token,url:localOrigin,httpOnly:true,sameSite:"Lax"}]);
    await page.goto("/de/school/more/attendance");
    await expect(page).toHaveURL(/\/de\/school\/more\/classes(?:\?.*)?$/,{timeout:20_000});
    await expect(page.getByRole("heading",{name:"Klassen und Einschreibungen",exact:true})).toBeVisible();
    await expect(page.getByRole("button",{name:"Anwesenheit bestätigen"})).toHaveCount(0);
    // These are independent deep-link compatibility entries, not a workflow
    // of sequential navigation inside the same document. WebKit dev streamed
    // redirects can still replace the old document after its first paint.
    await page.close();
    for(const editor of ["academics","curriculum"]){
      const entry=await context.newPage();
      try{
        await entry.goto(`/de/school/more/${editor}`);
        await expect(entry).toHaveURL(/\/de\/school\/more\/classes(?:\?.*)?$/,{timeout:20_000});
        await expect(entry.getByRole("heading",{name:"Klassen und Einschreibungen",exact:true})).toBeVisible();
        await expect(entry.getByRole("button",{name:"Anwesenheit bestätigen"})).toHaveCount(0);
      }finally{await entry.close();}
    }
  }finally{await school.close();}
});


test("Teacher legacy attendance review opens the authorized primary workspace and keeps the date",async({page,context})=>{
  const school=schoolFixtures();
  try{
    await school.seed();
    const token=await school.bearer("teacher","teacher");
    await context.addCookies([{name:"madrasty-session",value:token,url:localOrigin,httpOnly:true,sameSite:"Lax"}]);
    // Compile the actual authorized canonical destination and More route
    // before opening the legacy entry in dev. Cold compilation of the
    // redirect target caused a full-document HMR reload in WebKit.
    if(!performanceProduction){
      for(const path of ["/de/school/attendance?date=2026-12-05","/de/school/more","/de/school/more/attendance?date=2026-12-05"]){
        const warm=await context.request.get(localOrigin+path);
        expect(warm.status()).toBe(200);
        await warm.dispose();
      }
    }
    await page.goto("/de/school/more/attendance?date=2026-12-05");
    await expect(page).toHaveURL(/\/de\/school\/attendance\?date=2026-12-05$/);
    await expect(page.locator('.school-nav > a[href*="/school/attendance"]')).toHaveAttribute("aria-current","page");
    // The legacy redirect and the More entry are independent entry points.
    // Close the first document before opening the second: dev compilation
    // of attendance can force an HMR reload into the preceding document.
    await page.close();
    const more=await context.newPage();
    try{
      await more.goto("/de/school/more");
      const learning=more.getByRole("region",{name:"Klasse und Berichte",exact:true});
      await expect(learning).toBeVisible();
      const review=learning.getByRole("link",{name:"Anwesenheit prüfen",exact:true});
      await expect(review).toHaveAttribute("href","/de/school/attendance");
      await review.click();
      await expect(more).toHaveURL(/\/de\/school\/attendance(?:\?.*)?$/);
    }finally{await more.close();}
  }finally{await school.close();}
});

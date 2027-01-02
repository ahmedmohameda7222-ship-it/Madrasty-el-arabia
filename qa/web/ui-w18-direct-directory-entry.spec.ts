import {devices,expect,test} from "@playwright/test";
import {randomUUID} from "node:crypto";
import {schoolFixtures} from "../fixtures/school";
import {setUpCalendar} from "../fixtures/calendar";
import {fixtureApi} from "../support/api";
import {localOrigin,performanceProduction} from "../support/target";

test("directory direct student entry exposes existing family, new family and import without hidden duplicate actions",async({browser},info)=>{
  test.setTimeout(120_000);
  const school=schoolFixtures();
  try{
    await school.seed();
    const admin=await school.bearer("admin","admin"),auth={token:admin,persona:"admin" as const};
    await setUpCalendar(school,admin);
    const groupName="QA W18 Direct Actions "+school.run;
    const created=(await fixtureApi(school,"/school/families",{...auth,method:"POST",status:201,key:randomUUID(),
      body:{displayName:groupName,situation:"unknown",guardians:[{displayName:"QA W18 guardian",contactEmail:null,contactPhone:null,correspondenceLocale:"de"}],
        children:[{displayName:"QA W18 student",classId:null,guardianLinks:[{guardianIndex:0,relationship:"legal",approved:true}]}]}
    })).payload.data;
    const familyId=created.familyId as string;
    const before=(await fixtureApi(school,"/school/families/"+familyId,auth)).payload.data;
    const context=await browser.newContext({...devices["iPhone 13"],baseURL:localOrigin,locale:"de-DE"});
    try{
      await context.addCookies([{name:performanceProduction?"__Host-madrasty-session":"madrasty-session",value:admin,url:localOrigin,httpOnly:true,secure:performanceProduction,sameSite:"Lax"}]);
      const page=await context.newPage(),mutations:string[]=[];
      page.on("request",request=>{if(/^(POST|PATCH|PUT|DELETE)$/.test(request.method())&&new URL(request.url()).pathname.startsWith("/api/v1/school/"))mutations.push(request.method());});
      const root="/de/school/students";
      await page.goto(root);
      const add=page.getByRole("button",{name:"Schüler hinzufügen",exact:true});
      const importLink=page.getByRole("link",{name:"Familien importieren",exact:true});
      const guardian=page.getByRole("button",{name:"Person zur Familie hinzufügen",exact:true});
      await expect(add).toBeVisible({timeout:25_000});
      const options=page.getByRole("button",{name:"Optionen",exact:true});
      await expect(importLink).toHaveCount(0);await expect(guardian).toHaveCount(0);
      await expect(options).toHaveCount(0);
      await expect(page.getByRole("button",{name:"Familien",exact:true})).toBeVisible();
      await expect(add).toHaveAttribute("aria-expanded","false");
      await page.screenshot({path:info.outputPath("w18-direct-root.png"),animations:"disabled"});
      await add.click();
      const menu=page.getByRole("group",{name:"Schüler hinzufügen",exact:true});
      await expect(menu.getByRole("button")).toHaveCount(2);
      const existing=menu.getByRole("button",{name:"Schüler zu bestehender Familie hinzufügen",exact:true});
      const newFamily=menu.getByRole("button",{name:"Neue Familie hinzufügen",exact:true});
      await expect(existing).toBeVisible();await expect(newFamily).toBeVisible();
      await existing.focus();
      await page.keyboard.press("Escape");
      await expect(menu).toHaveCount(0);await expect(add).toBeFocused();
      await add.click();await existing.click();
      await expect(page).toHaveURL(url=>url.searchParams.get("familyAction")==="child");
      await expect(page.getByText("Wählen Sie zuerst die Familie aus.",{exact:true})).toBeVisible();
      const family=page.locator("#family-group-directory-"+familyId);
      await expect(family).toContainText(groupName,{timeout:25_000});
      await family.click();
      await expect(page).toHaveURL(url=>url.searchParams.get("family")===familyId&&url.searchParams.get("familyAction")==="child");
      await expect(page.locator(".family-group-profile").getByRole("heading",{name:groupName,exact:true})).toBeVisible();
      await expect(page.getByRole("heading",{name:"Kind zur Familie hinzufügen",exact:true})).toBeInViewport();
      await expect(page.getByRole("button",{name:"Vorhandenen Datensatz zuordnen",exact:true})).toHaveCount(0);
      await expect(page.getByRole("button",{name:"Neuen Datensatz anlegen",exact:true})).toHaveCount(0);
      await expect(page.getByRole("textbox",{name:"Name",exact:true})).toBeVisible();
      await page.screenshot({path:info.outputPath("w18-existing-family-action.png"),animations:"disabled"});
      await page.goto(root);
      await page.getByRole("button",{name:"Familien",exact:true}).click();
      await options.click();await expect(guardian).toBeVisible();
      await guardian.click();
      await expect(page).toHaveURL(url=>url.searchParams.get("familyAction")==="guardian");
      await expect(family).toBeVisible();await family.click();
      await expect(page.getByRole("heading",{name:"Sorgeberechtigten zur Familie hinzufügen",exact:true})).toBeInViewport();
      await expect(page.getByRole("textbox",{name:"Name",exact:true})).toBeVisible();
      await expect(page.getByRole("textbox",{name:"E-Mail-Adresse (optional)",exact:true})).toBeVisible();
      await page.goto(root);
      await expect(add).toBeVisible();await add.click();await newFamily.click();
      await expect(page).toHaveURL(url=>url.searchParams.get("add")==="family");
      await expect(page.getByRole("heading",{name:"Neue Familie hinzufügen",exact:true})).toBeVisible();
      await expect(page.getByRole("heading",{name:"Familie und Personen",exact:true})).toBeVisible();
      await expect(page.getByRole("textbox",{name:"Familienname",exact:true})).toBeVisible();
      await page.screenshot({path:info.outputPath("w18-new-family-action.png"),animations:"disabled"});
      await page.goto(root);
      await expect(importLink).toHaveCount(0);
      await page.goto(root+"/import");
      await expect(page).toHaveURL(root);
      await expect(page.locator(".family-import,input[type=file]")).toHaveCount(0);
      expect(mutations).toEqual([]);
      expect((await fixtureApi(school,"/school/families/"+familyId,auth)).payload.data).toEqual(before);
    }finally{await context.close();}
  }finally{await school.close();}
});

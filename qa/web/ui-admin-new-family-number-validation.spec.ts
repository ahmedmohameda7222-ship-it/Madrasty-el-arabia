import {expect,test} from "@playwright/test";
import {randomUUID} from "node:crypto";
import {schoolFixtures} from "../fixtures/school";
import {fixtureApi} from "../support/api";
import {setUpCalendar} from "../fixtures/calendar";
import {localOrigin,performanceProduction} from "../support/target";

test("Admin direct family and child admission reject occupied numbers without replacing existing identities",async({page,context})=>{
  test.setTimeout(120_000);
  const school=schoolFixtures();
  try{
    await school.seed();
    const token=await school.bearer("admin","admin"),auth={token,persona:"admin" as const};
    await setUpCalendar(school,token);
    const suffix=randomUUID(),occupied="NUMBER-"+suffix,unique="NEXT-"+suffix;
    const original=(await fixtureApi(school,"/school/families",{...auth,method:"POST",status:201,key:randomUUID(),
      body:{displayName:"QA Existing "+suffix,situation:"unknown",guardians:[{displayName:"QA Existing Guardian",contactEmail:null,contactPhone:null,correspondenceLocale:"de"}],
        children:[{displayName:"QA Existing Child",officialNumber:occupied,guardianLinks:[{guardianIndex:0,approved:true,relationship:"mother"}]}]}})).payload.data;
    const prefix=performanceProduction?"__Host-madrasty-":"madrasty-";
    await context.addCookies([{name:prefix+"session",value:token,url:localOrigin,httpOnly:true,secure:performanceProduction,sameSite:"Lax"},
      {name:prefix+"csrf",value:randomUUID().replaceAll("-","").repeat(2),url:localOrigin,secure:performanceProduction,sameSite:"Lax"}]);
    await page.setViewportSize({width:390,height:844});await page.goto("/de/school/students?add=family");
    const wizard=page.locator(".family-wizard");
    await expect(wizard.getByRole("button",{name:"Vorhandene Person wählen",exact:true})).toHaveCount(0);
    await wizard.getByRole("textbox",{name:"Familienname",exact:true}).fill("QA New "+suffix);
    await wizard.locator('input[name="guardian1Name"]').fill("QA New Guardian");
    await wizard.locator('input[name="child1Name"]').fill("QA New Child");
    await wizard.locator('input[name="nationality"]').fill("Egyptian");
    const number=wizard.locator('input[name="officialNumber"]');
    const next=wizard.getByRole("button",{name:"Weiter",exact:true});
    await number.fill(occupied);
    await expect(wizard.getByText("Diese Schülernummer ist bereits vergeben",{exact:true})).toBeVisible();
    await expect(next).toBeDisabled();
    await number.fill(unique);await expect(next).toBeEnabled();
    await next.click();await wizard.getByRole("combobox",{name:"Zugang zum Kind",exact:true}).selectOption("approved");
    await wizard.getByRole("combobox",{name:"Beziehung zum Kind",exact:true}).selectOption("mother");
    await wizard.getByRole("checkbox",{name:"Ich habe die Angaben und Berechtigungen geprüft.",exact:true}).check();
    await wizard.getByRole("button",{name:"Familie und Kinder speichern",exact:true}).click();
    const profile=page.locator(".family-group-profile");
    await expect(profile.locator("[data-family-created=true]")).toBeVisible();
    const id=new URL(page.url()).searchParams.get("family")!;
    expect(id).not.toBe(original.familyId);
    const family=(await fixtureApi(school,"/school/families/"+id,auth)).payload.data;
    expect(family.children).toHaveLength(1);expect(family.children[0].officialNumber).toBe(unique);
    expect(family.guardians[0].linkedAccount).toBe(false);expect(family.links).toHaveLength(1);
    expect(family.links[0].state).toBe("approved");
    await profile.getByRole("button",{name:"Kind hinzufügen",exact:true}).click();
    const child=profile.locator("section.auth-form form");
    await child.locator('input[name="name"]').fill("QA Sibling");
    await child.locator('input[name="nationality"]').fill("German");
    await child.locator('input[name="officialNumber"]').fill(unique);
    await expect(child.getByText("Diese Schülernummer ist bereits vergeben",{exact:true})).toBeVisible();
    await expect(child.locator('button[type="submit"]')).toBeDisabled();
    await child.locator('input[name="officialNumber"]').fill("");
    await child.locator(".family-link-options select").first().selectOption("approved");
    await child.locator(".family-link-options select").nth(1).selectOption("mother");
    await child.getByRole("button",{name:"Speichern",exact:true}).click();
    await expect(profile.locator(".family-member-list").first().locator("li")).toHaveCount(2);
    const siblingFamily=(await fixtureApi(school,"/school/families/"+id,auth)).payload.data;
    const sibling=siblingFamily.children.find((c:{displayName:string})=>c.displayName==="QA Sibling");
    expect(sibling.studentNumber).toMatch(/^MA-\d{6,}$/);expect(sibling.officialNumber??null).toBeNull();
    const retained=(await fixtureApi(school,"/school/families/"+original.familyId,auth)).payload.data;
    expect(retained.children).toHaveLength(1);expect(retained.children[0].id).toBe(original.children[0].id);
    expect(retained.children[0].officialNumber).toBe(occupied);
  }finally{await school.close();}
});

import {randomUUID} from "node:crypto";
import {mkdir} from "node:fs/promises";
import {expect,test,type Locator} from "@playwright/test";
import {schoolFixtures} from "../fixtures/school";
import {setUpCalendar} from "../fixtures/calendar";
import {browserOptionsFor} from "../support/editor-platform";
import {localOrigin,performanceProduction} from "../support/target";

const adapter=process.env.QA_V3_FAMILY_WIZARD_RESUME_ADAPTER??"android";
test.use({...browserOptionsFor(adapter),serviceWorkers:"block"});

test("UI-T06-06 actual Family wizard keeps an earlier edited pupil and resumes its existing review",async({page,context,browserName})=>{
  test.setTimeout(110_000);
  expect(browserName).toBe(adapter==="ios"?"webkit":"chromium");
  const school=schoolFixtures();
  try{
    await school.seed();
    const token=await school.bearer("admin","admin");
    const {year,apple}=await setUpCalendar(school,token);
    await context.addCookies([
      {name:performanceProduction?"__Host-madrasty-session":"madrasty-session",value:token,
        url:localOrigin,httpOnly:true,secure:performanceProduction,sameSite:"Lax"},
      {name:"madrasty-ui-locale",value:"de",url:localOrigin},
    ]);
    const writes:string[]=[];
    const requests=(r:{method:()=>string;url:()=>string})=>{
      const path=new URL(r.url()).pathname;
      if(/^\/api\/v1\/school\/(?:families|family-imports)(?:\/|$)/.test(path)&&!["GET","HEAD"].includes(r.method()))
        writes.push(r.method());
    };
    page.on("request",requests);
    await page.goto("/de/school/students?add=family");
    await expect(page.locator(".school-shell")).toHaveAttribute("data-platform",adapter);
    await expect(page.locator(".school-shell")).toHaveAttribute("data-persona","admin");
    const url=page.url();
    const wizard=page.locator(".family-wizard");
    const labels=["Familie","Sorgeberechtigte","Kinder","Zuordnung","Prüfen"];
    const step=async(index:number)=>{
      await expect(wizard.locator(".family-step-track li small")).toHaveText(labels);
      await expect(wizard.locator(".family-step-track li[aria-current=step]")).toHaveCount(1);
      await expect(wizard.locator(".family-step-track li[aria-current=step] small")).toHaveText(labels[index-1]!);
      await expect(wizard.locator(".family-step-track li[aria-current=step] span")).toHaveText(String(index));
      await expect(wizard.getByRole("status").filter({hasText:"Schritt"})).toHaveText(`Schritt ${index} / 5 · ${labels[index-1]}`);
      await expect(page).toHaveURL(url);
    };
    const activate=(locator:Locator)=>adapter==="web"?locator.click():locator.tap();
    const next=wizard.getByRole("button",{name:"Weiter",exact:true});
    const back=wizard.getByRole("button",{name:"Zurück",exact:true});
    const unique=randomUUID().slice(0,8);
    const family="QA Familie "+unique, guardian="QA Sorgeberechtigte "+unique;
    const original="QA Kind vorher "+unique,updated="QA Kind aktualisiert "+unique;
    await step(1);
    await wizard.getByRole("textbox",{name:"Familienname",exact:true}).fill(family);
    await activate(next);
    await step(2);
    await wizard.locator('input[name="guardian1Name"]').fill(guardian);
    await activate(next);
    await step(3);
    const pupil=wizard.getByRole("textbox",{name:"Name",exact:true});
    await pupil.fill(original);
    const yearChoice=wizard.getByRole("combobox",{name:/^Schuljahr/});
    const classChoice=wizard.getByRole("combobox",{name:/^Klasse/});
    await yearChoice.selectOption(year.id);
    await classChoice.selectOption(apple.id);
    await activate(next);
    await step(4);
    const access=wizard.getByRole("combobox",{name:"Zugang zum Kind",exact:true});
    const relation=wizard.getByRole("combobox",{name:"Beziehung zum Kind",exact:true});
    await access.selectOption("approved");
    await relation.selectOption("mother");
    await activate(next);
    await step(5);
    const review=wizard.locator(".family-review-card");
    await expect(review.getByText(original,{exact:true})).toBeVisible();

    // Exercise the previously missing actual Back→edit→resume path; only
    // this existing draft is staged. No final confirmation or provider write.
    await activate(back);
    await step(4);
    await expect(access).toHaveValue("approved");
    await expect(relation).toHaveValue("mother");
    await activate(back);
    await step(3);
    await expect(pupil).toHaveValue(original);
    await expect(yearChoice).toHaveValue(year.id);
    await expect(classChoice).toHaveValue(apple.id);
    await pupil.fill(updated);
    await activate(next);
    await step(4);
    await expect(wizard.getByRole("group",{name:updated,exact:true})).toBeVisible();
    await expect(access).toHaveValue("approved");
    await expect(relation).toHaveValue("mother");
    await activate(next);
    await step(5);
    await expect(wizard.getByRole("heading",{name:family,exact:true})).toBeVisible();
    await expect(review.getByText(updated,{exact:true})).toBeVisible();
    await expect(review.getByText(original,{exact:true})).toHaveCount(0);
    await expect(review.getByText(guardian,{exact:true})).toBeVisible();
    await expect(review).toContainText(apple.nameDe);
    await expect(review).toContainText("Mutter · Bestätigter Zugang");
    await expect(wizard.locator(".family-wizard-actions button[type=submit]")).toBeDisabled();
    expect(writes).toEqual([]);
    await mkdir("qa-artifacts/ui-after",{recursive:true});
    await wizard.screenshot({
      path:`qa-artifacts/ui-after/family-wizard-back-resume-${adapter}.png`,animations:"disabled",timeout:8000,
    });
    page.off("request",requests);
  }finally{await school.close();}
});

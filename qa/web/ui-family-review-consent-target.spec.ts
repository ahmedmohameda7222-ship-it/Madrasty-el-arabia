import {createHash,randomUUID} from "node:crypto";
import {mkdir,writeFile} from "node:fs/promises";
import {expect,test,type Locator} from "@playwright/test";
import {schoolFixtures} from "../fixtures/school";
import {setUpCalendar} from "../fixtures/calendar";
import {fixtureApi} from "../support/api";
import {browserOptionsFor} from "../support/editor-platform";
import {localOrigin,performanceProduction} from "../support/target";

const adapter=process.env.QA_V3_FAMILY_REVIEW_CHOICE_ADAPTER??"android";
const labels={
 de:{family:"Familienname",name:"Name",next:"Weiter",access:"Zugang zum Kind",relation:"Beziehung zum Kind",consent:"Ich habe die Angaben und Berechtigungen geprüft."},
 ar:{family:"اسم الأسرة",name:"الاسم",next:"التالي",access:"الوصول إلى بيانات الطفل",relation:"العلاقة بالطفل",consent:"راجعت البيانات والصلاحيات."},
} as const;

test("UI-T02-05 signed Family review authorization choice toggles once from its label and once from its glyph",async({browser,browserName})=>{
 test.setTimeout(120_000);
 expect(browserName).toBe(adapter==="ios"?"webkit":"chromium");
 const school=schoolFixtures();
 try{
  await school.seed();
  const token=await school.bearer("admin","admin"),auth={token,persona:"admin" as const};
  const {year,apple}=await setUpCalendar(school,token);
  const familyAuthority=async(name:string)=>(await fixtureApi(school,"/school/families?query="+encodeURIComponent(name),auth)).payload.data;
  const evidence=[];
  await mkdir("qa-artifacts/ui-after",{recursive:true});
  await mkdir("qa-artifacts/ui-manifests",{recursive:true});
  for(const locale of ["de","ar"] as const){
   const t=labels[locale],suffix=randomUUID().slice(0,8);
   const familyName="QA Family Consent "+suffix;
   const before=await familyAuthority(familyName);
   expect(before).toEqual([]);
   const context=await browser.newContext({...browserOptionsFor(adapter),baseURL:localOrigin,viewport:{width:320,height:844},serviceWorkers:"block"});
   let writes=0;
   try{
    await context.addCookies([
     {name:performanceProduction?"__Host-madrasty-session":"madrasty-session",value:token,url:localOrigin,httpOnly:true,secure:performanceProduction,sameSite:"Lax"},
     {name:"madrasty-ui-locale",value:locale,url:localOrigin},
    ]);
    await context.route(url=>url.origin===localOrigin&&/^\/api\/v1\/school\/(?:families|family-imports)(?:\/|$)/.test(url.pathname),async route=>{
     if(["GET","HEAD","OPTIONS"].includes(route.request().method()))return route.continue();
     writes++;await route.abort("failed");
    });
    const page=await context.newPage();
    const activate=(l:Locator)=>adapter==="web"?l.click():l.tap();
    await page.goto("/"+locale+"/school/students?add=family");
    const shell=page.locator(".school-shell"),wizard=page.locator(".family-wizard");
    await expect(shell).toHaveAttribute("data-platform",adapter);
    await expect(shell).toHaveAttribute("data-persona","admin");
    await expect(page.locator("html")).toHaveAttribute("dir",locale==="ar"?"rtl":"ltr");
    const verifyStep=async(step:number)=>await expect(wizard.locator("li[aria-current=step] span")).toHaveText(String(step));
    const next=wizard.getByRole("button",{name:t.next,exact:true});
    await verifyStep(1);await wizard.getByRole("textbox",{name:t.family,exact:true}).fill(familyName);
    await activate(next);await verifyStep(2);
    await wizard.locator('input[name="guardian1Name"]').fill("QA Adult Consent "+suffix);
    await activate(next);await verifyStep(3);
    await wizard.getByRole("textbox",{name:t.name,exact:true}).fill("QA Child Consent "+suffix);
    await wizard.locator("select").filter({has:page.locator("option[value="+JSON.stringify(year.id)+"]")}).selectOption(year.id);
    await wizard.locator("select").filter({has:page.locator("option[value="+JSON.stringify(apple.id)+"]")}).selectOption(apple.id);
    await activate(next);await verifyStep(4);
    await wizard.getByRole("combobox",{name:t.access,exact:true}).selectOption("approved");
    await wizard.getByRole("combobox",{name:t.relation,exact:true}).selectOption("mother");
    await activate(next);await verifyStep(5);
    const checkbox=wizard.getByRole("checkbox",{name:t.consent,exact:true});
    const row=wizard.locator("label.native-choice-row").filter({has:page.getByRole("checkbox",{name:t.consent,exact:true})});
    const submit=wizard.locator(".family-wizard-actions button[type=submit]");
    await expect(row).toHaveCount(1);await expect(checkbox).not.toBeChecked();await expect(submit).toBeDisabled();
    await row.scrollIntoViewIfNeeded();
    const geom=await row.evaluate(el=>{
     const checkbox=el.querySelector("input[type=checkbox]"),text=el.querySelector("span");
     if(!checkbox||!text)throw Error("Expected actual one-input label with visible text");
     const range=document.createRange();range.selectNodeContents(text);
     const line=[...range.getClientRects()].filter(r=>r.width>8).at(-1);
     if(!line)throw Error("Expected visible consent text");
     const rect=checkbox.getBoundingClientRect(),label=el.getBoundingClientRect();
     const textPoint=[line.left+line.width/2,line.top+line.height/2],glyphPoint=[rect.left+rect.width/2,rect.top+rect.height/2];
     const hit=([x,y]:number[])=>document.elementFromPoint(x,y);
     return {height:label.height,contained:el.contains(hit(textPoint))&&hit(textPoint)!==checkbox&&hit(glyphPoint)===checkbox,textPoint,glyphPoint};
    });
    expect(geom.height).toBeGreaterThanOrEqual(48);expect(geom.contained).toBe(true);
    await checkbox.evaluate(el=>{
     Reflect.set(el,"__qaFamilyChanges",0);
     el.addEventListener("change",e=>{if(e.isTrusted)Reflect.set(el,"__qaFamilyChanges",Number(Reflect.get(el,"__qaFamilyChanges"))+1);});
    });
    const tap=([x,y]:number[])=>adapter==="web"?page.mouse.click(x,y):page.touchscreen.tap(x,y);
    const screenshots=[];
    for(const [stage,point,checked,changes] of [["label-checked",geom.textPoint,true,1],["glyph-unchecked",geom.glyphPoint,false,2]] as const){
     await tap(point);
     if(checked){await expect(checkbox).toBeChecked();await expect(submit).toBeEnabled();}
     else{await expect(checkbox).not.toBeChecked();await expect(submit).toBeDisabled();}
     expect(await checkbox.evaluate(el=>Reflect.get(el,"__qaFamilyChanges"))).toBe(changes);
     const path=`qa-artifacts/ui-after/family-review-choice-${adapter}-${locale}-${stage}.png`;
     const bytes=await row.screenshot({path,animations:"disabled"});
     screenshots.push({path,sha256:createHash("sha256").update(bytes).digest("hex")});
    }
    await verifyStep(5);expect(writes).toBe(0);
    expect(await familyAuthority(familyName)).toEqual(before);
    evidence.push({locale,height:geom.height,oneTrustedChangePerHit:true,writes,screenshots});
   }finally{await context.close();}
  }
  await writeFile("qa-artifacts/ui-manifests/family-review-choice-"+adapter+".json",JSON.stringify({
   candidate:process.env.GITHUB_SHA,fixture:school.run,caseId:"UI-T02-05",owner:"existing-authorized-family-review",adapter,evidence,
  }));
 }finally{await school.close();}
});

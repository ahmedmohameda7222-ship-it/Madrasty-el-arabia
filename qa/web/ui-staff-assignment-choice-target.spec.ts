import {createHash} from "node:crypto";
import {mkdir,writeFile} from "node:fs/promises";
import {expect,test} from "@playwright/test";
import {assignmentActions,assignmentWithSubstitutesSchema,staffSchema} from "../../packages/contracts/src/school/assignments";
import {setUpCalendar} from "../fixtures/calendar";
import {schoolClock} from "../fixtures/clock";
import {schoolFixtures} from "../fixtures/school";
import {fixtureApi} from "../support/api";
import {browserOptionsFor} from "../support/editor-platform";
import {localOrigin,performanceProduction} from "../support/target";

const adapter=process.env.QA_V3_STAFF_ASSIGNMENT_CHOICE_ADAPTER??"android";
const profiles=browserOptionsFor(adapter);
test.use({...profiles,viewport:adapter==="web"?profiles.viewport:{width:320,height:844},serviceWorkers:"block"});
const copy={
  de:{title:"Lehrkräfte und Verwaltung",assignment:"Klasseneinsätze",year:"Schuljahr",classroom:"Klasse",staffRole:"Lehrkraft",
    substitute:"Vertretung beauftragen",staff:"Beauftragte Person",from:"Gültig ab",until:"Gültig bis (ausschließlich)",
    permissions:"Berechtigungen",choice:"Anwesenheit ansehen",close:"Schließen"},
  ar:{title:"المعلمون والإدارة",assignment:"تكليفات الفصول",year:"السنة الدراسية",classroom:"الفصل",staffRole:"مدرس",
    substitute:"تكليف بديل",staff:"الموظف المكلّف",from:"بداية السريان",until:"تاريخ الانتهاء (غير مشمول)",
    permissions:"صلاحيات التكليف",choice:"عرض الحضور",close:"إغلاق"},
} as const;

test("UI-T02-05 signed Staff Assignment capability toggles once from label and once from glyph without an assignment write",async({page,context,browserName})=>{
  test.setTimeout(120_000);
  expect(["ios","android","web"]).toContain(adapter);
  expect(browserName).toBe(adapter==="ios"?"webkit":"chromium");
  const school=schoolFixtures();
  try{
    await school.seed();
    const admin={token:await school.bearer("admin","admin"),persona:"admin"} as const;
    const {apple,primary,substitute,year}=await setUpCalendar(school,admin.token);
    const assignmentPath="/school/classes/"+apple.id+"/assignments";
    const read=async()=>assignmentWithSubstitutesSchema.array().parse((await fixtureApi(school,assignmentPath,admin)).payload.data);
    const original=await read();
    const caller=original.find(row=>row.id===primary.id);
    expect(caller).toBeTruthy();
    expect(caller).toMatchObject({kind:"primary",revoked:false,substitutes:[]});
    const permitted=[...caller!.capabilities].sort();
    // The existing server canonicalizes every primary assignment to the
    // published action contract, even when the fixture requests a subset.
    // Match that independent contract before comparing the actual UI rows.
    expect(permitted).toEqual([...assignmentActions].sort());
    const eligible=staffSchema.array().parse((await fixtureApi(school,"/school/staff?limit=100",admin)).payload.data)
      .find(row=>row.id===substitute.id);
    expect(eligible).toMatchObject({role:"teacher",disabled:false,accountId:expect.any(String)});
    expect(eligible!.id).not.toBe(caller!.staffId);
    // Independently verify the ordinary Guardian has no permission to see the
    // Admin assignment projection. The browser never attempts a role change.
    await fixtureApi(school,assignmentPath,{token:await school.bearer("guardian-ar","guardian"),persona:"guardian",status:403});

    const prefix=performanceProduction?"__Host-":"";
    await context.addCookies([{name:prefix+"madrasty-session",value:admin.token,url:localOrigin,httpOnly:true,
      sameSite:"Lax",secure:performanceProduction}]);
    let writes=0;
    await context.route(url=>url.origin===localOrigin&&url.pathname.startsWith("/api/v1/"),async route=>{
      if(!["GET","HEAD","OPTIONS"].includes(route.request().method())){
        writes++;await route.abort("failed");return;
      }
      await route.continue();
    });
    const witness=[],png="qa-artifacts/ui-after",manifests="qa-artifacts/ui-manifests";
    await mkdir(png,{recursive:true});
    await mkdir(manifests,{recursive:true});
    for(const locale of ["de","ar"] as const){
      const label=copy[locale];
      await context.addCookies([{name:"madrasty-ui-locale",value:locale,url:localOrigin,secure:performanceProduction,sameSite:"Lax"}]);
      const load=page.waitForResponse(response=>{
        const url=new URL(response.url());return url.origin===localOrigin&&url.pathname==="/api/v1"+assignmentPath&&response.request().method()==="GET";
      });
      const response=await page.goto("/"+locale+"/school/more/assignments?advanced=1&year="+year.id+"&class="+apple.id);
      expect(response?.status()).toBe(200);
      const scopedResponse=await load;
      expect(scopedResponse.status()).toBe(200);
      expect(assignmentWithSubstitutesSchema.array().parse((await scopedResponse.json()).data)).toEqual(original);
      await expect(page.locator("html")).toHaveAttribute("dir",locale==="de"?"ltr":"rtl");
      const shell=page.locator(".school-shell");
      await expect(shell).toHaveAttribute("data-platform",adapter);
      await expect(shell).toHaveAttribute("data-persona","admin");
      await expect(page.getByRole("heading",{name:label.title,level:1,exact:true})).toBeVisible();
      await expect(page.getByRole("heading",{name:label.assignment,level:2,exact:true})).toBeVisible();
      const yearField=page.getByRole("combobox",{name:label.year,exact:true}),classField=page.getByRole("combobox",{name:label.classroom,exact:true});
      await expect(yearField).toHaveValue(year.id);
      await expect(classField).toHaveValue(apple.id);
      const assignment=page.getByRole("region",{name:caller!.staffName+" · "+label.staffRole,exact:true});
      await expect(assignment).toHaveCount(1);
      const opener=assignment.getByRole("button",{name:label.substitute,exact:true});
      const activate=(control:typeof opener)=>adapter==="web"?control.click():control.tap();
      await activate(opener);
      const panel=assignment.locator("form").filter({has:page.getByRole("heading",{name:label.substitute,level:4,exact:true})});
      await expect(panel).toBeVisible();
      const staff=panel.getByRole("combobox",{name:label.staff,exact:true});
      await expect(staff).toHaveValue("");
      const option=staff.locator("option[value="+JSON.stringify(eligible!.id)+"]");
      // Native HTML option lists are closed; verify actual offered text and
      // select through the existing control, not a synthetic application role.
      await expect(option).toHaveText(eligible!.displayName);
      await expect(staff.locator("option[value="+JSON.stringify(caller!.staffId)+"]")).toHaveCount(0);
      await staff.selectOption(eligible!.id);
      await expect(staff).toHaveValue(eligible!.id);
      expect(schoolClock.day<caller!.untilExclusive).toBe(true);
      await panel.getByLabel(label.from,{exact:true}).fill(schoolClock.day);
      await expect(panel.getByLabel(label.until,{exact:true})).toHaveValue(caller!.untilExclusive);
      const permissions=panel.getByRole("group",{name:label.permissions,exact:true});
      const choices=permissions.getByRole("checkbox");
      await expect(choices).toHaveCount(permitted.length);
      expect((await choices.evaluateAll(els=>els.map(el=>(el as HTMLInputElement).value))).sort()).toEqual(permitted);
      const checkbox=permissions.getByRole("checkbox",{name:label.choice,exact:true}),row=checkbox.locator("..");
      await expect(checkbox).toBeEnabled();await expect(checkbox).not.toBeChecked();
      await expect(checkbox).toHaveAttribute("value","attendance.read");
      const readDraft=()=>panel.evaluate(el=>new FormData(el as HTMLFormElement).getAll("capability"));
      expect(await readDraft()).toEqual([]);
      await checkbox.evaluate(el=>{
        const counts={changes:0,trustedChanges:0};
        el.addEventListener("change",event=>{counts.changes++;if(event.isTrusted)counts.trustedChanges++;});
        Reflect.set(el,"__qaStaffChoice",counts);
      });
      const readCounts=()=>checkbox.evaluate(el=>Reflect.get(el,"__qaStaffChoice"));
      async function point(part:"label"|"glyph"){
        await row.scrollIntoViewIfNeeded();
        return await checkbox.evaluate((el,part)=>{
          if(!(el instanceof HTMLInputElement))throw Error("Expected actual staff-role checkbox");
          const owner=el.labels?.[0],text=owner?.querySelector("span");
          if(!owner||!text)throw Error("No visible label in real Staff Assignment row");
          const range=document.createRange();range.selectNodeContents(text);
          const glyph=el.getBoundingClientRect(),ink=range.getBoundingClientRect();
          const rect=part==="glyph"?glyph:ink;
          const x=rect.left+rect.width/2,y=rect.top+rect.height/2,hit=document.elementFromPoint(x,y);
          const outsideGlyph=x<glyph.left||x>glyph.right||y<glyph.top||y>glyph.bottom;
          return {x,y,height:owner.getBoundingClientRect().height,hit:part==="glyph"?hit===el:
            !!hit&&text.contains(hit)&&outsideGlyph};
        },part);
      }
      const physical=async(p:{x:number;y:number})=>adapter==="web"?await page.mouse.click(p.x,p.y):await page.touchscreen.tap(p.x,p.y);
      const captures=[];
      for(const [part,checked] of [["label",true],["glyph",false]] as const){
        const hit=await point(part);
        expect(hit.height).toBeGreaterThanOrEqual(48);
        expect(hit.hit).toBe(true);
        await physical(hit);
        if(checked)await expect(checkbox).toBeChecked();else await expect(checkbox).not.toBeChecked();
        expect(await readCounts()).toEqual({changes:checked?1:2,trustedChanges:checked?1:2});
        expect(await readDraft()).toEqual(checked?["attendance.read"]:[]);
        const path=png+"/staff-assignment-choice-"+adapter+"-"+locale+"-"+(checked?"label-checked":"glyph-unchecked")+".png";
        const image=await row.screenshot({path,animations:"disabled"});
        captures.push({path,sha256:createHash("sha256").update(image).digest("hex"),height:hit.height});
      }
      expect(captures[0].sha256).not.toBe(captures[1].sha256);
      const close=panel.getByRole("button",{name:label.close,exact:true});
      const leave=page.getByRole("dialog",{name:locale==="ar"?"تجاهل التعديلات غير المحفوظة؟":"Nicht gespeicherte Änderungen verwerfen?",exact:true});
      const keep=leave.getByRole("button",{name:locale==="ar"?"إلغاء":"Abbrechen",exact:true});
      await activate(close);
      await expect(keep).toBeFocused();
      await activate(keep);
      await expect(close).toBeFocused();
      await expect(staff).toHaveValue(eligible!.id);
      await expect(panel.getByLabel(label.from,{exact:true})).toHaveValue(schoolClock.day);
      expect(await readDraft()).toEqual([]);
      await activate(close);
      await activate(leave.getByRole("button",{name:locale==="ar"?"تجاهل التعديلات":"Änderungen verwerfen",exact:true}));
      await expect(panel).toHaveCount(0);
      await expect(opener).toBeFocused();
      await expect(opener).toBeVisible();
      await expect(classField).toHaveValue(apple.id);
      expect(writes).toBe(0);
      expect(await read()).toEqual(original);
      witness.push({locale,owner:"existing-primary-assignment-substitute",visibleCapabilityCount:permitted.length,
        exactScopedChoices:true,labelAndGlyphEachToggledOnce:true,unchangedSignedAssignment:true,writes,captures});
    }
    await writeFile(manifests+"/staff-assignment-choice-"+adapter+".json",JSON.stringify({
      candidate:process.env.GITHUB_SHA,fixture:school.run,caseId:"UI-T02-05",owner:"WF-074",adapter,witness,
    }));
  }finally{await school.close();}
});

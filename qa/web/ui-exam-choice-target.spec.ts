import {createHash,randomUUID} from "node:crypto";
import {mkdir,writeFile} from "node:fs/promises";
import {expect,test} from "@playwright/test";
import {examEntry,examRosterRow} from "../../packages/contracts/src/academics/exams";
import {lessonReceipt} from "../../packages/contracts/src/academics/curriculum";
import {setUpCalendar} from "../fixtures/calendar";
import {schoolClock} from "../fixtures/clock";
import {schoolFixtures} from "../fixtures/school";
import {fixtureApi} from "../support/api";
import {browserOptionsFor} from "../support/editor-platform";
import {localOrigin,performanceProduction} from "../support/target";

const adapter=process.env.QA_V3_EXAM_CHOICE_ADAPTER??"android";
const labels={
  de:{marks:"Prüfungspunkte",checkbox:"Für Veröffentlichung auswählen",review:"Ausgewählte Ergebnisse prüfen"},
  ar:{marks:"درجات الطلاب",checkbox:"اختيار للنشر",review:"مراجعة النتائج المختارة"},
} as const;

test("UI-T02-05 signed ExamMarks selection toggles once from the label and once from its glyph",async({browser,browserName})=>{
  test.setTimeout(120_000);
  expect(["ios","android","web"]).toContain(adapter);
  expect(browserName).toBe(adapter==="ios"?"webkit":"chromium");
  const school=schoolFixtures();
  try{
    await school.seed();
    const {offering,ids}=await setUpCalendar(school,await school.bearer("admin","admin"));
    const teacher={token:await school.bearer("teacher","teacher"),persona:"teacher"} as const;
    const guardian={token:await school.bearer("guardian-ar","guardian"),persona:"guardian"} as const;
    const title="QA synthetische Auswahlprüfung";
    const seed=lessonReceipt.parse((await fixtureApi(school,"/academics/exams",{...teacher,method:"POST",key:randomUUID(),
      status:201,body:{offeringId:offering.offeringId,date:schoolClock.day,time:"11:00",kind:"oral",title,maxScore:25}})).payload.data);
    const route="/academics/exams/"+seed.id;
    await fixtureApi(school,route+"/announce",{...teacher,method:"POST",key:randomUUID(),
      body:{revision:seed.revision,date:schoolClock.day,time:"11:00"}});
    const marks=async()=>examRosterRow.array().parse((await fixtureApi(school,route+"/marks",teacher)).payload.data);
    const before=(await marks()).find(row=>row.studentId===ids.ahmed)!;
    expect(before).toBeTruthy();
    await fixtureApi(school,route+"/marks/"+ids.ahmed,{...teacher,method:"PUT",key:randomUUID(),
      body:{revision:before.revision,score:0,feedback:"QA retained unpublished score"}});
    const rows=await marks();
    expect(rows.find(row=>row.studentId===ids.ahmed)).toMatchObject({score:0,readyToPublish:true});
    const parent=async()=>examEntry.parse((await fixtureApi(school,route+"?childId="+ids.ahmed,guardian)).payload.data);
    const unpublished=await parent();
    expect(unpublished.resultScore).toBeNull();
    const witness=[];
    for(const locale of ["de","ar"] as const){
      const ctx=await browser.newContext({...browserOptionsFor(adapter),baseURL:localOrigin,serviceWorkers:"block"});
      let writes=0;
      try{
        await ctx.addCookies([{name:performanceProduction?"__Host-madrasty-session":"madrasty-session",value:teacher.token,
          url:localOrigin,httpOnly:true,secure:performanceProduction,sameSite:"Lax"},
          {name:"madrasty-ui-locale",value:locale,url:localOrigin}]);
        await ctx.route("**/api/v1/**",async interception=>{
          if(!["GET","HEAD","OPTIONS"].includes(interception.request().method())){
            writes++;await interception.abort("failed");return;
          }
          await interception.continue();
        });
        const page=await ctx.newPage();
        await page.goto("/"+locale+"/school/more/exams?exam="+seed.id);
        const shell=page.locator(".school-shell");
        await expect(shell).toHaveAttribute("data-platform",adapter);
        await expect(shell).toHaveAttribute("data-persona","teacher");
        await expect(page.getByRole("heading",{name:title,exact:true})).toBeVisible({timeout:25_000});
        const words=labels[locale],marksButton=page.getByRole("button",{name:words.marks,exact:true});
        const activate=async(button:typeof marksButton)=>adapter==="web"?await button.click():await button.tap();
        await activate(marksButton);
        const pupil=rows.find(row=>row.studentId===ids.ahmed)!;
        const roster=page.locator(".teacher-academic-work .group-list > li").filter({hasText:pupil.studentNumber});
        await expect(roster).toHaveCount(1);
        const checkbox=roster.getByRole("checkbox",{name:`${words.checkbox} · ${pupil.studentName}`,exact:true});
        const label=checkbox.locator("..");
        const review=page.getByRole("button",{name:new RegExp("^"+words.review)});
        await expect(checkbox).toBeVisible();await expect(checkbox).toBeEnabled();await expect(checkbox).not.toBeChecked();
        await expect(review).toHaveCount(0);
        await label.scrollIntoViewIfNeeded();
        await checkbox.evaluate(node=>{
          const counts={changes:0,trustedChanges:0};
          node.addEventListener("change",event=>{counts.changes++;if(event.isTrusted)counts.trustedChanges++;});
          Reflect.set(node,"__qaExamChoice",counts);
        });
        const counts=()=>checkbox.evaluate(node=>Reflect.get(node,"__qaExamChoice"));
        const points=()=>checkbox.evaluate(el=>{
          if(!(el instanceof HTMLInputElement)||!el.labels?.length)throw Error("Missing wrapping exam mark checkbox label");
          const owner=el.labels[0],bound=owner.getBoundingClientRect(),glyph=el.getBoundingClientRect();
          const contents=owner.querySelector("span")??[...owner.childNodes].find(n=>n.nodeType===Node.TEXT_NODE&&n.textContent?.trim());
          if(!contents)throw Error("Missing painted review copy in actual owner");
          const range=document.createRange();range.selectNodeContents(contents);
          const text=range.getBoundingClientRect();
          const textPoint={x:text.left+text.width/2,y:text.top+text.height/2};
          const glyphPoint={x:glyph.left+glyph.width/2,y:glyph.top+glyph.height/2};
          const textHit=document.elementFromPoint(textPoint.x,textPoint.y),glyphHit=document.elementFromPoint(glyphPoint.x,glyphPoint.y);
          return {height:bound.height,textPoint,glyphPoint,
            textHit:!!textHit&&textHit!==el&&owner.contains(textHit)&&!(textPoint.x>=glyph.left&&textPoint.x<=glyph.right),
            glyphHit:glyphHit===el};
        });
        const first=await points();
        expect(first.height).toBeGreaterThanOrEqual(48);
        expect(first.textHit).toBe(true);
        const physical=async(p:{x:number;y:number})=>adapter==="web"?await page.mouse.click(p.x,p.y):await page.touchscreen.tap(p.x,p.y);
        await physical(first.textPoint);
        await expect(checkbox).toBeChecked();
        await expect(review).toBeEnabled();
        expect(await counts()).toEqual({changes:1,trustedChanges:1});
        const captures=[];
        for(const [stage,start] of [["label-checked",true],["glyph-unchecked",false]] as const){
          if(!start){
            await label.scrollIntoViewIfNeeded();
            const hits=await points();
            expect(hits.glyphHit).toBe(true);
            await physical(hits.glyphPoint);
            await expect(checkbox).not.toBeChecked();
            await expect(review).toHaveCount(0);
            expect(await counts()).toEqual({changes:2,trustedChanges:2});
          }
          const path=`qa-artifacts/ui-after/exam-choice-${adapter}-${locale}-${stage}.png`;
          await mkdir("qa-artifacts/ui-after",{recursive:true});
          const png=await label.screenshot({path,animations:"disabled"});
          captures.push({stage,path,sha256:createHash("sha256").update(png).digest("hex")});
        }
        expect(captures[0].sha256).not.toBe(captures[1].sha256);
        expect(writes).toBe(0);
        expect(await marks()).toEqual(rows);
        expect(await parent()).toEqual(unpublished);
        witness.push({locale,height:first.height,labelAndGlyphEachToggledOnce:true,approvedParentReadUnchanged:true,writes,captures});
      }finally{await ctx.close();}
    }
    await mkdir("qa-artifacts/ui-manifests",{recursive:true});
    await writeFile("qa-artifacts/ui-manifests/exam-choice-"+adapter+".json",JSON.stringify({candidate:process.env.GITHUB_SHA,fixture:school.run,caseId:"UI-T02-05",owner:"WF-005",adapter,witness}));
  }finally{await school.close();}
});

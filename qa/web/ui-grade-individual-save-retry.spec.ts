import {createHash,randomUUID} from "node:crypto";
import {mkdir,writeFile} from "node:fs/promises";
import {expect,test,type Locator} from "@playwright/test";
import {homeworkGradeReceipt,homeworkGradeRow} from "../../packages/contracts/src/academics/gradebook";
import {setUpCalendar} from "../fixtures/calendar";
import {schoolClock as clock} from "../fixtures/clock";
import {schoolFixtures} from "../fixtures/school";
import {fixtureApi} from "../support/api";
import {browserOptionsFor} from "../support/editor-platform";
import {localOrigin,performanceProduction} from "../support/target";

const adapter=process.env.QA_V3_GRADE_INDIVIDUAL_RETRY_ADAPTER??"android";
test.use({...browserOptionsFor(adapter),serviceWorkers:"block"});
const digest=(bytes:string|Buffer)=>createHash("sha256").update(bytes).digest("hex");
function latch(){
  let release!:()=>void;
  return {held:new Promise<void>(resolve=>{release=resolve;}),release};
}

test("UI-T05-03 signed individual Gradebook Save recovers the same draft and confirms one authoritative retry",async({page,context,browserName})=>{
  test.setTimeout(110_000);
  expect(["ios","android","web"]).toContain(adapter);
  expect(browserName).toBe(adapter==="ios"?"webkit":"chromium");
  const school=schoolFixtures(), rejectFirst=latch(), deliverRetry=latch();
  try{
    await school.seed();
    const admin=await school.bearer("admin","admin"),token=await school.bearer("teacher","teacher");
    const {offering,ids}=await setUpCalendar(school,admin);
    const auth={token,persona:"teacher" as const};
    const title="QA signed grade "+randomUUID().slice(0,8),feedback="Synthetische Rückmeldung für den wiederholten Speichervorgang.";
    const item=(await fixtureApi(school,"/academics/homework",{...auth,method:"POST",key:randomUUID(),
      status:201,body:{offeringId:offering.offeringId,title,instructions:"Synthetic grade workflow evidence",
        lessonId:null,issuedOn:clock.day,dueOn:clock.homeworkDue}})).payload.data;
    const grades="/academics/homework/"+item.id+"/grades";
    const endpoint="/api/v1"+grades+"/"+ids.ahmed;
    const read=async()=>homeworkGradeRow.array().parse((await fixtureApi(school,grades+"?limit=35",auth)).payload.data);
    const baseline=await read();
    expect(baseline.map(r=>r.studentId).sort()).toEqual([ids.ahmed,ids.omar].sort());
    const pupil=baseline.find(r=>r.studentId===ids.ahmed)!;
    const sibling=baseline.find(r=>r.studentId===ids.omar)!;
    expect(pupil).toMatchObject({score:null,feedback:null,canEdit:true,visible:false});
    expect(sibling).toMatchObject({score:null,feedback:null});
    const family={token:await school.bearer("guardian-ar","guardian"),persona:"guardian" as const};
    const familyRead=async(child:string)=>(await fixtureApi(school,`/academics/homework/${item.id}?childId=${child}`,family)).payload.data;
    await fixtureApi(school,`/academics/homework/${item.id}?childId=${ids.ahmed}`,{token:await school.bearer("guardian-other","guardian"),persona:"guardian",status:404});
    const familyBaseline=await Promise.all([familyRead(ids.ahmed),familyRead(ids.omar)]);
    expect(familyBaseline.map(row=>row.score)).toEqual([null,null]);
    const unchanged=async()=>{expect(await read()).toEqual(baseline);expect(await Promise.all([familyRead(ids.ahmed),familyRead(ids.omar)])).toEqual(familyBaseline);};
    const oneAccepted=async()=>{
      const rows=await read();
      expect(rows.find(r=>r.studentId===pupil.studentId)).toEqual({...pupil,score:7,feedback,visible:true,revision:pupil.revision+1});
      expect(rows.find(r=>r.studentId===sibling.studentId)).toEqual(sibling);
      expect(await familyRead(ids.ahmed)).toMatchObject({score:7,feedback});
      expect(await familyRead(ids.omar)).toEqual(familyBaseline[1]);
    };
    const prefix=performanceProduction?"__Host-madrasty-":"madrasty-";
    const cookie={url:localOrigin,secure:performanceProduction,sameSite:"Lax" as const};
    await context.addCookies([
      {...cookie,name:prefix+"session",value:token,httpOnly:true},
      {...cookie,name:prefix+"csrf",value:randomUUID().replaceAll("-","").repeat(2)},
      {...cookie,name:"madrasty-ui-locale",value:"de"},
    ]);
    const identities:{key:string;body:string}[]=[];
    const provider:number[]=[];
    let extra=0,delivered=0,rejected=0;
    await context.route(url=>url.origin===localOrigin&&url.pathname.startsWith("/api/v1/academics/"),async route=>{
      const req=route.request(),method=req.method();
      if(["GET","HEAD","OPTIONS"].includes(method))return route.continue();
      if(new URL(req.url()).pathname!==endpoint||method!=="PATCH"||identities.length>=2){extra++;return route.abort("failed");}
      const key=req.headers()["idempotency-key"],bytes=req.postData();
      expect(key).toMatch(/^[a-f0-9-]{36}$/);
      expect(req.headers()["x-school-persona"]).toBe("teacher");
      expect(bytes).toBeTruthy();
      expect(JSON.parse(bytes!)).toEqual({revision:pupil.revision,score:7,feedback});
      identities.push({key:digest(key),body:digest(bytes!)});
      if(identities.length===1){
        await rejectFirst.held;
        rejected++;
        return route.abort("failed");
      }
      expect(identities[1]).toEqual(identities[0]);
      const response=await route.fetch({maxRedirects:0});
      provider.push(response.status());
      expect(response.status()).toBe(200);
      expect(homeworkGradeReceipt.parse((await response.json()).data)).toMatchObject({
        studentId:pupil.studentId,rosterId:pupil.rosterId,revision:pupil.revision+1,changed:true,
      });
      // Keep genuine authority and UI delivery independent, and do not resolve
      // the intercepted response before the exact pending state was observed.
      await deliverRetry.held;
      await route.fulfill({response});
      delivered++;
    });

    await page.goto(`/de/school/more/homework?work=${item.id}`,{waitUntil:"domcontentloaded"});
    const shell=page.locator(".school-shell");
    await expect(shell).toHaveAttribute("data-platform",adapter);
    await expect(shell).toHaveAttribute("data-persona","teacher");
    const fire=(control:Locator)=>adapter==="web"?control.click():control.tap();
    const detail=page.locator("[data-homework-detail]");
    await expect(detail.getByRole("heading",{name:title,exact:true})).toBeVisible();
    await fire(detail.locator(`a[href="/de/school/more/homework?mode=roster&work=${item.id}"]`));
    await expect(page).toHaveURL(url=>url.pathname==="/de/school/more/homework"&&url.searchParams.get("mode")==="roster"&&url.searchParams.get("work")===item.id);
    const caller=page.url();
    const owner=page.locator(".teacher-gradebook ul.group-list > li").filter({has:page.getByText(pupil.officialNumber??pupil.studentNumber,{exact:true})});
    const other=page.locator(".teacher-gradebook ul.group-list > li").filter({has:page.getByText(sibling.officialNumber??sibling.studentNumber,{exact:true})});
    const rowScore=owner.locator(".teacher-gradebook-pupil p bdi").last();
    const oldScore="Noch keine Note erfasst",success="Bewertung gespeichert.",unavailable="Der Dienst ist vorübergehend nicht verfügbar.";
    const sheet=page.locator("section.teacher-gradebook");
    const editor=sheet.locator(":scope > form").filter({has:page.getByText(pupil.officialNumber??pupil.studentNumber,{exact:true})});
    const begin=owner.locator(`#grade-individual-${pupil.studentId}`);
    const status=sheet.getByRole("status").filter({hasText:success});
    const score=editor.getByRole("textbox",{name:"Punkte von 20",exact:true});
    const note=editor.getByRole("textbox",{name:"Rückmeldung",exact:true});
    const save=editor.locator("button[type=submit]");
    const cancel=editor.getByRole("button",{name:"Abbrechen",exact:true});
    await expect(rowScore).toHaveText(oldScore);
    await expect(begin).toHaveAccessibleName(/^Einzelbewertung · /);
    await fire(begin);
    await score.fill("٧");await note.fill(feedback);
    await expect(save).toHaveAccessibleName("Speichern");
    const checkPending=async()=>{
      await expect(save).toBeDisabled();await expect(cancel).toBeDisabled();
      await expect(note).toHaveValue(feedback);await expect(score).toHaveValue("٧");
      await expect(status).toHaveCount(0);
      await expect(owner).toBeHidden();
      await expect(editor.locator(":scope > p").getByText(oldScore,{exact:true})).toBeVisible();
      await expect(page).toHaveURL(caller);
    };
    const shots:{path:string;sha256:string}[]=[];
    await mkdir("qa-artifacts/ui-after",{recursive:true});
    await mkdir("qa-artifacts/ui-manifests",{recursive:true});
    const shot=async(stage:string)=>{
      const path="qa-artifacts/ui-after/grade-individual-retry-"+adapter+"-"+stage+".png";
      const png=await sheet.screenshot({path,animations:"disabled",timeout:8_000});
      shots.push({path,sha256:digest(png)});
    };
    await fire(save);
    await expect.poll(()=>identities.length).toBe(1);
    await checkPending();await unchanged();
    // A real click at the visible disabled button must not produce another request.
    const box=await save.boundingBox();
    expect(box).toBeTruthy();
    if(adapter==="web")await page.mouse.click(box!.x+box!.width/2,box!.y+box!.height/2);
    else await page.touchscreen.tap(box!.x+box!.width/2,box!.y+box!.height/2);
    await checkPending();
    expect(identities).toHaveLength(1);
    await shot("held");
    rejectFirst.release();
    await expect(editor.getByRole("alert").filter({hasText:unavailable})).toBeVisible();
    await expect(save).toBeEnabled();await expect(note).toHaveValue(feedback);await expect(score).toHaveValue("٧");
    await expect(status).toHaveCount(0);
    await unchanged();
    await shot("rejected");
    await fire(save);
    await expect.poll(()=>provider).toEqual([200]);
    await checkPending();await oneAccepted();
    expect(delivered).toBe(0);
    await shot("committed-held");
    deliverRetry.release();
    await expect(status).toBeVisible();
    await expect(editor).toHaveCount(0);
    await expect(owner.getByText(feedback,{exact:true})).toBeVisible();
    await expect(rowScore).toHaveText("7 / 20");
    await expect(other.locator(".teacher-gradebook-pupil p bdi").last()).toHaveText(oldScore);
    await expect(page).toHaveURL(caller);
    await oneAccepted();
    expect({attempts:identities.length,rejected,delivered,extra}).toEqual({attempts:2,rejected:1,delivered:1,extra:0});
    await shot("confirmed");
    await writeFile("qa-artifacts/ui-manifests/grade-individual-retry-"+adapter+".json",JSON.stringify({
      caseId:"UI-T05-03",owner:"WF-007",mode:"individual-grade-only",candidate:process.env.GITHUB_SHA??null,fixture:school.run,adapter,
      exactIdentityRetry:true,rejectedBeforeProvider:true,signedCommitBeforeUiDelivery:true,samePupilScope:true,
      changedExactlyOneRow:true,beforeConfirmedScore:null,afterConfirmedScore:7,providerStatuses:provider,shots,
    }));
  }finally{
    rejectFirst.release();deliverRetry.release();
    await context.unrouteAll({behavior:"wait"});
    await school.close();
  }
});

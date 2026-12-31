import {randomUUID} from "node:crypto";
import {mkdirSync,writeFileSync} from "node:fs";
import {expect,test,type BrowserContext,type Page} from "@playwright/test";
import {examEntry} from "../../packages/contracts/src/academics/exams";
import {noticeDestination} from "../../packages/contracts/src/comms/notifications";
import {setUpCalendar} from "../fixtures/calendar";
import {schoolClock} from "../fixtures/clock";
import {schoolFixtures} from "../fixtures/school";
import {fixtureApi} from "../support/api";
import {browserOptionsFor} from "../support/editor-platform";
import {fixtureEmail,localOrigin,performanceProduction} from "../support/target";

const adapter=process.env.QA_V3_NOTICE_DEEPLINK_ADAPTER??"android";
const options={...browserOptionsFor(adapter),serviceWorkers:"block" as const};
test.use(options);

const inboxPath="/de/school/more/notifications";
const examPath="/de/school/more/exams";
const childrenPath="/de/school/children";
const unavailable="Die Details sind für dein Konto derzeit nicht verfügbar.";
const timeout=25_000;
const open=(control:ReturnType<Page["locator"]>)=>adapter==="web"?control.click():control.tap();
async function session(context:BrowserContext,token:string){
  const prefix=performanceProduction?"__Host-":"";
  const cookie={url:localOrigin,sameSite:"Lax" as const,secure:performanceProduction};
  await context.addCookies([
    {...cookie,name:prefix+"madrasty-session",value:token,httpOnly:true},
    {...cookie,name:prefix+"madrasty-csrf",value:randomUUID().replaceAll("-","")+randomUUID().replaceAll("-","")},
    {...cookie,name:"madrasty-ui-locale",value:"de"},
  ]);
}

test("UI-T04-06 actual Guardian exam notice, Back/Forward, direct entry and unavailable recovery",async({page,context,browser,browserName},info)=>{
  test.setTimeout(205_000);
  test.skip(browserName!==(adapter==="ios"?"webkit":"chromium"),"Use WebKit for WI and Chromium for WA/WD.");
  const fixture=schoolFixtures();
  const checkpoints:Record<string,string|number>[]=[];
  const record=(stage:string,page:Page,status?:number)=>checkpoints.push({stage,route:page.url(),...(status===undefined?{}:{status})});
  try{
    await fixture.seed();
    const {offering,ids}=await setUpCalendar(fixture,await fixture.bearer("admin","admin"));
    const teacher=await fixture.bearer("teacher","teacher");
    const family=await fixture.bearer("guardian-ar","guardian");
    const other=await fixture.bearer("guardian-other","guardian");
    const familyAuth={token:family,persona:"guardian" as const};
    const otherAuth={token:other,persona:"guardian" as const};
    const publishAuth={token:teacher,persona:"teacher" as const,method:"POST" as const};
    const title="Synthetische Prüfung "+randomUUID().slice(0,8),date=schoolClock.nextMonth+"-18";
    const {id:examId,revision}=(await fixtureApi(fixture,"/academics/exams",{
      ...publishAuth,key:randomUUID(),status:201,body:{title,date,time:"11:20",kind:"written",maxScore:10,offeringId:offering.offeringId},
    })).payload.data;
    const detailApi="/academics/exams/"+examId;
    await fixtureApi(fixture,detailApi+"/announce",{
      ...publishAuth,key:randomUUID(),body:{revision,date,time:"11:20"},
    });
    const worker=process.env.SCHOOL_WORKER_SECRET;
    expect(worker,"isolated event projector is required for a real scheduled notice").toBeTruthy();
    let noticeId:string|undefined;
    for(let i=0;i<24;i++){
      const evidence=await fixture.notificationSourceEvidence("guardian-ar",examId);
      noticeId=evidence.notices.find(row=>row.template==="exam_scheduled"&&!row.superseded)?.id;
      if(noticeId)break;
      await fixtureApi(fixture,"/internal/dispatch",{method:"POST",token:worker});
    }
    expect(noticeId,"the actual publication must project a notice for both linked children").toBeTruthy();
    const noticeResource="/notifications/"+noticeId;
    const chooser=noticeDestination.parse((await fixtureApi(fixture,noticeResource+"?locale=de",familyAuth)).payload.data);
    if(chooser.state!=="open")throw new Error("Projected exam notice did not have an authorized destination");
    expect(chooser.targets).toHaveLength(2);
    expect(chooser.targets.map(row=>({kind:row.kind,id:row.id,childId:"childId" in row?row.childId:undefined}))).toEqual(expect.arrayContaining(
      [ids.ahmed,ids.omar].map(childId=>({kind:"exam",id:examId,childId})),
    ));
    const picked=chooser.targets.findIndex(row=>"childId" in row&&row.childId===ids.ahmed);
    const childName=chooser.contexts?.[picked]?.child;
    expect(childName,"chooser must name the linked child").toBeTruthy();

    const chooserURL=inboxPath+"?notice="+noticeId;
    const examURL=(child:string)=>examPath+"?child="+child+"&exam="+examId;
    const directURL="/de/open/exam/"+examId+"?child="+ids.ahmed;
    const resourceAPI="/resource-links/exam/"+examId+"?child="+ids.ahmed;
    const scopedDetailURL=detailApi+"?childId="+ids.ahmed;
    const checkExam=async(p:Page)=>{
      await expect(p).toHaveURL(examURL(ids.ahmed),{timeout});
      await expect(p.getByRole("heading",{name:title,exact:true})).toBeVisible({timeout});
      await expect(p.locator(".guardian-inline-scope").getByRole("button",{name:"Kind auswählen: "+childName,exact:true})).toBeVisible();
      await expect(p.locator(".school-nav [aria-current=page]")).toHaveText("Kinder");
    };

    await test.step("unsigned canonical resource restores exact child and exam after real sign-in; missing source has safe recovery",async()=>{
      const signedOut=await browser.newContext({...options,baseURL:localOrigin});
      try{
        const entry=await signedOut.newPage();
        await entry.goto(directURL,{waitUntil:"domcontentloaded"});
        await expect(entry).toHaveURL(url=>url.pathname==="/de/account/sign-in"&&url.searchParams.get("next")===directURL,{timeout});
        await expect(entry.getByText(title,{exact:false})).toHaveCount(0);
        await entry.locator('input[name="email"]').fill(fixtureEmail(fixture.run,"guardian-ar"));
        await entry.locator('input[name="password"]').fill(fixture.password);
        await entry.getByRole("button",{name:"Anmelden",exact:true}).click();
        await expect(entry).toHaveURL(url=>/^\/(ar|de)\/school\/more\/exams$/.test(url.pathname)&&url.searchParams.get("child")===ids.ahmed&&url.searchParams.get("exam")===examId,{timeout});
        await expect(entry.getByRole("heading",{name:title,exact:true})).toBeVisible({timeout});
        await expect(entry.locator(".school-shell")).toHaveAttribute("data-persona","guardian");
        await signedOut.addCookies([{name:"madrasty-ui-locale",value:"de",url:localOrigin}]);
        record("signed-out-exact-resource-restored-after-auth",entry);
        const missing="/de/open/exam/"+randomUUID()+"?child="+ids.ahmed;
        await entry.goto(missing,{waitUntil:"domcontentloaded"});
        await expect(entry).toHaveURL(missing,{timeout});
        await expect(entry.getByRole("heading",{name:"Inhalt nicht verfügbar",exact:true})).toBeVisible({timeout});
        await expect(entry.getByText(title,{exact:false})).toHaveCount(0);
        await expect(entry.getByRole("link",{name:"Zur Schule zurück",exact:true})).toHaveAttribute("href","/de/school/home");
        await open(entry.getByRole("link",{name:"Zur Schule zurück",exact:true}));
        await expect(entry).toHaveURL("/de/school/home",{timeout});
        record("missing-resource-safe-home",entry);
      }finally{await signedOut.close();}
    });
    await session(context,family);
    await test.step("actual inbox publishes a scoped two-child chooser and opens the selected exam",async()=>{
      await page.goto(inboxPath,{waitUntil:"domcontentloaded"});
      await expect(page.locator(".school-shell")).toHaveAttribute("data-platform",adapter);
      const item=page.locator(`.comms-notifications a[href="${chooserURL}"]`);
      await expect(item).toBeVisible({timeout});
      await open(item);
      await expect(page).toHaveURL(chooserURL,{timeout});
      const selected=page.locator(`.comms-notifications a[href="${directURL}"]`);
      const alternate=page.locator(`.comms-notifications a[href="/de/open/exam/${examId}?child=${ids.omar}"]`);
      await expect(selected).toBeVisible({timeout});
      await expect(selected).toContainText(childName!);
      await expect(alternate).toBeVisible();
      await expect(page.locator(".comms-notifications a[href*='/open/exam/']")).toHaveCount(2);
      record("multi-target-chooser",page);
      const exactRead=page.waitForResponse(response=>{
        const url=new URL(response.url());
        return url.origin===localOrigin&&url.pathname==="/api/v1"+detailApi&&
          url.searchParams.get("childId")===ids.ahmed&&response.request().method()==="GET";
      },{timeout});
      await open(selected);
      const read=await exactRead;
      expect(read.status()).toBe(200);
      const payload=examEntry.parse((await read.json()).data);
      expect(payload.id).toBe(examId);
      expect(payload.title).toBe(title);
      await checkExam(page);
      record("notice-target-scoped-exam",page,read.status());
    });

    await test.step("browser history returns to the real notice chooser and reopens the same child on Forward",async()=>{
      await page.goBack({waitUntil:"domcontentloaded",timeout});
      await expect(page).toHaveURL(chooserURL,{timeout});
      await expect(page.locator(`.comms-notifications a[href="${directURL}"]`)).toBeVisible({timeout});
      await expect(page.getByRole("heading",{name:title,exact:true})).toHaveCount(0);
      record("browser-back-to-chooser",page);
      await page.goForward({waitUntil:"domcontentloaded",timeout});
      await checkExam(page);
      record("browser-forward-to-same-child",page);
    });

    await test.step("canonical direct entry retains child scope and the existing contextual Back",async()=>{
      await fixtureApi(fixture,resourceAPI,familyAuth);
      const fresh=await context.newPage();
      try{
        expect((await fresh.goto(directURL,{waitUntil:"domcontentloaded"}))?.status()).toBe(200);
        await checkExam(fresh);
        record("canonical-permitted-direct-entry",fresh);
        // Existing Web detail button returns to the selected child's exam list.
        // Shell Back is distinct: this canonical link has no returnChild
        // caller, so it recovers to Kinder, not Home or an invented notice URL.
        const detailBack=fresh.getByRole("button").and(fresh.locator('button[data-academic-back="exams"]')).or(
          fresh.getByRole("button",{name:"Zurück zu den Prüfungen",exact:true}));
        await expect(detailBack).toHaveCount(1);
        await open(detailBack);
        await expect(fresh.getByRole("heading",{name:"Anstehende Prüfungen",exact:true})).toBeVisible();
        await expect(fresh.locator(".guardian-inline-scope").getByRole("button",{name:"Kind auswählen: "+childName,exact:true})).toBeVisible();
        await expect(fresh).toHaveURL(url=>url.pathname===examPath&&url.searchParams.get("child")===ids.ahmed&&!url.searchParams.has("exam"));
        const backArea=fresh.locator(adapter==="web"?"#school-content":".school-header-context");
        const headerBack=backArea.getByRole("link",{name:"Zurück zu den Kindern",exact:true});
        await expect(headerBack).toBeVisible();
        await expect(headerBack).toHaveAttribute("href",childrenPath);
        await expect(fresh.getByRole("link",{name:"Zurück zu den Kindern",exact:true})).toHaveCount(1);
        await open(headerBack);
        await expect(fresh).toHaveURL(childrenPath,{timeout});
        await expect(fresh.getByRole("heading",{name:"Kinder",exact:true})).toBeVisible({timeout});
        record("canonical-contextual-back-to-kinder",fresh);
      }finally{await fresh.close();}
    });

    await test.step("unrelated synthetic Guardian gets unavailable and no private detail on direct entry or history replay",async()=>{
      const denied=noticeDestination.parse((await fixtureApi(fixture,noticeResource+"?locale=de",otherAuth)).payload.data);
      expect(denied.state).toBe("unavailable");
      await fixtureApi(fixture,resourceAPI,{...otherAuth,status:404});
      const outsider=await browser.newContext({...options,baseURL:localOrigin});
      try{
        await session(outsider,other);
        const foreign=await outsider.newPage();
        await foreign.goto(inboxPath,{waitUntil:"domcontentloaded"});
        await expect(foreign.locator(".school-shell")).toHaveAttribute("data-platform",adapter);
        await expect(foreign.getByRole("heading",{name:"Benachrichtigungen",exact:true})).toBeVisible({timeout});
        await foreign.goto(chooserURL,{waitUntil:"domcontentloaded"});
        await expect(foreign.getByText(unavailable,{exact:true})).toBeVisible({timeout});
        await expect(foreign.locator(".comms-notifications a[href*='/open/exam/']")).toHaveCount(0);
        await expect(foreign.getByText(title,{exact:false})).toHaveCount(0);
        record("unrelated-unavailable-notice",foreign);
        const reject=await foreign.goto(directURL,{waitUntil:"domcontentloaded"});
        expect(reject,"canonical page must return Next not-found rather than forwarding to the child").not.toBeNull();
        // Streaming Next notFound may render its 404 UI under status 200.
        // Require not-found presentation AND no scoped redirect/data.
        expect([200,404]).toContain(reject!.status());
        await expect(foreign).toHaveURL(directURL,{timeout});
        await expect(foreign.getByRole("heading",{name:"Inhalt nicht verfügbar",exact:true})).toBeVisible({timeout});
        await expect(foreign.getByText(title,{exact:false})).toHaveCount(0);
        await expect(foreign.getByRole("link",{name:"Zur Schule zurück",exact:true})).toHaveAttribute("href","/de/school/home");
        record("unrelated-direct-not-found",foreign,reject!.status());
        await foreign.goBack({waitUntil:"domcontentloaded",timeout});
        await expect(foreign).toHaveURL(chooserURL,{timeout});
        await expect(foreign.getByText(unavailable,{exact:true})).toBeVisible({timeout});
        await foreign.goForward({waitUntil:"domcontentloaded",timeout});
        await expect(foreign).toHaveURL(directURL,{timeout});
        await expect(foreign.getByRole("heading",{name:"Inhalt nicht verfügbar",exact:true})).toBeVisible({timeout});
        await expect(foreign.getByText(title,{exact:false})).toHaveCount(0);
        record("unrelated-forward-no-stale-data",foreign);
      }finally{await outsider.close();}
    });
    // Stable synthetic-only route witness after all signed history, scope
    // and contextual Back assertions; keep debug attachments independent.
    mkdirSync("qa-artifacts/ui-manifests",{recursive:true});
    writeFileSync("qa-artifacts/ui-manifests/notice-deeplink-return-"+adapter+".json",JSON.stringify({
      caseId:"UI-T04-06",fixture:fixture.run,candidate:process.env.GITHUB_SHA??null,adapter,browserName,
      checkpoints:checkpoints.map(({stage,route,status})=>{
        const url=new URL(String(route));
        return {stage,route:url.pathname+url.search,...(status===undefined?{}:{status})};
      }),
    }));
  }finally{
    const evidence=info.outputPath("notice-deeplink-return-evidence.json");
    writeFileSync(evidence,JSON.stringify({fixture:fixture.run,sha:process.env.GITHUB_SHA??null,adapter,browserName,checkpoints},null,2));
    await info.attach("notice-deeplink-return-evidence",{path:evidence,contentType:"application/json"});
    await fixture.close();
  }
});

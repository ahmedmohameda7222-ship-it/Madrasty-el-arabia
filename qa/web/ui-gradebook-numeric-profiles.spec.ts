import {createHash,randomUUID} from "node:crypto";
import {mkdir,writeFile} from "node:fs/promises";
import {expect,test,type Locator} from "@playwright/test";
import {homeworkGradeRow} from "../../packages/contracts/src/academics/gradebook";
import {setUpCalendar} from "../fixtures/calendar";
import {schoolClock as clock} from "../fixtures/clock";
import {schoolFixtures} from "../fixtures/school";
import {fixtureApi} from "../support/api";
import {browserOptionsFor} from "../support/editor-platform";
import {localOrigin,performanceProduction} from "../support/target";

const adapter=process.env.QA_V3_GRADEBOOK_NUMERIC_ADAPTER??"android";
const labels={
  de:{ungraded:"Noch keine Note erfasst",score:"Punkte von 20"},
  ar:{ungraded:"الدرجة غير مسجلة",score:"الدرجة من ٢٠"},
} as const;

test("UI-T12-13 signed Web Gradebook shows confirmed zero and ungraded pupils without rolling or saving",async({browser,browserName})=>{
  test.setTimeout(150_000);
  expect(browserName).toBe(adapter==="ios"?"webkit":"chromium");
  const school=schoolFixtures();
  const observations:unknown[]=[],screenshots:{path:string;sha256:string}[]=[];
  try{
    await school.seed();
    const admin=await school.bearer("admin","admin"),token=await school.bearer("teacher","teacher");
    const {offering,ids}=await setUpCalendar(school,admin);
    const auth={token,persona:"teacher" as const};
    const title="QA Gradebook numeric "+randomUUID().slice(0,8);
    const work=(await fixtureApi(school,"/academics/homework",{...auth,method:"POST",key:randomUUID(),
      status:201,body:{offeringId:offering.offeringId,title,instructions:"Synthetic numeric QA",
        lessonId:null,issuedOn:clock.day,dueOn:clock.homeworkDue}})).payload.data;
    const grades="/academics/homework/"+work.id+"/grades",endpoint="/api/v1"+grades;
    const signed=async()=>homeworkGradeRow.array().parse((await fixtureApi(school,grades+"?limit=35",auth)).payload.data);
    const baseline=await signed();
    expect(baseline.map(row=>row.studentId).sort()).toEqual([ids.ahmed,ids.omar].sort());
    expect(baseline.every(row=>row.canEdit&&row.score===null&&row.feedback===null)).toBe(true);
    const original=baseline.find(row=>row.studentId===ids.ahmed)!;
    const originalMissing=baseline.find(row=>row.studentId===ids.omar)!;
    await fixtureApi(school,grades+"/"+ids.ahmed,{...auth,method:"PATCH",key:randomUUID(),status:200,
      body:{revision:original.revision,score:0}});
    const authority=await signed();
    const zero=authority.find(row=>row.studentId===ids.ahmed)!;
    expect(zero).toMatchObject({score:0,revision:original.revision+1,feedback:null});
    expect(authority.find(row=>row.studentId===ids.omar)).toEqual(originalMissing);
    const family={token:await school.bearer("guardian-ar","guardian"),persona:"guardian" as const};
    const familyRead=async(child:string)=>(await fixtureApi(school,`/academics/homework/${work.id}?childId=${child}`,family)).payload.data;
    const familyAuthority=await Promise.all([familyRead(ids.ahmed),familyRead(ids.omar)]);
    expect(familyAuthority.map(row=>row.score)).toEqual([0,null]);
    await fixtureApi(school,`/academics/homework/${work.id}?childId=${ids.ahmed}`,{token:await school.bearer("guardian-other","guardian"),persona:"guardian",status:404});
    await mkdir("qa-artifacts/ui-after",{recursive:true});
    await mkdir("qa-artifacts/ui-manifests",{recursive:true});

    for(const locale of ["de","ar"] as const){
      const ctx=await browser.newContext({...browserOptionsFor(adapter),baseURL:localOrigin,serviceWorkers:"block",
        ignoreHTTPSErrors:performanceProduction,locale:locale==="de"?"de-DE":"ar-EG",reducedMotion:"no-preference"});
      let release=()=>{};
      const hold=new Promise<void>(resolve=>{release=resolve;});
      let writes=0,started=0,providerStatus=0,delivered=0;
      try{
        const prefix=performanceProduction?"__Host-madrasty-":"madrasty-";
        await ctx.addCookies([{name:prefix+"session",value:token,url:localOrigin,httpOnly:true,secure:performanceProduction,sameSite:"Lax"},
          {name:prefix+"csrf",value:"a".repeat(64),url:localOrigin,secure:performanceProduction,sameSite:"Lax"},
          {name:"madrasty-ui-locale",value:locale,url:localOrigin}]);
        await ctx.route(u=>u.origin===localOrigin&&u.pathname.startsWith("/api/v1/academics/"),async route=>{
          const request=route.request(),url=new URL(request.url());
          if(!["GET","HEAD","OPTIONS"].includes(request.method())){writes++;await route.abort("failed");return;}
          if(url.pathname!==endpoint){await route.continue();return;}
          started++;
          expect(request.method()).toBe("GET");
          expect([...url.searchParams]).toEqual([["limit","35"]]);
          expect(started).toBe(1);
          const actual=await route.fetch({maxRedirects:0});
          expect(actual.status()).toBe(200);
          expect(homeworkGradeRow.array().parse((await actual.json()).data)).toEqual(authority);
          providerStatus=actual.status();
          await hold;
          await route.fulfill({response:actual});
          delivered++;
        });
        const page=await ctx.newPage();
        // Install before opening the roster to catch transient animation on newly mounted values.
        await page.addInitScript(()=>{
          const key="grade-number-motion";
          Reflect.set(window,key,0);
          for(const event of ["animationstart","transitionrun"]){
            document.addEventListener(event,e=>{
              if(e instanceof TransitionEvent&&!/^(transform|translate|scale|top|bottom|opacity|clip-path|content)$/.test(e.propertyName))return;
              if(e.target instanceof Element&&e.target.closest(".teacher-gradebook-pupil p:has(bdi), .teacher-gradebook-entry input")){
                Reflect.set(window,key,Number(Reflect.get(window,key))+1);
              }
            },true);
          }
        });
        await page.goto(`/${locale}/school/more/homework?work=${work.id}`,{waitUntil:"domcontentloaded"});
        await expect(page.locator(".school-shell")).toHaveAttribute("data-platform",adapter);
        await expect(page.locator(".school-shell")).toHaveAttribute("data-persona","teacher");
        const detail=page.locator("[data-homework-detail]");
        await expect(detail.getByRole("heading",{name:title,exact:true})).toBeVisible();
        await detail.locator(`a[href="/${locale}/school/more/homework?mode=roster&work=${work.id}"]`).click();
        const owner=page.locator(".teacher-gradebook");
        await expect(page).toHaveURL(url=>url.pathname===`/${locale}/school/more/homework`&&url.searchParams.get("mode")==="roster"&&url.searchParams.get("work")===work.id);
        await expect.poll(()=>providerStatus).toBe(200);
        expect(delivered).toBe(0);
        await expect(owner.getByRole("heading",{name:title,exact:true})).toBeVisible();
        const entries=owner.locator(".teacher-gradebook-entry");
        await expect(entries).toHaveCount(0);
        await expect(owner.getByRole("textbox",{name:new RegExp(labels[locale].score)})).toHaveCount(0);
        const capture=async(tag:string,locator:Locator)=>{
          const path="qa-artifacts/ui-after/gradebook-numeric-"+adapter+"-"+locale+"-"+tag+".png";
          const bytes=await locator.screenshot({path,animations:"allow",timeout:8000});
          screenshots.push({path,sha256:createHash("sha256").update(bytes).digest("hex")});
        };
        await capture("held",owner);
        expect(delivered).toBe(0);
        release();
        await expect.poll(()=>delivered).toBe(1);
        await expect(entries).toHaveCount(2);
        const zeroRow=entries.filter({has:page.getByText(zero.officialNumber??zero.studentNumber,{exact:true})});
        const emptyRow=entries.filter({has:page.getByText(originalMissing.officialNumber??originalMissing.studentNumber,{exact:true})});
        const zeroLabel=zeroRow.locator(".teacher-gradebook-pupil p bdi").last();
        const missingLabel=emptyRow.locator(".teacher-gradebook-pupil p bdi").last();
        const zeroInput=zeroRow.getByRole("textbox",{name:zero.studentName+" · "+labels[locale].score,exact:true});
        const emptyInput=emptyRow.getByRole("textbox",{name:originalMissing.studentName+" · "+labels[locale].score,exact:true});
        const expectedScore=await page.evaluate(l=>{
          const format=new Intl.NumberFormat(l,{maximumFractionDigits:1});
          return format.format(0)+" / "+format.format(20);
        },locale);
        await expect(zeroLabel).toHaveText(expectedScore);
        await expect(missingLabel).toHaveText(labels[locale].ungraded);
        await expect(zeroInput).toHaveValue("0");
        await expect(emptyInput).toHaveValue("");
        await capture("confirmed",owner);
        // Observe the actual score fields and read-only values, not the general loading skeleton.
        const assertStatic=async()=>{
          const sticks=await owner.locator(".teacher-gradebook-pupil p:has(bdi), .teacher-gradebook-entry input").evaluateAll(nodes=>
            nodes.map(node=>({animations:node.getAnimations({subtree:true}).filter(animation=>
              !("transitionProperty" in animation)||/^(transform|translate|scale|top|bottom|opacity|clip-path|content)$/.test(String(animation.transitionProperty))).length,
              name:getComputedStyle(node).animationName})));
          expect(sticks).toHaveLength(4);
          expect(sticks.every(node=>node.animations===0&&node.name==="none")).toBe(true);
          expect(await page.evaluate(()=>Reflect.get(window,"grade-number-motion"))).toBe(0);
        };
        await assertStatic();
        await emptyInput.fill("7");
        await expect(emptyInput).toBeFocused();
        await expect(emptyInput).toHaveValue("7");
        await expect(zeroInput).toHaveValue("0");
        await expect(zeroLabel).toHaveText(expectedScore);
        await expect(missingLabel).toHaveText(labels[locale].ungraded);
        await capture("draft",owner);
        await expect(emptyInput).toHaveValue("7");
        await assertStatic();
        expect(await signed()).toEqual(authority);
        expect(await Promise.all([familyRead(ids.ahmed),familyRead(ids.omar)])).toEqual(familyAuthority);
        expect(writes).toBe(0);
        expect(started).toBe(1);
        observations.push({locale,providerStatus,delivered,heldHasNoScore:true,pairedScores:[0,null],maxScore:20,
          confirmedInputValues:["0",""],draftInput:"7",numberAnimations:0,browserAcademicWrites:0,signedReadbackUnchanged:true});
      }finally{release();await ctx.close();}
    }
    await writeFile("qa-artifacts/ui-manifests/gradebook-numeric-"+adapter+".json",JSON.stringify({
      caseId:"UI-T12-13",owner:"WF-007",fixture:"signed-isolated-teacher-gradebook-zero-null",adapter,observations,screenshots,
    }));
  }finally{await school.close();}
});

import {createHash,randomUUID} from "node:crypto";
import {mkdir,writeFile} from "node:fs/promises";
import {expect,test} from "@playwright/test";
import {schoolNewsEntry} from "../../packages/contracts/src/comms/schoolPublishing";
import {schoolFixtures} from "../fixtures/school";
import {setUpCalendar} from "../fixtures/calendar";
import {fixtureApi} from "../support/api";
import {browserOptionsFor} from "../support/editor-platform";
import {localOrigin,performanceProduction} from "../support/target";

const adapter=process.env.QA_V3_NEWS_WITHDRAW_ADAPTER??"android";
const labels={
  de:{menu:"Veröffentlichen & verwalten",managed:"Neuigkeiten und Entwürfe",details:"Details öffnen",keep:"Weiter bearbeiten",edit:"Bearbeiten",withdraw:"Zurückziehen",
    question:"Soll der Beitrag zurückgezogen werden?",done:"Zurückgezogen."},
  ar:{menu:"نشر وإدارة",managed:"إدارة الأخبار والمسودات",details:"عرض التفاصيل",keep:"متابعة التعديل",edit:"تعديل",withdraw:"سحب من العرض",
    question:"تحب تسحب المنشور من العرض؟",done:"أُزيل من العرض."},
} as const;

test("UI-T07-07 signed News Withdraw confirmation cancels without a write then withdraws exactly once",async({browser,browserName})=>{
  test.setTimeout(150_000);
  expect(browserName).toBe(adapter==="ios"?"webkit":"chromium");
  const school=schoolFixtures(),screenshots:{path:string;sha256:string}[]=[],observations:unknown[]=[];
  try{
    await school.seed();
    const admin=await school.bearer("admin","admin"),guardian=await school.bearer("guardian-de","guardian");
    await setUpCalendar(school,admin);
    const auth={token:admin,persona:"admin" as const};
    const reader={token:guardian,persona:"guardian" as const};
    const options=(await fixtureApi(school,"/school/publishing-options",auth)).payload.data;
    expect(options.schoolWide).toBe(true);
    await mkdir("qa-artifacts/ui-after",{recursive:true});
    await mkdir("qa-artifacts/ui-manifests",{recursive:true});
    for(const locale of ["de","ar"] as const){
      const label=labels[locale],suffix=randomUUID().slice(0,8);
      const copy={de:{title:"QA Nachricht "+suffix,body:"Isolierter synthetischer Test ohne echte Empfänger."},
        ar:{title:"خبر تجريبي "+suffix,body:"اختبار اصطناعي معزول دون مستلمين حقيقيين."}};
      const audience={kind:"school"} as const;
      const title=copy[locale].title;
      const draft=schoolNewsEntry.parse((await fixtureApi(school,"/news",{...auth,method:"POST",key:randomUUID(),
        body:{audience,sourceLocale:locale,copy},status:201})).payload.data);
      expect(draft.state).toBe("draft");
      const api="/news/"+draft.id,endpoint="/api/v1"+api;
      const published=schoolNewsEntry.parse((await fixtureApi(school,api,{...auth,method:"PATCH",key:randomUUID(),
        body:{action:"publish",revision:draft.revision},status:200})).payload.data);
      expect(published).toMatchObject({id:draft.id,state:"published",audience,copy,revision:draft.revision+1,canEdit:true});
      const authority=async()=>schoolNewsEntry.parse((await fixtureApi(school,api,auth)).payload.data);
      const inFeed=async()=>{
        const rows=(await fixtureApi(school,"/comms/feed?limit=25&locale="+locale+"&filter=news",reader)).payload.data as {title:string}[];
        return rows.filter(row=>row.title===title).length;
      };
      expect(await inFeed()).toBe(1);
      expect(schoolNewsEntry.parse((await fixtureApi(school,api,reader)).payload.data)).toMatchObject({id:draft.id,state:"published",audience});
      const ctx=await browser.newContext({...browserOptionsFor(adapter),baseURL:localOrigin,serviceWorkers:"block",
        ignoreHTTPSErrors:performanceProduction,locale:locale==="de"?"de-DE":"ar-EG"});
      try{
        const prefix=performanceProduction?"__Host-madrasty-":"madrasty-";
        await ctx.addCookies([{name:prefix+"session",value:admin,url:localOrigin,httpOnly:true,secure:performanceProduction,sameSite:"Lax"},
          {name:prefix+"csrf",value:randomUUID().replaceAll("-","")+randomUUID().replaceAll("-",""),url:localOrigin,secure:performanceProduction,sameSite:"Lax"},
          {name:"madrasty-ui-locale",value:locale,url:localOrigin}]);
        let allow=false,successfulForwards=0;
        const attempts:{exact:boolean;allowed:boolean;key:boolean}[]=[];
        const expectedBody=JSON.stringify({revision:published.revision,action:"withdraw"});
        await ctx.route(u=>u.origin===localOrigin&&/^\/api\/v1\/(news|events)(?:\/|$)/.test(u.pathname),async route=>{
          const request=route.request(),url=new URL(request.url());
          if(["GET","HEAD","OPTIONS"].includes(request.method()))return route.continue();
          const exact=request.method()==="PATCH"&&url.pathname===endpoint&&!url.search&&request.postData()===expectedBody;
          const key=Boolean(request.headers()["idempotency-key"]);
          attempts.push({exact,allowed:allow,key});
          if(!exact||!allow||!key||attempts.length!==1)return route.abort("failed");
          successfulForwards++;
          await route.continue();
        });
        const page=await ctx.newPage();
        const activate=async(control:ReturnType<typeof page.getByRole>)=>adapter==="web"?await control.click():await control.tap();
        await page.goto("/"+locale+"/school/messages?section=feed");
        await expect(page.locator(".school-shell")).toHaveAttribute("data-platform",adapter);
        await expect(page.locator(".school-shell")).toHaveAttribute("data-persona","admin");
        await activate(page.getByLabel(label.menu,{exact:true}));
        await activate(page.getByRole("link",{name:label.managed,exact:true}));
        const row=page.locator(".comms-news-list > li").filter({hasText:title});
        await expect(row).toHaveCount(1);
        await activate(row.getByRole("link",{name:label.details+": "+title,exact:true}));
        await activate(page.getByRole("button",{name:label.edit,exact:true}));
        const target=page.getByRole("button",{name:label.withdraw,exact:true});
        await expect(target).toBeVisible();
        const at=page.url();
        const section=page.locator(".comms-publications").filter({has:target});
        const capture=async(tag:string)=>{
          const path="qa-artifacts/ui-after/news-withdraw-confirm-"+adapter+"-"+locale+"-"+tag+".png";
          const bytes=await page.locator(".comms-publications").screenshot({path,animations:"disabled",timeout:8000});
          screenshots.push({path,sha256:createHash("sha256").update(bytes).digest("hex")});
        };
        const confirmation=page.getByRole("dialog",{name:label.question,exact:true});
        const openPrompt=async(confirmed:boolean)=>{
          await activate(target);
          await expect(confirmation).toBeVisible();
          await expect(confirmation.getByRole("heading",{name:label.question,exact:true})).toBeVisible();
          const keep=confirmation.getByRole("button",{name:label.keep,exact:true});
          await expect(keep).toBeFocused();
          const confirm=confirmation.getByRole("button",{name:label.withdraw,exact:true});
          await expect(confirmation).toHaveCSS("border-top-left-radius",adapter==="android"?"28px":"24px");
          const [a,b]=await Promise.all([keep.boundingBox(),confirm.boundingBox()]);
          expect(a).toBeTruthy();expect(b).toBeTruthy();
          expect(Math.max(a!.x-b!.x-b!.width,b!.x-a!.x-a!.width,
            a!.y-b!.y-b!.height,b!.y-a!.y-a!.height)).toBeGreaterThanOrEqual(12-.05);
          expect(attempts).toEqual([]);
          if(confirmed)allow=true;
          await activate(confirmed?confirm:keep);
          if(!confirmed){
            await expect(confirmation).toBeHidden();
            await expect(target).toBeFocused();
          }
        };
        await openPrompt(false);
        await expect(page).toHaveURL(at);
        await expect(target).toBeVisible();
        await expect(section.getByText(label.done,{exact:true})).toHaveCount(0);
        expect(attempts).toEqual([]);
        expect(await authority()).toEqual(published);
        expect(await inFeed()).toBe(1);
        await capture("cancelled");
        const response=page.waitForResponse(r=>new URL(r.url()).pathname===endpoint&&r.request().method()==="PATCH");
        await openPrompt(true);
        const accepted=await response;
        expect(accepted.status()).toBe(200);
        expect(accepted.request().postData()).toBe(expectedBody);
        const actual=schoolNewsEntry.parse((await accepted.json()).data);
        expect(actual).toMatchObject({id:draft.id,state:"withdrawn",audience,copy,revision:published.revision+1});
        expect(await authority()).toEqual(actual);
        await expect(page.getByRole("status").filter({hasText:label.done})).toBeVisible();
        await expect(target).toHaveCount(0);
        expect(await inFeed()).toBe(0);
        await fixtureApi(school,api,{...reader,status:404});
        expect(attempts).toEqual([{exact:true,allowed:true,key:true}]);
        expect(successfulForwards).toBe(1);
        await capture("withdrawn");
        observations.push({locale,promptKind:"app-modal",explicitLocalizedQuestion:true,initialFocusOnCancel:true,cancelRestoredOpener:true,
          cancelWrites:0,cancelledAuthorityUnchanged:true,confirmedWrites:1,bodyMatchedExactTargetRevision:true,
          providerStatus:200,revisionDelta:1,signedAudiencePreserved:true,guardianFeedBeforeAndAfter:[1,0]});
      }finally{await ctx.close();}
    }
    await writeFile("qa-artifacts/ui-manifests/news-withdraw-confirm-"+adapter+".json",JSON.stringify({
      caseId:"UI-T07-07",owner:"WF-023",adapter,fixture:"signed-isolated-school-news-withdraw",observations,screenshots,
    }));
  }finally{await school.close();}
});

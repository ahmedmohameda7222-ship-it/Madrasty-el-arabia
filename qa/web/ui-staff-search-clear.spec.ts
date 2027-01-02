import {createHash,randomUUID} from "node:crypto";
import {mkdir,writeFile} from "node:fs/promises";
import {expect,test} from "@playwright/test";
import {staffSchema} from "../../packages/contracts/src/school/assignments";
import {schoolFixtures} from "../fixtures/school";
import {fixtureApi} from "../support/api";
import {browserOptionsFor} from "../support/editor-platform";
import {fixtureEmail,localOrigin,performanceProduction} from "../support/target";

const adapter=process.env.QA_V3_STAFF_CLEAR_ADAPTER??"android";
const browserOptions=browserOptionsFor(adapter),path="/api/v1/school/staff";
test.use({...browserOptions,viewport:adapter==="web"?browserOptions.viewport:{width:320,height:844},serviceWorkers:"block"});
const copy={
  de:{heading:"Lehrkräfte und Verwaltung",list:"Teammitglieder",query:"Lehrkraft oder Admin suchen",
    clear:"Suche leeren",none:"Keine passenden Personen",dir:"ltr"},
  ar:{heading:"المعلمون والإدارة",list:"أعضاء الفريق",query:"ابحث عن مدرس أو إداري",
    clear:"مسح البحث",none:"لا توجد نتائج مطابقة",dir:"rtl"},
} as const;

test("UI-T06-04 actual authorized Web Staff visible Clear restores provider results and keeps query focus",async({page,context,browserName})=>{
  test.setTimeout(135_000);
  expect(browserName).toBe(adapter==="ios"?"webkit":"chromium");
  const school=schoolFixtures();
  const observations:unknown[]=[],screenshots:{path:string;sha256:string}[]=[];
  try{
    await school.seed();
    const admin=await school.bearer("admin","admin"),guardian=await school.bearer("guardian-ar","guardian");
    const subjects=["teacher","teacher-other"] as const;
    const queries=subjects.map(principal=>fixtureEmail(school.run,principal));
    const read=async(query:string)=>staffSchema.array().parse((await fixtureApi(school,
      "/school/staff?"+new URLSearchParams({limit:"50",query,directoryRole:"teacher"}),{token:admin,persona:"admin"})).payload.data);
    const baseline=await read("");
    const [first,second]=queries.map(q=>baseline.find(row=>row.workEmail===q||row.membership?.email===q));
    expect(first?.id).toBeTruthy();
    expect(second?.id).toBeTruthy();
    expect(first?.id).not.toBe(second?.id);
    const noMatch="QA no staff matches "+randomUUID().slice(0,8);
    expect(await read(noMatch)).toEqual([]);
    await fixtureApi(school,"/school/staff?limit=50&query=",{token:guardian,persona:"guardian",status:403});
    const prefix=performanceProduction?"__Host-":"";
    await mkdir("qa-artifacts/ui-after",{recursive:true});
    await context.addCookies([{name:prefix+"madrasty-session",value:admin,url:localOrigin,httpOnly:true,
      secure:performanceProduction,sameSite:"Lax"}]);
    let writeAttempts=0;
    await context.route(url=>url.origin===localOrigin&&/^\/api\/v1\/(?:school|staff|admin|invitations)(?:\/|$)/.test(url.pathname),async route=>{
      if(!["GET","HEAD","OPTIONS"].includes(route.request().method())){
        writeAttempts++;
        return route.abort();
      }
      return route.continue();
    });
    for(const locale of ["de","ar"] as const){
      const labels=copy[locale];
      await context.addCookies([{name:"madrasty-ui-locale",value:locale,url:localOrigin,secure:performanceProduction,sameSite:"Lax"}]);
      const allowed=new Set(["",...queries,noMatch]);
      const requests:string[]=[];
      const onRequest=(r:{method:()=>string;url:()=>string})=>{
        const url=new URL(r.url());
        if(url.origin===localOrigin&&url.pathname===path&&r.method()==="GET")
          requests.push(url.searchParams.get("query")??"<missing>");
      };
      page.on("request",onRequest);
      const responseFor=(query:string)=>page.waitForResponse(r=>{
        const url=new URL(r.url());
        return url.origin===localOrigin&&url.pathname===path&&r.request().method()==="GET"&&url.searchParams.get("query")===query;
      });
      const confirm=async(promise:ReturnType<typeof responseFor>,want:typeof baseline)=>{
        const response=await promise;
        expect(response.status()).toBe(200);
        const url=new URL(response.url());
        expect(url.searchParams.get("limit")).toBe("50");
        expect(url.searchParams.has("cursor")).toBe(false);
        expect(staffSchema.array().parse((await response.json()).data)).toEqual(want);
      };
      try{
        const route="/"+locale+"/school/more/assignments";
        const loaded=responseFor("");
        await page.goto(route,{waitUntil:"domcontentloaded"});
        await confirm(loaded,baseline);
        await expect(page.locator("html")).toHaveAttribute("dir",labels.dir);
        await expect(page.locator(".school-shell")).toHaveAttribute("data-platform",adapter);
        await expect(page.locator(".school-shell")).toHaveAttribute("data-persona","admin");
        await expect(page.getByRole("heading",{name:labels.heading,exact:true})).toBeVisible();
        const section=page.locator("section").filter({has:page.getByRole("searchbox",{name:labels.query,exact:true})});
        const input=section.getByRole("searchbox",{name:labels.query,exact:true});
        const clear=section.getByRole("button",{name:labels.clear,exact:true});
        const rowButtons=section.locator("ul > li > button[id^=staff-row-]");
        // The decorative avatar carries its own aria-hidden BDI initial.
        // Match only the real name in each actual, visible Staff result.
        const names=rowButtons.locator(":scope > span:not([aria-hidden=true]) > bdi");
        const confirmRows=async(want:typeof baseline)=>{
          await expect(rowButtons).toHaveCount(want.length);
          await expect(names).toHaveCount(want.length);
          if(want.length)await expect(names).toHaveText(want.map(row=>row.displayName));
        };
        await confirmRows(baseline);
        await expect(clear).toHaveCount(0);
        const initialReadCount=requests.length;
        expect(initialReadCount).toBeGreaterThanOrEqual(1);
        expect(initialReadCount).toBeLessThanOrEqual(2);
        expect(requests.every(q=>q==="")).toBe(true);
        const entries=performanceProduction?await page.evaluate(()=>performance.getEntriesByType("navigation").length):0;
        const enter=async(query:string,want:typeof baseline)=>{
          const pending=responseFor(query);
          await input.selectText();
          await page.keyboard.insertText(query);
          await expect(input).toHaveValue(query);
          await confirm(pending,want); // Must react without Enter or submit.
          await confirmRows(want);
        };
        if(adapter==="web")await input.click();else await input.tap();
        await enter(queries[0]!,[first!]);
        await enter(noMatch,[]);
        await expect(section.getByText(labels.none,{exact:true})).toBeVisible();
        await expect(input).toBeFocused();
        const fieldBox=await input.boundingBox(),clearBox=await clear.boundingBox();
        expect(fieldBox?.height).toBeGreaterThanOrEqual(adapter==="android"?56:48);
        expect(clearBox?.height).toBeGreaterThanOrEqual(adapter==="android"?48:44);
        expect(clearBox?.width).toBeGreaterThanOrEqual(adapter==="android"?48:44);
        const capture=async(tag:string)=>{
          // Search-control crop, not directory identities or selected Staff details.
          const png=await input.locator("..").screenshot({animations:"disabled",timeout:8_000});
          const path="qa-artifacts/ui-after/staff-search-clear-"+adapter+"-"+locale+"-"+tag+".png";
          await writeFile(path,png);
          screenshots.push({path,sha256:createHash("sha256").update(png).digest("hex")});
        };
        await capture("no-match");
        const keyboardReset=responseFor("");
        await page.keyboard.press("Tab");
        await expect(clear).toBeFocused();
        await page.keyboard.press("Enter");
        await confirm(keyboardReset,baseline);
        await confirmRows(baseline);
        await expect(input).toBeFocused();
        await expect(input).toHaveValue("");
        await expect(clear).toHaveCount(0);
        await enter(queries[1]!,[second!]);
        const pointerReset=responseFor("");
        if(adapter==="web")await clear.click();else await clear.tap();
        await confirm(pointerReset,baseline);
        await confirmRows(baseline);
        await expect(input).toBeFocused();
        await expect(input).toHaveValue("");
        await expect(clear).toHaveCount(0);
        await expect(page).toHaveURL(new URL(route,localOrigin).href);
        if(performanceProduction)expect(await page.evaluate(()=>performance.getEntriesByType("navigation").length)).toBe(entries);
        expect(requests.every(q=>allowed.has(q))).toBe(true);
        expect(requests.slice(initialReadCount)).toEqual([queries[0],noMatch,"",queries[1],""]);
        expect(writeAttempts).toBe(0);
        await capture("restored");
        observations.push({locale,initialReadCount,providerReads:5,authorizedListRestored:true,hasTwoDistinctMatches:true,
          noMatch:true,keyboardClear:true,pointerClear:true,retainedFocus:true,existingAutomaticQuery:true,
          fieldHeight:fieldBox!.height,clearWidth:clearBox!.width,clearHeight:clearBox!.height,writeAttempts});
      }finally{page.off("request",onRequest);}
    }
    expect(await read("")).toEqual(baseline);
    await mkdir("qa-artifacts/ui-manifests",{recursive:true});
    await writeFile("qa-artifacts/ui-manifests/staff-search-clear-"+adapter+".json",JSON.stringify({
      caseId:"UI-T06-04",owner:"WF-076",adapter,fixture:"signed-isolated-root-admin-and-two-staff",
      unauthorizedGuardianRejected:true,observations,screenshots,
    }));
  }finally{await school.close();}
});

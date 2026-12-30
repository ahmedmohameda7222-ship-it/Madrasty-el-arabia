import {randomUUID} from "node:crypto";
import {mkdir} from "node:fs/promises";
import {expect,test,type Locator} from "@playwright/test";
import {familyGroupSummary} from "../../packages/contracts/src/school/families";
import {schoolFixtures} from "../fixtures/school";
import {fixtureApi} from "../support/api";
import {browserOptionsFor} from "../support/editor-platform";
import {localOrigin,performanceProduction} from "../support/target";

const adapter=process.env.QA_V3_FAMILY_GROUP_CLEAR_ADAPTER??"android";
const browserOptions=browserOptionsFor(adapter);
test.use({...browserOptions,viewport:adapter==="web"?browserOptions.viewport:{width:320,height:844},serviceWorkers:"block"});

test("UI-T06-04 actual Family Groups debounce includes app-owned Clear and preserves its caller",async({page,context,browserName})=>{
  test.setTimeout(110_000);
  expect(browserName).toBe(adapter==="ios"?"webkit":"chromium");
  const school=schoolFixtures();
  try{
    await school.seed();
    const token=await school.bearer("admin","admin"),auth={token,persona:"admin" as const};
    const names=["QA Suchfamilie "+randomUUID().slice(0,8),"QA ثانية "+randomUUID().slice(0,8)];
    const ids:string[]=[];
    for(const name of names){
      const {payload}=await fixtureApi(school,"/school/families",{
        ...auth,method:"POST",key:randomUUID(),status:201,body:{displayName:name,situation:"separated",
          guardians:[{displayName:"QA Parent",contactEmail:null,contactPhone:null,correspondenceLocale:"de"}],
          children:[{displayName:"QA Child",guardianLinks:[{guardianIndex:0,relationship:"mother",approved:true}]}],
        },
      });
      ids.push(payload.data.familyId);
    }
    const prefix=performanceProduction?"__Host-":"";
    const cookies={url:localOrigin,secure:performanceProduction,sameSite:"Lax" as const};
    const activate=(locator:Locator)=>adapter==="web"?locator.click():locator.tap();
    await mkdir("qa-artifacts/ui-after",{recursive:true});
    for(const entry of [
      {locale:"de",label:"Familie, Kind oder Name suchen",clear:"Suche leeren",dir:"ltr"},
      {locale:"ar",label:"بحث باسم الأسرة أو الطفل أو ولي الأمر",clear:"مسح البحث",dir:"rtl"},
    ]){
      await context.addCookies([
        {...cookies,name:prefix+"madrasty-session",value:token,httpOnly:true},
        {...cookies,name:"madrasty-ui-locale",value:entry.locale},
      ]);
      const query=(url:string)=>new URL(url).searchParams.get("query");
      const path=(url:string)=>new URL(url).pathname==="/api/v1/school/families";
      const wait=(expected:string)=>page.waitForResponse(r=>path(r.url())&&query(r.url())===expected&&r.request().method()==="GET");
      const read=async(requested:ReturnType<typeof wait>)=>{
        const response=await requested;
        expect(response.status()).toBe(200);
        return familyGroupSummary.array().parse((await response.json()).data);
      };
      const requests:{method:string;query:string|null}[]=[];
      const observe=(r:{method:()=>string;url:()=>string})=>{
        if(path(r.url()))requests.push({method:r.method(),query:query(r.url())});
      };
      page.on("request",observe);
      try{
        const first=wait(names[0]!);
        await page.goto(`/${entry.locale}/school/students?${new URLSearchParams({view:"guardians",familyAction:"child",familyQuery:names[0]!})}`);
        expect((await read(first)).map(row=>row.id)).toEqual([ids[0]]);
        await expect(page.locator("html")).toHaveAttribute("dir",entry.dir);
        await expect(page.locator(".school-shell")).toHaveAttribute("data-platform",adapter);
        const workspace=page.locator(".family-directory-list"),input=workspace.getByRole("searchbox",{name:entry.label,exact:true});
        const clear=workspace.getByRole("button",{name:entry.clear,exact:true});
        const row=(name:string)=>workspace.locator(".family-list-row").filter({hasText:name});
        await expect(input).toHaveValue(names[0]!);
        await expect(row(names[0]!)).toBeVisible();
        await expect(row(names[1]!)).toHaveCount(0);
        // Initial mounts can replay the same authorized read in dev. Require
        // every initial attempt to be that exact read, then measure the two
        // user-owned debounced transitions separately.
        expect(requests.length).toBeGreaterThanOrEqual(1);
        expect(requests.length).toBeLessThanOrEqual(2);
        expect(requests).toEqual(requests.map(()=>({method:"GET",query:names[0]})));
        const afterInitial=requests.length;
        const missingName="QA bewusst kein Treffer "+randomUUID().slice(0,8);
        const missing=wait(missingName);
        await input.fill(missingName);
        expect(await read(missing)).toEqual([]);
        await expect(workspace.locator(".family-list-row")).toHaveCount(0);
        await expect.poll(()=>new URL(page.url()).searchParams.get("familyQuery")).toBe(missingName);

        const inputBox=await input.boundingBox(),clearBox=await clear.boundingBox();
        expect(inputBox?.height).toBeGreaterThanOrEqual(adapter==="android"?56:48);
        expect(clearBox?.height).toBeGreaterThanOrEqual(adapter==="android"?48:44);
        expect(clearBox?.width).toBeGreaterThanOrEqual(adapter==="android"?48:44);
        const unfiltered=wait("");
        await activate(clear);
        expect((await read(unfiltered)).map(row=>row.id)).toEqual(expect.arrayContaining(ids));
        await expect(input).toHaveValue("");
        await expect(input).toBeFocused();
        await expect(clear).toHaveCount(0);
        await expect.poll(()=>new URL(page.url()).searchParams.get("familyQuery")).toBeNull();
        const caller=new URL(page.url());
        expect(caller.pathname).toBe(`/${entry.locale}/school/students`);
        expect(caller.searchParams.get("view")).toBe("guardians");
        expect(caller.searchParams.get("familyAction")).toBe("child");
        for(const name of names)await expect(row(name)).toBeVisible();
        await workspace.screenshot({
          path:`qa-artifacts/ui-after/family-group-clear-${adapter}-${entry.locale}.png`,animations:"disabled",timeout:8000,
        });
        expect(requests.slice(afterInitial)).toEqual([missingName,""].map(query=>({method:"GET",query})));
        const secondMissing=wait(missingName);
        await input.fill(missingName);expect(await read(secondMissing)).toEqual([]);
        const recovery=workspace.locator('[data-async-state="filtered-empty"]').getByRole("button");
        await expect(recovery).toBeVisible();
        const secondRestore=wait("");await activate(recovery);
        expect((await read(secondRestore)).map(row=>row.id)).toEqual(expect.arrayContaining(ids));
        await expect(input).toHaveValue("");await expect(input).toBeFocused();
        expect(new URL(page.url()).searchParams.get("familyAction")).toBe("child");
      }finally{page.off("request",observe);}
    }
  }finally{await school.close();}
});

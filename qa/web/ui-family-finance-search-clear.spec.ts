import {randomUUID} from "node:crypto";
import {mkdir} from "node:fs/promises";
import {expect,test,type Locator} from "@playwright/test";
import {financeFamilySummary} from "../../packages/contracts/src/finance/families";
import {schoolFixtures} from "../fixtures/school";
import {schoolClock} from "../fixtures/clock";
import {setUpCalendar} from "../fixtures/calendar";
import {fixtureApi} from "../support/api";
import {browserOptionsFor} from "../support/editor-platform";
import {localOrigin,performanceProduction} from "../support/target";

const adapter=process.env.QA_V3_FAMILY_FINANCE_CLEAR_ADAPTER??"android";
const browserOptions=browserOptionsFor(adapter);
test.use({...browserOptions,viewport:adapter==="web"?browserOptions.viewport:{width:320,height:844},serviceWorkers:"block"});

test("UI-T06-04 actual Family Finance clears draft and committed search without changing period",async({page,context,browserName})=>{
  test.setTimeout(110_000);
  expect(browserName).toBe(adapter==="ios"?"webkit":"chromium");
  const school=schoolFixtures();
  try{
    await school.seed();
    const token=await school.bearer("admin","admin"),auth={token,persona:"admin" as const};
    await setUpCalendar(school,token);
    const period=schoolClock.month;
    const names=["QA Erstfamilie "+randomUUID().slice(0,8),"QA Zweitfamilie "+randomUUID().slice(0,8)];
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
    for(const presentation of [
      {locale:"de",heading:"Familienrechnungen",label:"Familie, Schüler oder Erziehungsberechtigte suchen",find:"Suchen",clear:"Suche leeren",dir:"ltr"},
      {locale:"ar",heading:"فواتير العائلات",label:"بحث باسم العائلة أو الطالب أو ولي الأمر",find:"بحث",clear:"مسح البحث",dir:"rtl"},
    ]){
      await context.addCookies([
        {...cookies,name:prefix+"madrasty-session",value:token,httpOnly:true},
        {...cookies,name:"madrasty-ui-locale",value:presentation.locale},
      ]);
      const q=(url:string)=>new URL(url).searchParams.get("q");
      const path=(url:string)=>new URL(url).pathname==="/api/v1/finance/families";
      const wait=(query:string)=>page.waitForResponse(r=>path(r.url())&&q(r.url())===query&&r.request().method()==="GET");
      const read=async(requested:Promise<Awaited<ReturnType<typeof wait>>>)=>{
        const response=await requested;
        expect(response.status()).toBe(200);
        expect(new URL(response.url()).searchParams.get("period")).toBe(period);
        return financeFamilySummary.array().parse((await response.json()).data);
      };
      const requests:Array<{method:string;period:string|null;query:string|null}>=[];
      const observe=(r:{method:()=>string;url:()=>string})=>{
        if(path(r.url()))requests.push({method:r.method(),period:new URL(r.url()).searchParams.get("period"),query:q(r.url())});
      };
      page.on("request",observe);
      try{
        const first=wait(names[0]!);
        await page.goto(`/${presentation.locale}/school/more/invoices?${new URLSearchParams({period,q:names[0]!})}`);
        expect((await read(first)).map(row=>row.id)).toEqual([ids[0]]);
        await expect(page.locator("html")).toHaveAttribute("dir",presentation.dir);
        await expect(page.locator(".school-shell")).toHaveAttribute("data-platform",adapter);
        const workspace=page.getByRole("heading",{name:presentation.heading,exact:true}).locator("..");
        const input=workspace.getByRole("searchbox",{name:presentation.label,exact:true});
        const find=workspace.getByRole("button",{name:presentation.find,exact:true});
        const clear=workspace.getByRole("button",{name:presentation.clear,exact:true});
        const match=(index:number)=>workspace.locator('a[id="family-finance-row-'+ids[index]+'"]');
        const assertMatch=async(index:number)=>{
          const row=match(index);
          await expect(row).toBeVisible();
          await expect(row.locator("strong bdi").first()).toHaveText(names[index]!);
          await expect(row).toHaveAccessibleName(new RegExp("^"+names[index]+" "));
          const href=new URL((await row.getAttribute("href"))!,localOrigin);
          expect(href.searchParams.get("family")).toBe(ids[index]);
          expect(href.searchParams.get("period")).toBe(period);
        };
        await expect(input).toHaveValue(names[0]!);
        await assertMatch(0);
        await expect(match(1)).toHaveCount(0);

        await input.fill(names[1]!);
        await assertMatch(0);
        expect(q(page.url())).toBe(names[0]);
        const second=wait(names[1]!);
        await activate(find);
        expect((await read(second)).map(row=>row.id)).toEqual([ids[1]]);
        await expect.poll(()=>q(page.url())).toBe(names[1]);
        await assertMatch(1);
        await expect(match(0)).toHaveCount(0);

        // A new draft is not submitted. Clear removes the draft AND the
        // earlier committed query, while restoring keyboard focus.
        await input.fill("QA noch nicht gesendet "+randomUUID().slice(0,8));
        await assertMatch(1);
        expect(q(page.url())).toBe(names[1]);
        const inputBox=await input.boundingBox(),clearBox=await clear.boundingBox();
        expect(inputBox?.height).toBeGreaterThanOrEqual(adapter==="android"?56:48);
        expect(clearBox?.height).toBeGreaterThanOrEqual(adapter==="android"?48:44);
        expect(clearBox?.width).toBeGreaterThanOrEqual(adapter==="android"?48:44);
        const unfiltered=wait("");
        await activate(clear);
        expect((await read(unfiltered)).map(row=>row.id)).toEqual(expect.arrayContaining(ids));
        await expect(input).toBeFocused();
        await expect(input).toHaveValue("");
        await expect(clear).toHaveCount(0);
        await expect.poll(()=>q(page.url())).toBeNull();
        expect(new URL(page.url()).searchParams.get("period")).toBe(period);
        for(const index of names.keys())await assertMatch(index);
        // A has locator is evaluated from the candidate form; scope it to the
        // field itself rather than re-entering the workspace heading.
        await workspace.locator("form").filter({has:page.getByRole("searchbox",{name:presentation.label,exact:true})}).screenshot({
          path:`qa-artifacts/ui-after/family-finance-clear-${adapter}-${presentation.locale}.png`,animations:"disabled",
        });
        expect(requests).toEqual([names[0],names[1],""].map(query=>({method:"GET",period,query})));
      }finally{page.off("request",observe);}
    }
  }finally{await school.close();}
});

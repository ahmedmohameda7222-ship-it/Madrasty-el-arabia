import {mkdir,writeFile} from "node:fs/promises";
import {expect,test} from "@playwright/test";
import {setUpCalendar} from "../fixtures/calendar";
import {schoolFixtures} from "../fixtures/school";
import {fixtureApi} from "../support/api";
import {browserOptionsFor} from "../support/editor-platform";
import {localOrigin,performanceProduction} from "../support/target";

const adapter=process.env.QA_V3_CLEAN_TAB_CONTEXT_ADAPTER??"android";
const options=browserOptionsFor(adapter);
test.use({...options,viewport:adapter==="web"?{width:1280,height:720}:options.viewport,serviceWorkers:"block"});

test("UI-T04-02 actual Guardian cross-tab return keeps the authorized Kinder anchor and filtered Attendance detail",async({page,context,browserName})=>{
  test.setTimeout(110_000);
  expect(browserName).toBe(adapter==="ios"?"webkit":"chromium");
  const school=schoolFixtures();
  const writes:string[]=[];
  try{
    const ids=await school.seed();
    await setUpCalendar(school,await school.bearer("admin","admin"));
    const token=await school.bearer("guardian-ar","guardian");
    const authorized=async()=>{
      const {payload}=await fixtureApi(school,"/me/children?limit=100",{token,persona:"guardian"});
      return payload.data as {id:string;displayName:string;studentNumber:string}[];
    };
    const children=await authorized();
    expect(children.map(child=>child.id).sort()).toEqual([ids.ahmed,ids.omar].sort());
    await context.addCookies([{name:performanceProduction?"__Host-madrasty-session":"madrasty-session",value:token,
      url:localOrigin,httpOnly:true,secure:performanceProduction,sameSite:"Lax"}]);
    // Route and fixture setup above is real. Reject and record unexpected browser
    // writes to keep the shared cohort fixture immutable for independent cases.
    await context.route(url=>url.origin===localOrigin&&url.pathname.startsWith("/api/v1/"),async route=>{
      const request=route.request();
      if(["GET","HEAD","OPTIONS"].includes(request.method()))return route.continue();
      writes.push(request.method()+" "+new URL(request.url()).pathname);
      return route.abort();
    });
    const main=page.locator("#school-content"),shell=page.locator(".school-shell"),nav=page.locator("nav.school-nav");
    const kinder=nav.getByRole("link",{name:"Kinder",exact:true}),start=nav.getByRole("link",{name:"Start",exact:true});
    const tap=async(target:typeof kinder)=>{if(adapter==="web")await target.click();else await target.tap();};
    const selectTab=async(tab:typeof kinder)=>{await tap(tab);await expect(tab).toHaveAttribute("aria-current","page");};
    const home=async()=>{
      await selectTab(start);
      await expect(page).toHaveURL(url=>url.pathname==="/de/school/home");
      await expect(main.locator('.role-hero[data-persona="guardian"]')).toBeVisible();
      await expect(kinder).not.toHaveAttribute("aria-current","page");
    };
    const assertAdapter=async()=>{
      await expect(shell).toHaveAttribute("data-platform",adapter);
      await expect(shell).toHaveAttribute("data-persona","guardian");
    };
    await page.goto("/de/school/children");
    await assertAdapter();
    await expect(kinder).toHaveAttribute("aria-current","page");
    const identity=main.locator(".guardian-child-identity");
    await expect(identity).toBeVisible();
    // Fixture UUID order can pick either initial learner. Use actual rendered number.
    const number=identity.locator("p").first();
    const numberText=await number.textContent();
    const defaultChild=children.find(child=>numberText?.includes(child.studentNumber));
    expect(defaultChild,"the initial Kinder identity must be one authorized child").toBeTruthy();
    const selected=children.find(child=>child.id!==defaultChild?.id)!;
    await tap(main.locator(".guardian-child-trigger"));
    const choice=main.locator(".guardian-child-choice").filter({hasText:selected.displayName});
    await expect(choice).toHaveAttribute("aria-pressed","false");
    await tap(choice);
    await expect(number).toContainText(selected.studentNumber);
    await expect(page).toHaveURL(url=>url.pathname==="/de/school/children"&&url.searchParams.get("child")===selected.id);
    await mkdir("qa-artifacts/ui-after",{recursive:true});
    let measured:{beforeScroll:number;afterScrollDelta:number;afterRowDelta:number;focusRestoredNaturally:boolean}|undefined;
    let retained:{detailRouteRetained:boolean;committedFilterRetained:boolean}|undefined;

    await test.step("Kinder root: restore the authorized child, actual scroll anchor and natural focused ID after Start",async()=>{
      const attendance=main.locator("#child-action-attendance");
      const preceding=main.locator("#child-action-news");
      const anchor=main.locator("#child-action-calendar");
      await expect(attendance).toHaveAttribute("href",new RegExp(`/children/${selected.id}/attendance\\?`));
      // Establish actual scroll and focus before leaving. Never focus or scroll on return.
      await preceding.scrollIntoViewIfNeeded();
      await preceding.focus();
      await page.keyboard.press("Tab");
      await expect(anchor).toBeFocused();
      const geometry=()=>anchor.evaluate(node=>{
        const area=node.closest("main")!;
        return {top:area.scrollTop,rowTop:node.getBoundingClientRect().top-area.getBoundingClientRect().top};
      });
      const before=await geometry();
      expect(before.top,"nonzero shell scroll before a clean tab change").toBeGreaterThan(35);
      await expect(anchor).toBeInViewport();
      await home();
      await selectTab(kinder);
      await assertAdapter();
      await expect(page).toHaveURL(url=>url.pathname==="/de/school/children"&&url.searchParams.get("child")===selected.id);
      await expect(number).toContainText(selected.studentNumber);
      await expect(anchor).toBeFocused();
      await expect.poll(async()=>{
        const after=await geometry();
        return Math.max(Math.abs(after.top-before.top),Math.abs(after.rowTop-before.rowTop));
      },"both the shell scroll and the same row's position return without user correction").toBeLessThanOrEqual(2);
      await expect(anchor).toBeInViewport();
      const settled=await geometry();
      measured={beforeScroll:before.top,afterScrollDelta:Math.abs(settled.top-before.top),
        afterRowDelta:Math.abs(settled.rowTop-before.rowTop),focusRestoredNaturally:await anchor.evaluate(node=>node===document.activeElement)};
      await page.screenshot({path:`qa-artifacts/ui-after/clean-tab-context-${adapter}-kinder.png`,animations:"disabled"});
    });

    await test.step("Kinder-owned Attendance Browse: restore exact authorized detail and committed date filter after Start",async()=>{
      await tap(main.locator("#child-action-attendance"));
      const path=`/de/school/children/${selected.id}/attendance`;
      await expect(page).toHaveURL(url=>url.pathname===path);
      await expect(kinder).toHaveAttribute("aria-current","page");
      await expect(shell).toHaveAttribute("data-screen-mode","browse");
      const scope=main.locator(".guardian-inline-scope bdi").first();
      await expect(scope).toHaveText(selected.displayName);
      await expect(main.locator(".guardian-attendance-history")).toBeVisible();
      const period=main.getByRole("combobox",{name:"Zeitraum",exact:true});
      const date=main.getByLabel("Ab Datum",{exact:true});
      await period.selectOption("custom");
      const from="2026-01-01";
      await date.fill(from);
      await expect(page).toHaveURL(url=>url.pathname===path&&url.searchParams.get("period")==="custom"&&url.searchParams.get("from")===from);
      await expect(main.locator(".guardian-attendance-history")).toBeVisible();
      const exact=page.url();
      await home();
      await selectTab(kinder);
      await expect(page).toHaveURL(exact);
      await assertAdapter();
      await expect(scope).toHaveText(selected.displayName);
      await expect(main.getByRole("heading",{name:"Anwesenheitsverlauf",exact:true})).toBeVisible();
      await expect(period).toHaveValue("custom");
      await expect(date).toHaveValue(from);
      await expect(main.locator(".guardian-attendance-history")).toBeVisible();
      retained={detailRouteRetained:page.url()===exact,
        committedFilterRetained:await period.inputValue()==="custom"&&await date.inputValue()===from};
      await page.screenshot({path:`qa-artifacts/ui-after/clean-tab-context-${adapter}-attendance.png`,animations:"disabled"});
    });
    const stillAuthorized=await authorized();
    expect(stillAuthorized).toEqual(children);
    if(!measured||!retained)throw new Error("Missing required clean-context observations");
    // Omit account/child IDs, complete URLs, cookies, or names.
    await mkdir("qa-artifacts/ui-manifests",{recursive:true});
    await writeFile(`qa-artifacts/ui-manifests/clean-tab-context-${adapter}.json`,JSON.stringify({
      caseId:"UI-T04-02",fixture:"isolated-two-scope-guardian",profile:adapter,...measured,...retained,
      scopeCount:stillAuthorized.length,sameAuthorizedScope:stillAuthorized.some(child=>child.id===selected.id),
      writeCount:writes.length,
    }));
  }finally{
    try{expect(writes,"no same-origin domain write during clean tab restoration").toEqual([]);}
    finally{await school.close();}
  }
});

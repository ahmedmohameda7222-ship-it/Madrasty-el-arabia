import {randomUUID} from "node:crypto";
import {mkdirSync} from "node:fs";
import {expect,test,type Response} from "@playwright/test";
import {directoryEntrySchema} from "../../packages/contracts/src/account";
import {threadReceipt,threadSummary} from "../../packages/contracts/src/comms/threads";
import {schoolFixtures} from "../fixtures/school";
import {setUpCalendar} from "../fixtures/calendar";
import {fixtureApi} from "../support/api";
import {browserOptionsFor} from "../support/editor-platform";
import {localOrigin,performanceProduction} from "../support/target";

const adapter=process.env.QA_V3_INBOX_SEARCH_CLEAR_ADAPTER??"android";
test.use({...browserOptionsFor(adapter),serviceWorkers:"block"});

// The generic historical core test already verifies no-match query echo,
// click-to-clear focus, and retyping. Here the actual profile, enabled target
// geometry and populated, scoped backend result restoration are the new proof.
test("UI-T06-04 populated Inbox Clear restores authorized results and focus on the real adapter",async({page,context,browserName})=>{
  test.setTimeout(85_000);
  expect(browserName).toBe(adapter==="ios"?"webkit":"chromium");
  const school=schoolFixtures();
  try{
    await school.seed();
    const admin=await school.bearer("admin","admin");
    await setUpCalendar(school,admin);
    const token=await school.bearer("guardian-de","guardian");
    const auth={token,persona:"guardian" as const};
    const directory=directoryEntrySchema.array().parse((await fixtureApi(school,"/directory?limit=100",auth)).payload.data);
    const office=directory.find(item=>item.target.kind==="office");
    const teacher=directory.find(item=>item.target.kind==="person"&&item.displayName==="يوسف عبد الرحمن محمود");
    expect(office,"existing guardian fixture must have an authorized office").toBeTruthy();
    expect(teacher,"existing guardian fixture must have its assigned teacher").toBeTruthy();
    const marker=randomUUID().slice(0,8),query="QA Suchtreffer "+marker,alternate="QA Zweite Unterhaltung "+marker;
    const seed=async(target:NonNullable<typeof office>["target"],body:string,tag:string)=>{
      const {threadId}=threadReceipt.parse((await fixtureApi(school,"/threads",{
        ...auth,method:"POST",key:school.run+".inbox-search-"+tag,body:{target},status:[200,201],
      })).payload.data);
      const clientMessageId=randomUUID();
      await fixtureApi(school,"/threads/"+threadId+"/messages",{
        ...auth,method:"POST",key:clientMessageId,body:{clientMessageId,body},status:201,
      });
      return threadId;
    };
    const matchId=await seed(office!.target,query,"office");
    const otherId=await seed(teacher!.target,alternate,"teacher");
    expect(matchId).not.toBe(otherId);

    await context.addCookies([{
      name:performanceProduction?"__Host-madrasty-session":"madrasty-session",value:token,
      url:localOrigin,httpOnly:true,secure:performanceProduction,sameSite:"Lax",
    },{name:"madrasty-ui-locale",value:"de",url:localOrigin}]);
    const mutations:string[]=[];
    await context.route(url=>url.origin===localOrigin&&/^\/api\/v1\/threads(?:\/|$)/.test(url.pathname),async route=>{
      const request=route.request(),method=request.method();
      if(method!=="GET"&&method!=="HEAD"){
        mutations.push(method+" "+new URL(request.url()).pathname);
        await route.abort();
      }else await route.continue();
    });
    const read=(term:string|null)=>page.waitForResponse((response:Response)=>{
      const u=new URL(response.url());
      return u.origin===localOrigin&&u.pathname==="/api/v1/threads"&&
        u.searchParams.get("includeEmpty")==="false"&&u.searchParams.get("q")===term&&response.request().method()==="GET";
    });
    const ids=async(response:Response)=>{
      expect(response.ok()).toBe(true);
      return threadSummary.array().parse((await response.json()).data).map(row=>row.id);
    };
    const initial=read(null);
    const response=await page.goto("/de/school/messages");
    expect(response?.status()).toBe(200);
    const initialIds=await ids(await initial);
    expect(initialIds).toEqual(expect.arrayContaining([matchId,otherId]));
    const shell=page.locator(".school-shell");
    await expect(shell).toHaveAttribute("data-platform",adapter);
    const inbox=page.locator(".inbox-panel"),input=inbox.getByRole("searchbox");
    const clear=inbox.getByRole("button",{name:"Suche leeren",exact:true});
    const hit=inbox.getByText(query,{exact:true}),other=inbox.getByText(alternate,{exact:true});
    await expect(input).toBeEditable();
    await expect(hit).toBeVisible();
    await expect(other).toBeVisible();
    const origin=await page.evaluate(()=>performance.timeOrigin);
    const navs:string[]=[];
    page.on("request",request=>{
      if(request.isNavigationRequest()&&request.frame()===page.mainFrame())navs.push(new URL(request.url()).pathname);
    });

    const matching=read(query);
    await input.fill(query);
    await expect(page).toHaveURL(url=>url.searchParams.get("q")===query);
    expect(await ids(await matching)).toEqual([matchId]);
    await expect(hit).toBeVisible();
    await expect(other).toHaveCount(0);

    const noMatch="QA Ohne Treffer "+marker;
    const none=read(noMatch);
    await input.fill(noMatch);
    await expect(page).toHaveURL(url=>url.searchParams.get("q")===noMatch);
    expect(await ids(await none)).toEqual([]);
    await expect(inbox.locator('[data-async-state="empty"],[data-async-state="filtered-empty"]')).toBeVisible();
    await expect(hit).toHaveCount(0);
    await expect(other).toHaveCount(0);
    await expect(clear).toBeVisible();
    const [fieldBox,clearBox]=await Promise.all([input.boundingBox(),clear.boundingBox()]);
    expect(fieldBox!.height).toBeGreaterThanOrEqual(adapter==="android"?56:48);
    const minTarget=adapter==="android"?48:44;
    expect(clearBox!.width).toBeGreaterThanOrEqual(minTarget);
    expect(clearBox!.height).toBeGreaterThanOrEqual(minTarget);
    mkdirSync("qa-artifacts/ui-after",{recursive:true});
    const capture=(stage:string)=>inbox.screenshot({
      path:"qa-artifacts/ui-after/inbox-search-clear-"+adapter+"-"+stage+".png",animations:"disabled",
    });
    await capture("no-match");

    const cleared=read(null);
    if(adapter==="web")await clear.click();
    else await clear.tap();
    await expect(input).toHaveValue("");
    await expect(input).toBeFocused();
    await expect(clear).toHaveCount(0);
    await expect(page).toHaveURL(url=>!url.searchParams.has("q"));
    expect(await ids(await cleared)).toEqual(initialIds);
    await expect(hit).toBeVisible();
    await expect(other).toBeVisible();
    await capture("restored");

    const typed=read(alternate);
    await page.keyboard.type(alternate);
    await expect(input).toHaveValue(alternate);
    await expect(input).toBeFocused();
    await expect(page).toHaveURL(url=>url.searchParams.get("q")===alternate);
    expect(await ids(await typed)).toEqual([otherId]);
    await expect(other).toBeVisible();
    await expect(hit).toHaveCount(0);
    expect(await page.evaluate(()=>performance.timeOrigin)).toBe(origin);
    expect(navs).toEqual([]);
    expect(mutations).toEqual([]);
  }finally{await school.close();}
});

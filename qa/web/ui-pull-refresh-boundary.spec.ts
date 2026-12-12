import { mkdir,writeFile } from "node:fs/promises";
import { expect,test } from "@playwright/test";
import { schoolFixtures } from "../fixtures/school";
import { browserOptionsFor } from "../support/editor-platform";
import { localOrigin, performanceProduction } from "../support/target";

const profile=process.env.QA_V3_PULL_BOUNDARY_PROFILE;
if(profile!==undefined&&profile!=="ios"&&profile!=="android")throw Error("Unexpected compact pull boundary profile");
test.use({...browserOptionsFor(profile??"ios"),serviceWorkers:"block"});

test("UI-T08-10 inbox caps live pull, retreats just below arm and suppresses a pending duplicate",async({page,context},info)=>{
  test.setTimeout(60_000);
  const school=schoolFixtures();
  const snapshotDir="qa-artifacts/ui-after";
  const timeline:Array<{stage:string;ms:number;offset:number;reads:number}>=[];
  let release:()=>void=()=>{};
  try{
    await school.seed();
    const token=await school.bearer("guardian-de","guardian");
    await context.addCookies([{name:performanceProduction?"__Host-madrasty-session":"madrasty-session",value:token,url:localOrigin,httpOnly:true,secure:performanceProduction,sameSite:"Lax"}]);
    const read=(r:{url():string;request():{method():string}})=>
      new URL(r.url()).pathname==="/api/v1/threads"&&r.request().method()==="GET";
    const first=page.waitForResponse(r=>read(r)&&r.ok());
    await page.goto("/de/school/messages");
    await (await first).finished();
    if(profile)await expect(page.locator(".school-shell")).toHaveAttribute("data-platform",profile);
    const inbox=page.locator(".inbox-panel"),search=inbox.getByRole("searchbox");
    const content=inbox.locator("ul.group-list").or(inbox.getByText("Keine Unterhaltungen hier. Öffnen Sie das Kontaktverzeichnis, um eine zu beginnen.",{exact:true}));
    await expect(content).toBeVisible();
    await expect(search).toBeEnabled();
    const original=await content.innerText();
    // The shared PullToRefresh places its status alongside the Inbox card,
    // not inside the card. Bind it to the real gesture owner.
    const surface=page.locator(".pull-refresh-surface").filter({has:inbox});
    await expect(surface).toHaveCount(1);
    const indicator=surface.getByRole("status",{name:"Aktualisieren"});
    let reads=0;
    page.on("request",r=>{if(r.method()==="GET"&&new URL(r.url()).pathname==="/api/v1/threads")reads++;});

    const touch=(type:"start"|"move"|"end"|"cancel",raw=0)=>inbox.evaluate((element,{type,raw})=>{
      const y=170+raw,x=110;
      // Use the real app's touch event listener in both browser engines.
      // WebKit's desktop port may not construct a Touch object; it still
      // processes the normal event and paints real frame/indicator geometry.
      const point={identifier:1,target:element,clientX:x,clientY:y};
      const event=new Event("touch"+type,{bubbles:true,cancelable:true});
      Object.defineProperties(event,{touches:{value:type==="end"||type==="cancel"?[]:[point]},changedTouches:{value:[point]}});
      element.dispatchEvent(event);
    },{type,raw});
    async function visual(stage:string,offset:number){
      await expect(indicator).toHaveAttribute("style",new RegExp("translateY\\("+String(offset-28).replace(".","\\.")+"px\\)"));
      const sample=await indicator.evaluate(node=>({ms:performance.now(),offset:new DOMMatrixReadOnly(getComputedStyle(node).transform).m42+28}));
      expect(sample.offset).toBeCloseTo(offset,1);
      timeline.push({stage,...sample,reads});
    }
    await touch("start");
    await touch("move",240);
    await visual("raw-240",120);
    await touch("move",360);
    await visual("raw-360-still-capped",120);
    await mkdir(snapshotDir,{recursive:true});
    await page.screenshot({path:snapshotDir+"/pull-boundary-"+info.project.name+"-capped.png",animations:"disabled"});
    await touch("move",144);
    await visual("raw-144-armed",72);
    await touch("move",143);
    await visual("raw-143-after-retreat",71.5);
    await touch("end",143);
    await expect(indicator).toHaveCount(0);
    expect(reads).toBe(0);

    await search.focus();
    await expect(search).toBeFocused();
    await touch("start");
    await touch("move",240);
    await expect(indicator).toHaveCount(0);
    await touch("end",240);
    await expect(search).toBeFocused();
    expect(reads).toBe(0);
    await search.blur();

    const held=new Promise<void>(resolve=>{release=resolve});
    await page.route(/\/api\/v1\/threads(?:\?|$)/,async route=>{
      if(route.request().method()!=="GET")return route.continue();
      await held;
      await route.continue();
    });
    const response=page.waitForResponse(r=>read(r)&&r.ok());
    await touch("start");
    await touch("move",144);
    await visual("exact-commit-before-release",72);
    await touch("end",144);
    await expect(indicator.locator("[data-spinning]")).toHaveAttribute("data-spinning","true");
    await expect(content).toBeVisible();
    expect(await content.innerText()).toBe(original);
    await expect.poll(()=>reads).toBe(1);
    await touch("start");
    await touch("move",300);
    await touch("end",300);
    await expect(indicator.locator("[data-spinning]")).toHaveAttribute("data-spinning","true");
    expect(reads).toBe(1);
    release();
    await (await response).finished();
    await expect(indicator).toHaveCount(0);
    expect(reads).toBe(1);
    expect(await content.innerText()).toBe(original);
  }finally{
    release();
    try{
      // The workflow archives ui-manifests on passing runs. A transient
      // reporter attachment alone was not present in the successful ZIPs.
      const evidenceDir="qa-artifacts/ui-manifests";
      await mkdir(evidenceDir,{recursive:true});
      await writeFile(evidenceDir+"/pull-boundary-"+info.project.name+".json",JSON.stringify(timeline));
    }finally{await school.close();}
  }
});

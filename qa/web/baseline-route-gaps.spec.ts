import {mkdirSync,writeFileSync} from "node:fs";
import {expect,test} from "@playwright/test";
import {schoolFixtures,type Principal,type Persona} from "../fixtures/school";
import {localOrigin} from "../support/target";

const out="qa-artifacts/route-denial-findings";
const cases:[Principal,Persona,string][]=[
  ["admin-two","admin","staff/access"],
  ["teacher","teacher","school/more/attendance"],
  ["teacher-other","teacher","school/more/attendance"],
  ["substitute","teacher","school/more/attendance"]
];
// Independently timed, persisted diagnostics. No calendar fixture or bulk menu expansion is needed
// for these authorization decisions. Keep failed observations separate from accepted page evidence.
for(const [principal,persona,route] of cases)for(const locale of ["ar","de"] as const){
  test("permission diagnostic "+principal+" "+locale,async({browser})=>{
    test.setTimeout(150000);
    const school=schoolFixtures();
    mkdirSync(out,{recursive:true});
    const base=out+"/"+principal+"-"+locale;
    const record:Record<string,unknown>={principal,persona,locale,route,state:"unclassified"};
    function checkpoint(stage:string){record.stage=stage;writeFileSync(base+".json",JSON.stringify(record,null,2));console.log("[denial]",principal,locale,stage)}
    checkpoint("seed-start");
    try {
      await school.seed();
      checkpoint("fixture-seeded");
      const token=await school.bearer(principal,persona);
      checkpoint("session-bound");
      const context=await browser.newContext({baseURL:localOrigin,viewport:{width:390,height:844},locale:locale==="ar"?"ar-EG":"de-DE"});
      try {
        await context.addCookies([{name:"madrasty-session",value:token,url:localOrigin,httpOnly:true,sameSite:"Lax"}]);
        const page=await context.newPage();
        page.setDefaultTimeout(10000);page.setDefaultNavigationTimeout(25000);
        const menu=await page.goto("/"+locale+"/school/more",{waitUntil:"domcontentloaded"});
        record.menuStatus=menu?.status();
        checkpoint("menu-document");
        await expect(page.locator(".more-index")).toBeVisible({timeout:20000});
        const link=page.locator('.more-index a[href="/'+locale+'/'+route+'"]').first();
        record.advertised=await link.count()>0;
        checkpoint("menu-link-discovered");
        if(record.advertised){
          // Open only the native disclosure ancestors of the matching link; do not click unrelated links.
          await link.evaluate(el=>{let parent=el.parentElement;while(parent){if(parent instanceof HTMLDetailsElement)parent.open=true;parent=parent.parentElement;}});
          await link.scrollIntoViewIfNeeded({timeout:10000});
          // MoreGroup restores saved disclosure state in a client layout effect. A server-rendered link can be re-hidden during hydration.
          await expect.poll(async()=>{await link.evaluate(el=>{let parent=el.parentElement;while(parent){if(parent instanceof HTMLDetailsElement)parent.open=true;parent=parent.parentElement;}});return link.isVisible();},{timeout:10000}).toBe(true);
          record.visible=await link.isVisible();
          await page.screenshot({path:base+"-visible-menu.png",animations:"disabled",timeout:10000});
          record.menu=base+"-visible-menu.png";
        }
        checkpoint("menu-captured");
        const response=await page.goto("/"+locale+"/"+route,{waitUntil:"domcontentloaded"});
        record.documentStatus=response?.status();
        record.finalPath=new URL(page.url()).pathname;
        checkpoint("destination-document");
        const marker=()=>page.evaluate(()=>{
          const html=document.documentElement;
          const source=Array.from(document.scripts).map(s=>s.textContent??"").join(" ");
          return {language:html.lang,notFound404:source.includes("NEXT_HTTP_ERROR_FALLBACK;404")||source.includes("NEXT_NOT_FOUND"),forbidden403:source.includes("NEXT_HTTP_ERROR_FALLBACK;403"),notFoundHeading:Array.from(document.querySelectorAll("h1")).some(h=>h.textContent?.trim()==="404"),forbiddenSurface:!!document.querySelector('[data-async-state="forbidden"]')};
        });
        if(![403,404].includes(Number(record.documentStatus))){
          await expect.poll(async()=>{const m=await marker();return m.notFound404||m.forbidden403||m.notFoundHeading||m.forbiddenSurface;},{timeout:12000}).toBe(true).catch(()=>{});
        }
        const m=await marker();record.destinationMarkers=m;
        const denied=[403,404].includes(Number(record.documentStatus))||m.notFound404||m.forbidden403||m.notFoundHeading||m.forbiddenSurface;
        record.state=denied?"permission-denial":"unclassified";
        checkpoint("destination-classified");
        await page.screenshot({path:base+"-destination.png",animations:"disabled",timeout:10000});
        record.screen=base+"-destination.png";
        checkpoint("destination-captured");
        expect(record.advertised,"Menu must actually advertise the destination").toBe(true);
        expect(record.visible,"Menu link must be visible").toBe(true);
        expect(denied,"Destination denial requires independent HTTP or rendered error evidence").toBe(true);
        checkpoint("verified");
      }finally{await context.close().catch(()=>{});}
    }catch(error){record.error=String(error).slice(0,2000);checkpoint("failed");throw error;}
    finally{await school.close();}
  });
}

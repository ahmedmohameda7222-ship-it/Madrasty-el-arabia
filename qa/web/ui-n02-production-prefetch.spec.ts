import {mkdir,writeFile} from "node:fs/promises";
import {expect,test,type Request} from "@playwright/test";
import {schoolFixtures} from "../fixtures/school";
import {browserOptionsFor} from "../support/editor-platform";
import {localOrigin,performanceProduction} from "../support/target";

const source="/de/school/home",target="/de/school/messages";
const targetRequest=(request:Request)=>{
 const url=new URL(request.url());
 return url.origin===localOrigin&&url.pathname===target;
};
const prefetch=(request:Request)=>{
 const h=request.headers();
 return targetRequest(request)&&request.method()==="GET"&&h.rsc==="1"&&
  (["1","2","3"].includes(h["next-router-prefetch"]??"")||!!h["next-router-segment-prefetch"]);
};

test.use({...browserOptionsFor("android"),serviceWorkers:"block"});
test("N02 signed compact production SchoolLink preserves real prefetch, held feedback and browser history",async({page,context,browserName})=>{
 test.skip(!performanceProduction,"Needs compiled local next build/start over the isolated trusted HTTPS fixture");
 expect(localOrigin).toBe("https://127.0.0.1:4301");
 expect(browserName).toBe("chromium");
 test.setTimeout(110_000);
 const school=schoolFixtures();
 const latch=Promise.withResolvers<void>();
 const evidence=new Set<string>();
 let targetDocuments=0,writes=0,held=false,released=false;
 try{
  await school.seed();
  const token=await school.bearer("teacher","teacher");
  await context.addCookies([
   {name:"__Host-madrasty-session",value:token,url:localOrigin,secure:true,httpOnly:true,sameSite:"Lax"},
   {name:"madrasty-ui-locale",value:"de",url:localOrigin,secure:true},
  ]);
  const openSource=async(p:typeof page)=>{
   const response=await p.goto(source,{waitUntil:"domcontentloaded"});
   expect(response?.status()).toBe(200);
   expect(await p.evaluate(()=>window.isSecureContext)).toBe(true);
   await expect(p.locator("html")).toHaveAttribute("lang","de");
   const shell=p.locator(".school-shell");
   await expect(shell).toHaveAttribute("data-platform","android");
   await expect(shell).toHaveAttribute("data-persona","teacher");
   const link=p.locator(".school-nav").getByRole("link",{name:"Kontakt",exact:true});
   await expect(link).toHaveCount(1);
   await expect(link).toHaveAttribute("href",target);
   await expect(link).toBeInViewport();
  };
  context.on("request",request=>{
   const url=new URL(request.url());
   if(url.origin===localOrigin&&url.pathname.startsWith("/api/v1/")&&
    !["GET","HEAD","OPTIONS"].includes(request.method()))writes++;
  });
  // Unmodified network and no click: prove the framework's default real
  // request and 200 RSC response before any user activation on this page.
  const positive=page.waitForResponse(response=>prefetch(response.request())&&response.status()===200&&
   (response.headers()["content-type"]??"").includes("text/x-component"),{timeout:30_000});
  void positive.catch(()=>undefined);
  await openSource(page);
  await positive;
  await expect(page).toHaveURL(new URL(source,localOrigin).href);
  expect(writes).toBe(0);
  evidence.add("production-framework-prefetch-before-touch");
  await page.close();

  // Independent page/Next router cache: withhold the eligible destination
  // before the same actual activation. Avoid falsely requiring a cached warm
  // transition to exhibit loading or requiring an in-flight prefetch not to cancel.
  const pending=await context.newPage();
  pending.on("request",request=>{
   if(targetRequest(request)&&request.isNavigationRequest())targetDocuments++;
  });
  await pending.route(url=>url.origin===localOrigin&&(url.pathname===target||url.pathname.startsWith("/api/v1/")),async route=>{
   const request=route.request();
   if(!["GET","HEAD","OPTIONS"].includes(request.method())){
    await route.abort("failed");return;
   }
   if(targetRequest(request)&&!released){
    held=true;
    await latch.promise;
   }
   await route.continue().catch(error=>{
    if(!/abort|intercept|handled/i.test(String(error)))throw error;
   });
  });
  await openSource(pending);
  const shell=pending.locator(".school-shell");
  const link=pending.locator(".school-nav").getByRole("link",{name:"Kontakt",exact:true});
  await expect.poll(()=>held,{message:"real destination transport withheld",timeout:20_000}).toBe(true);
  await expect(pending).toHaveURL(new URL(source,localOrigin).href);
  const oldHistoryLength=await pending.evaluate(()=>history.length);
  const touch=link.tap();
  // Wait on the browser while its original request is withheld. Do not rely
  // on a delayed artificial indicator or a ready-page capture as proof.
  void touch.catch(()=>undefined);
  await expect.poll(async()=>await link.locator(".school-link-pending").isVisible()||
   await pending.locator(".school-route-loading[aria-busy=true]").isVisible(),{
    message:"existing scoped link indicator or authenticated route fallback must paint before release",
   }).toBe(true);
  expect(released).toBe(false);
  await expect(pending.getByRole("heading",{name:"Kontakt",exact:true})).toHaveCount(0);
  expect(writes).toBe(0);
  evidence.add("scoped-feedback-before-target-release");
  released=true;latch.resolve();
  await touch;
  await expect(pending).toHaveURL(new URL(target,localOrigin).href);
  await expect(pending.getByRole("heading",{name:"Kontakt",exact:true})).toBeVisible();
  await expect(shell).toHaveAttribute("data-persona","teacher");
  await expect(link).toHaveAttribute("aria-current","page");
  await expect(link.locator(".school-link-pending")).toHaveCount(0);
  expect(await pending.evaluate(()=>history.length)).toBe(oldHistoryLength+1);
  expect(targetDocuments).toBe(0);
  await pending.goBack({waitUntil:"domcontentloaded"});
  await expect(pending).toHaveURL(new URL(source,localOrigin).href);
  await pending.goForward({waitUntil:"domcontentloaded"});
  await expect(pending).toHaveURL(new URL(target,localOrigin).href);
  await expect(pending.getByRole("heading",{name:"Kontakt",exact:true})).toBeVisible();
  await expect(shell).toHaveAttribute("data-persona","teacher");
  expect(writes).toBe(0);
  evidence.add("exact-app-router-href-back-forward");
  await mkdir("qa-artifacts/ui-manifests",{recursive:true});
  await writeFile("qa-artifacts/ui-manifests/n02-production-prefetch-wa.json",JSON.stringify({
   profile:"WA",locale:"de",fixture:"isolated-authorized-teacher",fixtureId:school.run,candidate:process.env.GITHUB_SHA??null,
   observations:[...evidence],nextPrefetchStatus:200,mutationAttempts:writes,
  }));
 }finally{
  released=true;latch.resolve();
  for(const p of context.pages())await p.unrouteAll({behavior:"wait"});
  await school.close();
 }
});

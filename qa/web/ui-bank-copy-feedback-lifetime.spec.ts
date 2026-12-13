import {createHash,randomUUID} from "node:crypto";
import {mkdir,writeFile} from "node:fs/promises";
import {expect,test} from "@playwright/test";
import {schoolBank} from "../../packages/contracts/src/finance/bank";
import {schoolFixtures} from "../fixtures/school";
import {fixtureApi} from "../support/api";
import {browserOptionsFor} from "../support/editor-platform";
import {localOrigin,performanceProduction} from "../support/target";

const profile=process.env.QA_V3_BANK_COPY_FEEDBACK_ADAPTER??"web";
const api="/api/v1/finance/bank";
const routePath="/de/school/more/bank";
const images="qa-artifacts/ui-after";
const manifests="qa-artifacts/ui-manifests";
test.use({...browserOptionsFor(profile),serviceWorkers:"block",trace:"off",screenshot:"off",video:"off"});

if(process.env.QA_V3_BANK_COPY_FEEDBACK_ACTIVE==="1")
test("UI-T05-05 signed Bank keeps real Retry and one timed Copy acknowledgement without covering the next action",async({page,context,browserName})=>{
 test.setTimeout(110_000);
 expect(["web","android"]).toContain(profile);
 expect(browserName).toBe("chromium");
 const school=schoolFixtures();
 try{
  await school.seed();
  const token=await school.bearer("admin","admin"),auth={token,persona:"admin" as const};
  const get=async()=>schoolBank.parse((await fixtureApi(school,"/finance/bank",auth)).payload.data);
  const old=await get();
  expect(old.active).toBeNull();
  const fixture={beneficiary:"QA Isolated Treasury Copy Witness",iban:"DE89370400440532013000",revision:old.revision};
  const proof=(await fixtureApi(school,"/finance/bank/step-up",{...auth,method:"POST",status:201,
    body:{...fixture,currentPassword:school.password}})).payload.data;
  await fixtureApi(school,"/finance/bank",{...auth,method:"PUT",key:randomUUID(),status:200,
    body:{...fixture,stepUpProof:proof.stepUpProof}});
  const before=await get();
  expect(before.active?.beneficiary).toBe(fixture.beneficiary);
  await context.grantPermissions(["clipboard-read","clipboard-write"],{origin:localOrigin});
  const prefix=performanceProduction?"__Host-":"";
  await context.addCookies([{name:prefix+"madrasty-session",value:token,url:localOrigin,httpOnly:true,
    secure:performanceProduction,sameSite:"Lax"}]);
  let requests=0,writes=0,failedRead=false;
  await context.route(url=>url.origin===localOrigin&&url.pathname.startsWith("/api/v1/finance/"),async route=>{
    const req=route.request(),url=new URL(req.url());
    if(!["GET","HEAD","OPTIONS"].includes(req.method())){writes++;await route.abort();return;}
    if(url.pathname===api&&req.method()==="GET"){
      requests++;
      if(requests===1){failedRead=true;await route.abort("failed");return;}
    }
    await route.continue();
  });
  const activate=async(control:ReturnType<typeof page.getByRole>)=>profile==="web"?await control.click():await control.tap();
  const screenshots:{path:string;sha256:string}[]=[];
  async function capture(control:ReturnType<typeof page.locator>,tag:string){
    const bytes=await control.screenshot(),path=images+"/bank-copy-feedback-"+profile+"-"+tag+".png";
    await writeFile(path,bytes);
    screenshots.push({path,sha256:createHash("sha256").update(bytes).digest("hex")});
  }
  await mkdir(images,{recursive:true});
  await mkdir(manifests,{recursive:true});
  await page.goto(routePath);
  const shell=page.locator(".school-shell"),main=page.locator("#school-content");
  await expect(shell).toHaveAttribute("data-platform",profile);
  await expect(shell).toHaveAttribute("data-persona","admin");
  const error=main.locator('[data-async-state="error"]'),retry=error.getByRole("button",{name:"Erneut versuchen",exact:true});
  await expect(error.getByRole("alert")).toBeVisible();
  expect(failedRead).toBe(true);
  await expect(retry).toHaveCount(1);
  await expect(retry).toBeEnabled();
  await retry.focus();
  await expect(retry).toBeFocused();
  // Observe wall time in the actual page; do not mock timers or replace the
  // live alert. Retry is persistent inline critical state, not a Snackbar.
  const started=await page.evaluate(()=>performance.now());
  await expect.poll(async()=>page.evaluate(start=>performance.now()-start,started),{timeout:10_500}).toBeGreaterThanOrEqual(8200);
  const actionableMs=await page.evaluate(start=>performance.now()-start,started);
  await expect(error.getByRole("alert")).toBeVisible();
  await expect(retry).toBeFocused();
  await expect(retry).toBeEnabled();
  await capture(error,"real-inline-retry");
  const resolved=page.waitForResponse(r=>new URL(r.url()).pathname===api&&r.request().method()==="GET"&&r.ok());
  await activate(retry);
  await resolved;
  await expect(error).toHaveCount(0);

  const label="Name des Zahlungsempfängers";
  const copy=main.getByRole("button",{name:"Kopieren "+label,exact:true});
  const row=copy.locator(".."),status=row.getByRole("status");
  const filledPermission=await page.evaluate(()=>window.isSecureContext&&typeof navigator.clipboard?.readText==="function");
  expect(filledPermission).toBe(true);
  expect(await page.evaluate(async()=>{await navigator.clipboard.writeText("");return (await navigator.clipboard.readText())==="";})).toBe(true);
  await expect(status).toHaveText("");
  await row.evaluate(el=>{
    const value={clearedMs:0,seen:false};
    Object.assign(el,{__qaCopyLifetime:value});
    const watch=new MutationObserver(()=>{
      const nowVisible=Boolean(el.querySelector("[role=status]")?.textContent?.trim());
      if(nowVisible)value.seen=true;
      else if(value.seen&&!value.clearedMs)value.clearedMs=performance.now();
    });
    watch.observe(el,{childList:true,subtree:true,characterData:true});
  });
  const firstAt=await page.evaluate(()=>performance.now());
  await activate(copy);
  await expect(status).toHaveText("Kopiert · "+label);
  const firstAck=await page.evaluate(()=>performance.now());
  expect(await page.evaluate(async expected=>(await navigator.clipboard.readText())===expected,fixture.beneficiary)).toBe(true);
  await expect.poll(async()=>page.evaluate(start=>performance.now()-start,firstAck),{timeout:2400}).toBeGreaterThanOrEqual(900);
  const secondAt=await page.evaluate(()=>performance.now());
  await activate(copy);
  await expect(row.getByRole("status")).toHaveCount(1);
  await expect(status).toHaveText("Kopiert · "+label);
  expect(await page.evaluate(async expected=>(await navigator.clipboard.readText())===expected,fixture.beneficiary)).toBe(true);
  const next=main.getByRole("button",{name:"Daten prüfen",exact:true});
  await next.scrollIntoViewIfNeeded();
  await next.focus();
  await expect(next).toBeFocused();
  await expect(next).toBeEnabled();
  const geometry=await next.evaluate((button,label)=>{
    const notice=Array.from(document.querySelectorAll(".copy-value > [role=status]")).find(el=>el.textContent?.includes(label));
    if(!notice)throw Error("Original Copy acknowledgement disappeared before measuring CTA");
    const a=notice.getBoundingClientRect(),b=button.getBoundingClientRect();
    const overlap=a.left<b.right&&a.right>b.left&&a.top<b.bottom&&a.bottom>b.top;
    const hit=document.elementFromPoint(b.left+b.width/2,b.top+b.height/2);
    return {overlap,targetAccessible:hit!==null&&(hit===button||button.contains(hit))};
  },label);
  expect(geometry).toEqual({overlap:false,targetAccessible:true});
  await capture(row,"one-copy-ack");
  await expect(status).toHaveText("",{timeout:4000});
  const clearedMs=await row.evaluate((el,start)=>
    (el as unknown as {__qaCopyLifetime:{clearedMs:number}}).__qaCopyLifetime.clearedMs-start,secondAt);
  expect(clearedMs).toBeGreaterThanOrEqual(2700);
  expect(clearedMs).toBeLessThanOrEqual(3800);
  expect(firstAck-firstAt).toBeLessThan(1500);
  expect(await get()).toEqual(before);
  expect(writes).toBe(0);
  expect(requests).toBe(2);

  // Real supported route exit while a fresh notice is visible. This proves
  // owner teardown only; it is not a pending account/persona-switch test.
  await activate(copy);
  await expect(status).toHaveText("Kopiert · "+label);
  const back=page.locator(".school-header a.more-back-link:visible, #school-content a.more-back-link:visible").first();
  await activate(back);
  await expect(page).toHaveURL(url=>url.pathname!==routePath);
  await expect(page.getByText("Kopiert · "+label,{exact:true})).toHaveCount(0);
  expect(writes).toBe(0);
  expect(await get()).toEqual(before);
  await writeFile(manifests+"/bank-copy-feedback-"+profile+".json",JSON.stringify({
    caseIds:["UI-T05-05","UI-T05-06"],fixture:"authorized-isolated-bank-feedback",profile,observationOnly:true,
    actualSignedBankReadRetriedOnce:true,actionableInlineMs:actionableMs,persistentInlineNotSnackbar:true,
    realBrowserClipboard:true,identicalCopiesOneScopedStatus:true,duplicateClearedMs:clearedMs,geometry,
    oldNoticeClearedOnRouteExit:true,pendingAccountSwitchNotMeasured:true,accessibilityTimeoutExtensionNotMeasured:true,
    noBrowserFinanceWrites:true,screenshots,
  },null,2)+"\n");
 }finally{await school.close();}
});

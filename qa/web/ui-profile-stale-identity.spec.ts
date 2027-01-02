import {mkdir,writeFile} from "node:fs/promises";
import {expect,test,type Locator,type Request as PwRequest} from "@playwright/test";
import {accountProfileSchema} from "../../packages/contracts/src/account-profile";
import {schoolFixtures} from "../fixtures/school";
import {browserOptionsFor} from "../support/editor-platform";
import {fixtureEmail,localOrigin,performanceProduction} from "../support/target";

const scope=process.env.QA_V3_PROFILE_STALE_ADAPTER??"web";
const api="/api/v1/account/profile";
const home="/de/school/home";
const routeFor=(page:"profile"|"preferences")=>"/de/account/"+page+"?returnTo=%2Fde%2Fschool%2Fhome";
const title="UI-T09-14 signed Profile keeps the authorized warm editor and never paints a held previous identity";
test(title,async({browser,browserName})=>{
  test.setTimeout(110_000);
  expect(["ios","android","web"]).toContain(scope);
  expect(browserName).toBe(scope==="ios"?"webkit":"chromium");
  const school=schoolFixtures(), context=await browser.newContext({...browserOptionsFor(scope),baseURL:localOrigin,serviceWorkers:"block"});
  let release!:()=>void;
  const gate=new Promise<void>(r=>{release=r;});
  let oldReads=0,newReads=0,profileWrites=0,confirmedHeld=false,routeError=false;
  type Attempt={req:PwRequest;confirmed:boolean;settled:"waiting"|"canceled"|"delivered"};
  const oldAttempts:Attempt[]=[],failed=new WeakSet<PwRequest>();
  let newCompleted=0;
  try{
    await school.seed();
    const page=await context.newPage(), main=page.locator("#school-content"), shell=page.locator(".school-shell"), header=page.locator(".school-header");
    const identity=main.locator(".profile-identity h2");
    page.on("requestfailed",req=>failed.add(req));
    page.on("response",response=>{
      const req=response.request(),url=new URL(req.url());
      if(response.status()===200&&req.method()==="GET"&&url.origin===localOrigin&&url.pathname===api&&!url.search&&
        req.headers()["x-school-persona"]==="teacher")newCompleted++;
    });
    const href=(path:string)=>new URL(path,localOrigin).href;
    const token=async()=>{
      const cookie=(await context.cookies(localOrigin)).find(x=>x.name===(performanceProduction?"__Host-madrasty-session":"madrasty-session"));
      if(!cookie)throw Error("Expected signed isolated browser identity");
      return cookie.value;
    };
    const claims=async(bearer:string)=>{
      const r=await context.request.get("/api/v1/auth/session",{headers:{authorization:"Bearer "+bearer}});
      expect(r.status()).toBe(200);
      return (await r.json()).data as {accountId:string;sessionId:string;activePersona:string};
    };
    const read=async(persona:"guardian"|"teacher")=>{
      const r=await context.request.get(api,{headers:{"X-School-Persona":persona}});
      expect(r.status()).toBe(200);
      return accountProfileSchema.parse((await r.json()).data);
    };
    const press=async(l:Locator)=>scope==="web"?await l.click():await l.tap();
    const signIn=async(principal:"guardian-de"|"teacher")=>{
      await expect(page).toHaveURL(url=>url.pathname==="/de/account/sign-in");
      await page.locator("input[name=email]").fill(fixtureEmail(school.run,principal));
      await page.locator("input[name=password]").fill(school.password);
      await press(page.getByRole("button",{name:"Anmelden",exact:true}));
      await expect(page).toHaveURL(href(home),{timeout:30_000});
      await expect(shell).toHaveAttribute("data-platform",scope);
    };
    const menu=async(section:"profile"|"preferences",teacher=false)=>{
      const opener=header.getByRole("button",{name:"Profil",exact:true});
      await expect(opener).toBeEnabled();await press(opener);
      const link=header.getByRole("dialog",{name:"Profil",exact:true}).getByRole("link",{name:teacher?"Profil & Einstellungen":section==="profile"?"Profil":"App-Einstellungen",exact:true});
      await expect(link).toHaveAttribute("href",routeFor(section));await press(link);
      await expect(page).toHaveURL(href(routeFor(section)));
    };
    const capture=async(stage:string)=>page.screenshot({path:"qa-artifacts/ui-after/profile-stale-"+scope+"-"+stage+".png"});
    await mkdir("qa-artifacts/ui-after",{recursive:true});
    await page.goto("/de/account/sign-in");await signIn("guardian-de");
    const previousToken=await token(), previous=await claims(previousToken), before=await read("guardian"), oldName=before.displayName?.trim();
    expect(previous.activePersona).toBe("guardian");expect(before.guardian).not.toBeNull();
    if(!oldName)throw Error("Expected isolated Guardian display name");
    await context.route(u=>u.origin===localOrigin&&u.pathname===api&&!u.search,async route=>{
      const req=route.request(),persona=req.headers()["x-school-persona"];
      if(req.method()==="PATCH"){profileWrites++;await route.abort();return;}
      if(req.method()!=="GET")return route.continue();
      if(persona==="teacher"){newReads++;return route.continue();}
      if(persona!=="guardian")return route.continue();
      if(++oldReads>2){routeError=true;return route.abort();}
      const attempt:Attempt={req,confirmed:false,settled:"waiting"};
      oldAttempts.push(attempt);
      try{
        const r=await route.fetch({timeout:10_000});
        const data=accountProfileSchema.safeParse((await r.json()).data);
        attempt.confirmed=r.ok()&&data.success&&data.data.displayName===before.displayName&&!!data.data.guardian;
        if(!attempt.confirmed){routeError=true;attempt.settled="canceled";return route.abort();}
        confirmedHeld=true;
        await gate;
        try{
          if(failed.has(req))attempt.settled="canceled";
          else{await route.fulfill({response:r});attempt.settled="delivered";}
        }catch(error){if(!failed.has(req)&&!/abort|intercept|handled/i.test(String(error)))routeError=true;attempt.settled="canceled";}
      }catch(error){
        if(!failed.has(req)&&!/abort|intercept|handled/i.test(String(error)))routeError=true;
        attempt.settled="canceled";await route.abort().catch(()=>{});
      }
    });
    await menu("profile");await expect.poll(()=>confirmedHeld).toBe(true);
    await expect(identity).toHaveText(oldName);
    const facts=main.locator(".profile-card").filter({has:page.getByRole("heading",{name:"Meine Daten",exact:true})});
    await expect(facts.getByText("Handynummer",{exact:true})).toBeVisible();
    const avatar=main.locator('.profile-identity .native-avatar[data-size="80"]');
    await expect(avatar).toBeVisible();await expect(avatar.locator("img")).toHaveCount(0);
    const bounds=()=>avatar.evaluate(el=>{const x=el.getBoundingClientRect();return [x.width,x.height];});
    expect(await bounds()).toEqual([80,80]);
    await press(facts.getByRole("button",{name:"Bearbeiten",exact:true}));
    const phone=main.locator("input[name=phone]"),draft="+491700000079";
    await phone.fill(draft);const node=await phone.elementHandle();expect(node).not.toBeNull();
    const heldAt=Date.now(); await page.waitForTimeout(220);
    await expect(phone).toHaveValue(draft);await expect(phone).toBeFocused();
    expect(await node!.evaluate(el=>el.isConnected&&el===document.activeElement)).toBe(true);
    expect(await bounds()).toEqual([80,80]);await expect(identity).toHaveText(oldName);
    const activeHold=()=>oldAttempts.some(a=>a.confirmed&&a.settled==="waiting"&&!failed.has(a.req));
    expect(activeHold()).toBe(true);expect(profileWrites).toBe(0);
    await capture("warm-held");
    const holdMs=Date.now()-heldAt;
    expect(activeHold()).toBe(true);
    await press(page.locator('a.more-back-link[href="/de/school/home"]:visible').first());
    const discard=main.getByRole("dialog",{name:"Nicht gespeicherte Änderungen verwerfen?",exact:true}).getByRole("button",{name:"Änderungen verwerfen",exact:true});
    await press(discard);await expect(page).toHaveURL(href(home));
    await menu("preferences");
    await press(page.locator(".session-controls > .header-actions").getByRole("button",{name:"Abmelden",exact:true}));
    const confirm=page.getByRole("dialog",{name:/^Beim Abmelden/}).getByRole("button",{name:"Abmelden",exact:true});
    const [closed]=await Promise.all([page.waitForResponse(r=>new URL(r.url()).pathname==="/api/v1/auth/sign-out"&&r.request().method()==="POST"),press(confirm)]);
    expect(closed.status()).toBe(204);
    await expect(main.getByText(oldName,{exact:true})).toHaveCount(0);
    expect((await context.request.get("/api/v1/auth/session",{headers:{authorization:"Bearer "+previousToken}})).status()).toBe(401);
    await signIn("teacher");
    const current=await claims(await token()),teacher=await read("teacher"),name=teacher.displayName?.trim();
    expect(current.activePersona).toBe("teacher");expect(current.accountId).not.toBe(previous.accountId);expect(current.sessionId).not.toBe(previous.sessionId);
    if(!name||name===oldName)throw Error("Expected distinct authoritative new identity");
    await menu("profile",true);await expect(shell).toHaveAttribute("data-persona","teacher");
    const teacherIdentity=main.locator(".profile-data-row").filter({has:page.getByText("Name",{exact:true})}).locator("dd");
    await expect(teacherIdentity).toHaveText(name);await expect(identity).toHaveCount(0);
    await expect.poll(()=>newCompleted).toBeGreaterThan(0);
    await page.evaluate(oldName=>{
      let frames=0,stale=0,settled=false;
      const sample=()=>{
        if(settled)frames++;
        if([...document.querySelectorAll("#school-content *")].some(n=>n.childElementCount===0&&n.getClientRects().length>0&&getComputedStyle(n).visibility!=="hidden"&&n.textContent?.trim()===oldName))stale++;
        if(frames<45)requestAnimationFrame(sample);
      };
      Object.assign(window,{__profileProbe:()=>({frames,stale}),__profileSettled:()=>{settled=true;}});requestAnimationFrame(sample);
    },oldName);
    release();await expect.poll(()=>oldAttempts.every(a=>a.settled!=="waiting")).toBe(true);expect(routeError).toBe(false);
    await page.evaluate(()=>Reflect.get(window,"__profileSettled")());
    await expect.poll(()=>page.evaluate(()=>Reflect.get(window,"__profileProbe")())).toEqual({frames:45,stale:0});
    await expect(teacherIdentity).toHaveText(name);await expect(main.getByText(oldName,{exact:true})).toHaveCount(0);
    await expect(main.locator("input[name=phone]")).toHaveCount(0);
    expect(profileWrites).toBe(0);expect(await read("teacher")).toEqual(teacher);
    // The isolated dev lane can replay effects; the surviving real response
    // must still be held. Do not equate this allowance with production reads.
    expect(oldReads).toBeGreaterThanOrEqual(1);expect(oldReads).toBeLessThanOrEqual(2);
    expect(newReads).toBeGreaterThanOrEqual(1);expect(newReads).toBeLessThanOrEqual(2);
    await capture("new-after-release");
    await mkdir("qa-artifacts/ui-manifests",{recursive:true});
    await writeFile("qa-artifacts/ui-manifests/profile-stale-"+scope+".json",JSON.stringify({
      caseId:"UI-T09-14",profile:scope,fixture:"signed-separate-guardian-teacher",webColdBranch:"SSR-waits-for-profile",
      avatarNetwork:"inline-no-asset",realHeldProfileReads:oldReads,newProfileReads:newReads,newCompleted,
      oldAttempts:oldAttempts.map(a=>({providerConfirmed:a.confirmed,transport:a.settled,browserCanceled:failed.has(a.req)})),
      stalePaintSamples:0,postReleaseSamples:45,profileWrites,warm:{holdMs,avatarPx:[80,80],draftAndFocusRetained:true},physicalDevice:false,
    }));
  }finally{release();await context.close();await school.close();}
});

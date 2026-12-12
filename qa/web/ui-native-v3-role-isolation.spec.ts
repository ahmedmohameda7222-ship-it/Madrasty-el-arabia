import {expect,test} from "@playwright/test";
import {schoolFixtures} from "../fixtures/school";
import {fixtureApi} from "../support/api";
import {localOrigin} from "../support/target";

test("UI-T04-07 role switch hides the old guardian scope before releasing its authorized response",async({browser,browserName})=>{
  test.setTimeout(120_000);
  const scope=process.env.QA_V3_ROLE_ISOLATION_PROFILE??(browserName==="webkit"?"ios":"android");
  expect(browserName==="webkit"?["ios"]:["android","web"]).toContain(scope);
  const userAgent=scope==="ios"
    ?"Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1"
    :scope==="android"?"Mozilla/5.0 (Linux; Android 15; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Mobile Safari/537.36":undefined;
  const school=schoolFixtures();
  const context=await browser.newContext({baseURL:localOrigin,serviceWorkers:"block",colorScheme:"dark",
    viewport:scope==="web"?{width:1280,height:900}:{width:390,height:844},hasTouch:scope!=="web",isMobile:scope!=="web",userAgent});
  let releaseOld=()=>{},releaseRole=()=>{};
  try{
    await school.seed();
    const token=await school.bearer("dual-role","guardian");
    const claims=await fixtureApi(school,"/auth/session",{token});
    if(claims.payload.data.activePersona!=="guardian")await fixtureApi(school,"/auth/persona",{
      token,persona:claims.payload.data.activePersona,method:"POST",body:{persona:"guardian"}
    });
    const children=(await fixtureApi(school,"/me/children?limit=100",{token,persona:"guardian"})).payload.data;
    expect(children).toHaveLength(1);
    const child=children[0] as {id:string;displayName:string};
    const original=(await fixtureApi(school,"/auth/session",{token})).payload.data;
    expect([...original.personas].sort()).toEqual(["guardian","teacher"]);
    await context.addCookies([
      {name:"madrasty-session",value:token,url:localOrigin,httpOnly:true,sameSite:"Lax"},
      {name:"madrasty-csrf",value:"a".repeat(64),url:localOrigin,sameSite:"Lax"},
      {name:"madrasty-ui-locale",value:"de",url:localOrigin},
    ]);
    const oldBarrier=new Promise<void>(resolve=>{releaseOld=resolve;});
    const roleBarrier=new Promise<void>(resolve=>{releaseRole=resolve;});
    let wantsHold=false,oldAvailable=false,oldDeliveryAttempted=false,rolePosts=0,allowCommit=false;
    await context.route(url=>url.origin===localOrigin&&url.pathname==="/api/v1/me/children",async route=>{
      if(!wantsHold||route.request().method()!=="GET"){await route.continue();return;}
      wantsHold=false;
      const response=await route.fetch();
      const body=await response.json();
      oldAvailable=response.ok()&&Array.isArray(body.data)&&body.data.some((row:{id:string})=>row.id===child.id);
      await oldBarrier;
      try{await route.fulfill({response});}
      catch(error){if(!/abort|intercept|handled/i.test(String(error)))throw error;}
      finally{oldDeliveryAttempted=true;}
    });
    await context.route(localOrigin+"/api/v1/auth/persona",async route=>{
      if(route.request().method()!=="POST"){await route.continue();return;}
      rolePosts++;
      await roleBarrier;
      if(allowCommit)await route.continue();
      else await route.abort().catch(()=>undefined);
    });
    const page=await context.newPage();
    await page.goto("/de/school/home");
    const shell=page.locator(".school-shell"),oldIdentity=page.locator(".school-content").getByText(child.displayName,{exact:true}).first();
    await expect(shell).toHaveAttribute("data-platform",scope);
    await expect(shell).toHaveAttribute("data-persona","guardian");
    await expect(oldIdentity).toBeVisible();
    wantsHold=true;
    await page.evaluate(()=>window.dispatchEvent(new Event("focus")));
    await expect.poll(()=>oldAvailable,{timeout:15000}).toBe(true);
    await expect(oldIdentity).toBeVisible();
    const profile=page.getByRole("button",{name:"Profil",exact:true});
    await profile.click();
    const role=page.getByRole("dialog",{name:"Profil",exact:true}).getByRole("button",{name:"Zur Ansicht für Lehrkraft wechseln",exact:true});
    await expect(role).toBeEnabled();
    await role.click();
    await expect.poll(()=>rolePosts).toBe(1);
    await expect(shell.locator(".school-body")).toHaveAttribute("aria-hidden","true");
    await expect(oldIdentity).toBeHidden();
    await page.evaluate(privateLabel=>{
      let samples=0,stale=0;
      const sample=()=>{
        samples++;
        const old=[...document.querySelectorAll(".school-content *")].some(node=>
          node.childElementCount===0&&node.textContent?.includes(privateLabel)&&node.getClientRects().length>0
          &&getComputedStyle(node).visibility!=="hidden");
        if(old||document.getAnimations().some(animation=>"animationName" in animation&&String(animation.animationName).includes("view-transition")))stale++;
        if(samples<45)requestAnimationFrame(sample);
      };
      requestAnimationFrame(sample);
      Object.defineProperty(window,"__qaRoleIsolationFrames",{value:()=>({samples,stale}),configurable:true});
    },child.displayName);
    releaseOld();
    await expect.poll(()=>oldDeliveryAttempted,{timeout:15000}).toBe(true);
    await expect.poll(()=>page.evaluate(()=>Reflect.get(window,"__qaRoleIsolationFrames")())).toEqual({samples:45,stale:0});
    await expect(oldIdentity).toBeHidden();
    const committed=page.waitForResponse(response=>new URL(response.url()).pathname==="/api/v1/auth/persona"&&response.request().method()==="POST");
    allowCommit=true;
    releaseRole();
    expect((await committed).status()).toBe(200);
    await expect(shell).toHaveAttribute("data-persona","teacher");
    await expect(oldIdentity).toHaveCount(0);
    const current=(await fixtureApi(school,"/auth/session",{token})).payload.data;
    expect(current).toMatchObject({activePersona:"teacher",accountId:original.accountId,sessionId:original.sessionId});
    expect(rolePosts).toBe(1);
    const storageClean=await page.evaluate(privateLabel=>
      [localStorage,sessionStorage].every(store=>Array.from({length:store.length},(_,i)=>store.key(i))
        .every(key=>!key||(!key.includes(privateLabel)&&!(store.getItem(key)??"").includes(privateLabel)))),child.displayName);
    expect(storageClean).toBe(true);
  }finally{releaseOld();releaseRole();await context.close();await school.close();}
});

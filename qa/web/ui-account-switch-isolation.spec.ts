import {expect,test} from "@playwright/test";
import {schoolFixtures} from "../fixtures/school";
import {fixtureEmail,localOrigin,performanceProduction} from "../support/target";

test("UI-T04-07 a real second account never renders the prior account's held child response",async({browser,browserName})=>{
  test.setTimeout(120_000);
  const scope=process.env.QA_V3_ACCOUNT_SWITCH_PROFILE??(browserName==="webkit"?"ios":"android");
  expect(browserName==="webkit"?["ios"]:["android","web"]).toContain(scope);
  const mobile=scope!=="web";
  const userAgent=scope==="ios"?"Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1":
    scope==="android"?"Mozilla/5.0 (Linux; Android 15; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Mobile Safari/537.36":undefined;
  const school=schoolFixtures();
  const context=await browser.newContext({baseURL:localOrigin,serviceWorkers:"block",isMobile:mobile,hasTouch:mobile,userAgent,viewport:mobile?{width:390,height:844}:{width:1280,height:900}});
  let releaseOld=()=>{};
  try{
    await school.seed();
    const page=await context.newPage();
    const sessionToken=async()=>{
      const cookie=(await context.cookies(localOrigin)).find(({name})=>name===(performanceProduction?"__Host-madrasty-session":"madrasty-session"));
      expect(cookie).toBeDefined();
      return cookie!.value;
    };
    const claims=async(token:string)=>{
      const response=await context.request.get(localOrigin+"/api/v1/auth/session",{headers:{authorization:"Bearer "+token}});
      expect(response.status()).toBe(200);
      return (await response.json()).data as {accountId:string;sessionId:string;activePersona:string};
    };
    const signIn=async(principal:string)=>{
      await expect(page).toHaveURL(/\/de\/account\/sign-in/);
      await page.locator('input[name="email"]').fill(fixtureEmail(school.run,principal));
      await page.locator('input[name="password"]').fill(school.password);
      await page.getByRole("button",{name:"Anmelden",exact:true}).click();
      await expect(page).toHaveURL(/\/de\/school\/home$/,{timeout:30_000});
      await page.waitForLoadState("domcontentloaded");
      await expect(page.locator(".school-shell")).toHaveAttribute("data-platform",scope);
    };
    await page.goto("/de/account/sign-in");
    await signIn("guardian-de");
    await expect(page.locator(".school-shell")).toHaveAttribute("data-persona","guardian");
    const oldToken=await sessionToken(),old=await claims(oldToken);
    const children=await context.request.get(localOrigin+"/api/v1/me/children?limit=100");
    expect(children.status()).toBe(200);
    const oldChildren=(await children.json()).data as {id:string;displayName:string}[];
    expect(oldChildren).toHaveLength(1);
    const child=oldChildren[0];
    const oldLabel=page.locator(".school-content").getByText(child.displayName,{exact:true}).first();
    await expect(oldLabel).toBeVisible();
    const oldSelectionKey="madrasty:guardian-child:"+JSON.stringify([old.accountId,old.sessionId,old.activePersona]);
    await expect.poll(()=>page.evaluate(key=>sessionStorage.getItem(key),oldSelectionKey)).toBe(child.id);

    const barrier=new Promise<void>(resolve=>{releaseOld=resolve;});
    let armed=true,oldHeld=false,disposition:"waiting"|"canceled"|"delivered"="waiting";
    await context.route(url=>url.origin===localOrigin&&url.pathname==="/api/v1/me/children",async route=>{
      if(!armed||route.request().method()!=="GET"){await route.continue();return;}
      armed=false;
      const response=await route.fetch();
      const body=await response.json();
      oldHeld=response.ok()&&Array.isArray(body.data)&&body.data.some((row:{id:string})=>row.id===child.id);
      await barrier;
      try{await route.fulfill({response});disposition="delivered";}
      catch(error){
        if(!/abort|intercept|handled/i.test(String(error)))throw error;
        disposition="canceled";
      }
    });
    await page.evaluate(()=>window.dispatchEvent(new Event("focus")));
    await expect.poll(()=>oldHeld).toBe(true);

    await page.getByRole("button",{name:"Profil",exact:true}).click();
    await page.getByRole("dialog",{name:"Profil",exact:true}).getByRole("link",{name:"App-Einstellungen",exact:true}).click();
    await expect(page).toHaveURL(/\/de\/account\/preferences(?:\?|$)/);
    const label="Abmelden";
    await page.locator(".session-controls > .header-actions").getByRole("button",{name:label,exact:true}).click();
    const confirm=page.getByRole("dialog",{name:/^Beim Abmelden/}).getByRole("button",{name:label,exact:true});
    await expect(confirm).toBeEnabled();
    const [closed]=await Promise.all([
      page.waitForResponse(response=>new URL(response.url()).pathname==="/api/v1/auth/sign-out"&&response.request().method()==="POST"),
      confirm.click(),
    ]);
    expect(closed.status()).toBe(204);
    await expect(page).toHaveURL(/\/de\/account\/sign-in/);
    await expect(oldLabel).toHaveCount(0);
    expect((await context.request.get(localOrigin+"/api/v1/auth/session",{headers:{authorization:"Bearer "+oldToken}})).status()).toBe(401);

    await signIn("teacher");
    const current=await claims(await sessionToken());
    expect(current.activePersona).toBe("teacher");
    expect(current.accountId).not.toBe(old.accountId);
    expect(current.sessionId).not.toBe(old.sessionId);
    await expect(page.locator(".school-shell")).toHaveAttribute("data-persona","teacher");
    await page.evaluate(label=>{
      let postReleaseFrames=0,stale=0,settled=false;
      const sample=()=>{
        if(settled)++postReleaseFrames;
        if([...document.querySelectorAll(".school-content *")].some(node=>
          node.childElementCount===0&&node.textContent?.includes(label)&&node.getClientRects().length>0
          &&getComputedStyle(node).visibility!=="hidden"))++stale;
        if(postReleaseFrames<45)requestAnimationFrame(sample);
      };
      Object.defineProperty(window,"__qaAccountSwitchFrames",{value:()=>({postReleaseFrames,stale}),configurable:true});
      Object.defineProperty(window,"__qaAccountSwitchSettled",{value:()=>{settled=true;},configurable:true});
      requestAnimationFrame(sample);
    },child.displayName);
    releaseOld();
    await expect.poll(()=>disposition).not.toBe("waiting");
    test.info().annotations.push({type:"old-response-transport",description:disposition});
    await page.evaluate(()=>Reflect.get(window,"__qaAccountSwitchSettled")());
    await expect.poll(()=>page.evaluate(()=>Reflect.get(window,"__qaAccountSwitchFrames")())).toEqual({postReleaseFrames:45,stale:0});
    await expect(oldLabel).toHaveCount(0);
    expect.soft(await page.evaluate(key=>sessionStorage.getItem(key)===null,oldSelectionKey),
      "Old guardian child selection is removed from this tab").toBe(true);
    expect(await page.evaluate(({childId,childLabel,accountId,sessionId})=>{
      const needles=[childId,childLabel,accountId,sessionId];
      return [localStorage,sessionStorage].every(store=>Array.from({length:store.length},(_,i)=>store.key(i))
        .every(key=>!key||!needles.some(needle=>key.includes(needle)||(store.getItem(key)??"").includes(needle))));
    },{childId:child.id,childLabel:child.displayName,accountId:old.accountId,sessionId:old.sessionId})).toBe(true);
  }finally{releaseOld();await context.close();await school.close();}
});

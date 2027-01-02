import {expect,test} from "@playwright/test";
import {installNavigationProbe,collectNavigationProbe} from "../performance/navigation-probe.mjs";

test("browser readiness proxy records repeated blocking independently of host polling",async({page})=>{
  await page.setContent('<div class="school-shell"><nav class="school-nav"><a href="#home" aria-current="page">Home</a><a href="#messages">Messages</a></nav><main class="school-content"><h1>Home</h1></main></div>');
  const link=page.getByRole("link",{name:"Messages"});
  await link.evaluate(installNavigationProbe);
  await link.evaluate(node=>node.addEventListener("click",event=>{
    event.preventDefault();
    document.querySelector('a[href="#home"]')?.removeAttribute("aria-current");
    node.setAttribute("aria-current","page");
    document.querySelector("main")!.innerHTML='<h1>Messages</h1><div data-async-state="loading">Loading</div>';
  }));
  await link.click();
  // Wait for observed frame transitions, not arbitrary sleep durations.
  const snapshot=()=>page.evaluate(()=>{
    const p=(window as Window & {qaNavProbe?:{state:string;firstReady:number|null;finalReady:number|null;blockedTransitions:number}}).qaNavProbe;
    return p?{state:p.state,firstReady:p.firstReady,finalReady:p.finalReady,blockedTransitions:p.blockedTransitions}:null;
  });
  await expect.poll(async()=>(await snapshot())?.state).toBe("blocked");
  await page.locator('[data-async-state="loading"]').evaluate(node=>node.remove());
  await expect.poll(async()=>(await snapshot())?.state).toBe("ready");
  await page.locator("main").evaluate(node=>node.insertAdjacentHTML("beforeend",'<div data-async-state="loading">Second load</div>'));
  await expect.poll(async()=>(await snapshot())?.state).toBe("blocked");
  expect((await snapshot())?.finalReady).toBeNull();
  await page.locator('[data-async-state="loading"]').evaluate(node=>node.remove());
  await expect.poll(async()=>(await snapshot())?.state).toBe("ready");
  const result=await page.evaluate(collectNavigationProbe);
  expect(result.blockedTransitions).toBe(2);
  expect(result.routeCommitMs).not.toBeNull();
  expect(result.firstReadyFrameMs).not.toBeNull();
  expect(result.finalReadyFrameMs).not.toBeNull();
  expect(result.finalReadyFrameMs!).toBeGreaterThan(result.firstReadyFrameMs!);
  expect(result.observedAtMs!).toBeGreaterThanOrEqual(result.finalReadyFrameMs!);
  expect((await page.evaluate(collectNavigationProbe)).routeCommitMs).toBeNull();
});

for (const section of ["profile","preferences"] as const) test(`Guardian account-menu probe waits for exact standalone ${section} and two usable frames`,async({page})=>{
  const caller="/ar/school/calendar",destination=`/ar/account/${section}`;
  // Harness regression only. The production shard exercises the real signed app.
  await page.route("http://127.0.0.1:4300"+caller,route=>route.fulfill({contentType:"text/html",body:`
    <div class="school-shell" data-persona="guardian" data-tabs-visible="true">
      <nav class="school-nav"><a href="${caller}" aria-current="page">Calendar</a></nav>
      <header class="school-header"><dialog class="account-actions" open>
        <a href="${destination}?returnTo=${encodeURIComponent(caller)}">Settings</a>
      </dialog></header><main class="school-content"><h1>Calendar</h1></main>
    </div>`}));
  await page.goto(caller);
  const settings=page.getByRole("link",{name:"Settings"});
  await expect(settings.evaluate(installNavigationProbe,{standalonePreferences:true,standalonePath:`/ar/account/${section==="profile"?"preferences":"profile"}`})).rejects.toThrow("Expected the exact Guardian account-menu settings link");
  await settings.evaluate(installNavigationProbe,{primarySelector:'.reference-preferences select[name="theme"]',standalonePreferences:true,standalonePath:destination});
  await settings.evaluate(node=>node.addEventListener("click",event=>{
    event.preventDefault();
    document.querySelector("dialog")?.removeAttribute("open");
    document.querySelector("main")!.innerHTML='<div class="reference-preferences"><select name="theme"><option>Theme</option></select></div><div data-async-state="loading">Loading</div>';
  }));
  await settings.click();
  const step=()=>page.evaluate(async()=>{
    await new Promise<void>(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve())));
    const p=(window as Window & {qaNavProbe?:{state:string;readyFrames:number;routeCommit:number|null}}).qaNavProbe;
    return {state:p?.state,frames:p?.readyFrames,commit:p?.routeCommit};
  });
  expect(await step()).toEqual({state:"inactive",frames:0,commit:null});
  await page.evaluate(path=>history.pushState(null,"",path),destination);
  expect(await step()).toEqual({state:"inactive",frames:0,commit:null});
  await page.evaluate(()=>{
    document.querySelector(".school-nav")?.remove();
    document.querySelector(".school-shell")?.setAttribute("data-tabs-visible","false");
  });
  await expect.poll(async()=>(await step()).state).toBe("blocked");
  expect((await step()).frames).toBe(0);
  await page.locator('[data-async-state="loading"]').evaluate(node=>node.remove());
  await expect.poll(async()=>(await step()).frames).toBeGreaterThanOrEqual(2);
  const measured=await page.evaluate(collectNavigationProbe);
  expect(measured.blockedTransitions).toBe(1);
  expect(measured.routeCommitMs).not.toBeNull();
  expect(measured.firstReadyFrameMs!).toBeGreaterThan(measured.routeCommitMs!);
  expect(measured.finalReadyFrameMs).not.toBeNull();
});

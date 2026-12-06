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

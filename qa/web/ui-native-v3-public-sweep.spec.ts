import {devices,expect,test} from "@playwright/test";
import {writeFile} from "node:fs/promises";

for(const locale of ["ar","de"] as const)for(const scheme of ["light","dark"] as const){
  test(`D17 public supported layouts ${locale} ${scheme}`,async({browser,baseURL},info)=>{
    const origin=new URL(baseURL!).origin;
    expect(new URL(origin).hostname).toBe("127.0.0.1");
    const evidence:unknown[]=[];
    for(const width of [320,390,1280]){
      const context=await browser.newContext({
        ...(width<500?devices["iPhone 13"]:{}),viewport:{width,height:844},deviceScaleFactor:1,
        locale,colorScheme:scheme,reducedMotion:"reduce",serviceWorkers:"block",baseURL:origin,
      });
      try{
        await context.route(url=>url.origin!==origin,route=>route.abort());
        await context.addCookies([{name:"madrasty-ui-locale",value:locale,url:origin}]);
        for(const [scene,path] of Object.entries({signin:"/account/sign-in",recover:"/account/security/recover",inviteMissing:"/invite",install:"/install"})){
          // Isolate independent scene renders from the previous page's in-app
          // exit navigation. Every touch exit still runs in its original page.
          const page=await context.newPage();
          try{
            const key=`${scene}-${locale}-${scheme}-${width}`;
            const response=await page.goto("/"+locale+path);
            expect(response?.status(),key).toBe(200);
            await expect(page).toHaveURL(origin+"/"+locale+path);
            await page.evaluate(()=>document.fonts.ready);
            await expect(page.locator("html")).toHaveAttribute("dir",locale==="ar"?"rtl":"ltr");
            await expect(page.locator("html")).toHaveAttribute("lang",locale);
            await expect(page.getByRole("heading",{level:1})).toHaveCount(1);
            await expect(page.getByRole("heading",{level:1})).toBeVisible();
            await expect(page.locator(".school-nav")).toHaveCount(0);
            const signIn=page.locator(`main a[href="/${locale}/account/sign-in"]`);
            if(scene==="inviteMissing"||scene==="install"){
              // The invite state is client-resolved; do not inventory an
              // intermediate frame that hasn't rendered its existing exit.
              await expect(signIn).toBeVisible();
            }
            expect(await page.evaluate(()=>document.documentElement.scrollWidth),key).toBeLessThanOrEqual(width+1);
            const targets=await page.locator("main :is(a[href],button,input,select,summary):visible:not(:disabled)").evaluateAll(elements=>elements.map(node=>{
              const rect=node.getBoundingClientRect();
              return {kind:node.tagName,label:node.getAttribute("aria-label")||node.textContent?.trim().slice(0,100)||node.getAttribute("type")||"",width:rect.width,height:rect.height};
            }));
            expect(targets.length,key).toBeGreaterThan(0);
            expect(targets.filter(target=>target.width<44||target.height<44),key).toEqual([]);
            evidence.push({key,targets,viewport:width});
            if(width!==390)await page.screenshot({path:info.outputPath(key+".png"),fullPage:true,animations:"disabled"});
            if(width===320&&(scene==="inviteMissing"||scene==="install")){
              await signIn.tap();
              await expect(page).toHaveURL(url=>url.pathname===`/${locale}/account/sign-in`);
            }
          }finally{await page.close();}
        }
      }finally{await context.close();}
    }
    await writeFile(info.outputPath("observed-public-sweep.json"),JSON.stringify({
      sha:process.env.GITHUB_SHA??"local",project:info.project.name,locale,scheme,
      limitation:"Visual and target-size evidence only; invite uses no token, recovery does not submit, install is instruction page not installed runtime.",evidence,
    },null,2));
  });
}

import {mkdirSync,writeFileSync} from "node:fs";
import type {Page} from "@playwright/test";
import {localOrigin} from "./target";

/** Capture verified existing QA checkpoints; no credentials, no production URLs. */
export async function visualCheckpoint(page:Page,group:string,scene:string,role:string,expected:string){
  if(process.env.QA_SCREENSHOTS_ONLY!=="1")return;
  const url=new URL(page.url());
  if(url.origin!==localOrigin)throw Error("Visual checkpoint must use isolated QA");
  const dir="qa-artifacts/interaction-checkpoints/"+group;
  mkdirSync(dir,{recursive:true});
  // A class/subject code is not an authentication code. Retain the credential guard,
  // including generic code fields on account/authentication screens only.
  const accountRoute=url.pathname.split("/").some(part=>part==="account"||part==="invite");
  const secretFields='input[type="password"],input[name="password"],input[name="totp"],input[name="secret"],input[name="otp"],input[autocomplete="one-time-code"]'+(accountRoute?',input[name="code"]':'');
  const sensitive=await page.locator(secretFields).evaluateAll(els=>els.some(el=>(el as HTMLInputElement).value.length>0));
  const result={scene,role,locale:url.pathname.split("/")[1],route:url.pathname+url.search,expected,files:[] as string[],states:[] as string[],state:"captured"};
  if(sensitive){
    result.state="skipped-sensitive";
    writeFileSync(dir+"/"+scene+".json",JSON.stringify(result,null,2));return;
  }
  const viewport=page.viewportSize();
  const scheme=await page.evaluate(()=>matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light");
  const content=page.locator(".school-content").first();
  const scroll=await content.count()?await content.evaluate(el=>el.scrollTop):0;
  try{
    await page.evaluate(()=>Promise.race([document.fonts.ready,new Promise(resolve=>setTimeout(resolve,3000))]));
    for(const view of [{name:"mobile",width:390,height:844},{name:"desktop",width:1280,height:900}]){
      await page.setViewportSize({width:view.width,height:view.height});
      for(const colorScheme of ["light","dark"] as const){
        await page.emulateMedia({colorScheme,reducedMotion:"reduce"});
        const path=dir+"/"+scene+"-"+view.name+"-"+colorScheme;
        const shot=async(suffix:string)=>{const file=path+"-"+suffix+".png";await page.screenshot({path:file,animations:"disabled",style:"nextjs-portal{display:none!important}",timeout:15000});result.files.push(file)};
        if(await content.count()){
          const metrics=await content.evaluate(el=>({scroll:el.scrollTop,height:el.clientHeight,max:Math.max(0,el.scrollHeight-el.clientHeight)}));
          const positions=new Set<number>([metrics.scroll,0]);
          for(let y=Math.max(150,metrics.height-100);y<metrics.max;y+=Math.max(150,metrics.height-100))positions.add(y);
          if(metrics.max>0)positions.add(metrics.max);
          for(const [i,y] of [...positions].slice(0,18).entries()){
            await content.evaluate((el,p)=>el.scrollTop=p,y);await shot(String(i).padStart(2,"0"));
          }
          if(positions.size>18)result.states.push("scroll-cap:"+scene);
        }else await shot("viewport");
        result.states.push(...await page.locator("[data-async-state]").evaluateAll(els=>els.map(el=>el.getAttribute("data-async-state")??"")));
        writeFileSync(dir+"/"+scene+".json",JSON.stringify(result,null,2));
      }
    }
  }finally{
    if(viewport)await page.setViewportSize(viewport);
    await page.emulateMedia({colorScheme:scheme,reducedMotion:null});
    if(await content.count())await content.evaluate((el,p)=>el.scrollTop=p,scroll);
  }
  writeFileSync(dir+"/"+scene+".json",JSON.stringify(result,null,2));
}

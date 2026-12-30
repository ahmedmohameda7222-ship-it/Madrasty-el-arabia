import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { chromium } from "@playwright/test";

// These three isolated DOM fixtures mirror CommunicationHub, NotificationCenter
// and ThreadInbox's actual layout/labels and load their production styles.
const web=resolve(import.meta.dirname,"../apps/web");
const css=readFileSync(resolve(web,"src/app/school.css"),"utf8").replace(/@import "([^"]+)";/g,(_,name)=>{
  const path=resolve(web,"node_modules",name);
  return readFileSync(path,"utf8").replace(/url\(\.\/files\/([^)]*)\)/g,(_,file)=>"url(data:font/woff2;base64,"+readFileSync(resolve(path,"../files",file),"base64")+")");
})+"\n"+readFileSync(resolve(web,"src/app/native-polish.css"),"utf8");

test("communication labels are not cut mid-word at normal size and remain visible at 200%",async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE_PATH||undefined,args:["--no-sandbox","--disable-gpu"]});
  const failures:string[]=[];
  const normalTitleSizes=new Map<string,number>();
  const page=await browser.newPage({viewport:{width:320,height:900}});
  try {
    for(const width of [320,390,430,768,1366])for(const locale of ["ar","de"])for(const theme of ["light","dark"])for(const platform of ["android","ios","web"])for(const zoom of [100,200]){
      const ar=locale==="ar";
      const feed=ar?["الكل","الإعلانات","الأخبار"]:["Alle","Mitteilungen","Neuigkeiten"];
      const inbox=ar?["الكل","المدرسة","المحادثات الخاصة"]:["Alle","Schule","Private Chats"];
      await page.setViewportSize({width,height:900});
      await page.setContent(`<!doctype html><html lang="${locale}" dir="${ar?"rtl":"ltr"}" data-theme="${theme}"><body><main class="school-shell" data-platform="${platform}" data-reference-root="true" data-view="contact"><div class="school-content" data-shell-title-kind="notifications">
        <section class="comms-hub"><section class="auth-form comms-feed"><div class="comms-segments comms-feed-filters" role="group">${feed.map((s,i)=>`<button class="plain-button native-button" type="button" aria-pressed="${i===0}"><span>${s}</span></button>`).join("")}</div></section>
        <section class="auth-card auth-form inbox-panel"><div class="comms-segments" role="group">${inbox.map((s,i)=>`<button class="plain-button" type="button" aria-pressed="${i===0}">${s}</button>`).join("")}</div></section></section>
        <section class="comms-notifications" data-mode="list"><h1 id="notice-heading" tabindex="-1">${ar?"الإشعارات":"Benachrichtigungen"}</h1></section>
        <section class="comms-broadcast-screen" data-mode="compose"><div class="comms-broadcast-editor"><section class="comms-broadcast-review native-surface"><div class="editor-action-area native-action-group"><button class="primary-button native-button" type="button"><span class="native-button-indicator" aria-hidden="true"></span><span>${ar?"تأكيد النشر":"Veröffentlichung bestätigen"}</span></button><span class="native-button-status" role="status"></span><button class="plain-button native-button" type="button"><span>${ar?"تعديل":"Bearbeiten"}</span></button></div></section></div></section>
      </div></main></body></html>`);
      await page.addStyleTag({content:css});
      await page.evaluate(z=>{document.documentElement.style.fontSize=z+"%";},zoom);
      await page.evaluate(()=>document.fonts.ready);
      const profile=[width,locale,theme,platform].join(":");
      const titleSize=await page.locator("#notice-heading").evaluate(el=>parseFloat(getComputedStyle(el).fontSize));
      if(zoom===100)normalTitleSizes.set(profile,titleSize);
      else assert.equal(titleSize,normalTitleSizes.get(profile)!*2,profile+" title respects 200% text sizing");
      const issues=await page.evaluate(z=>{
        const main=document.querySelector(".school-content")!,errors:string[]=[];
        if(main.scrollWidth>main.clientWidth+2||document.documentElement.scrollWidth>innerWidth+2)errors.push("horizontal overflow");
        for(const e of main.querySelectorAll("button,h1")){
          const box=e.getBoundingClientRect();
          const walker=document.createTreeWalker(e,NodeFilter.SHOW_TEXT);
          while(walker.nextNode()){
            const node=walker.currentNode;
            for(const word of (node.textContent??"").matchAll(/[^\s]+/gu)){
              const r=document.createRange();r.setStart(node,word.index!);r.setEnd(node,word.index!+word[0].length);
              const rects=[...r.getClientRects()].filter(x=>x.width&&x.height);
              if(z===100&&rects.some(a=>rects.some(b=>Math.abs(a.top-b.top)>2)))errors.push("broken word:"+word[0]);
              if(rects.some(a=>a.left<box.left-2||a.right>box.right+2))errors.push("clipped word:"+word[0]);
            }
          }
        }
        return errors;
      },zoom);
      if(issues.length)failures.push([width,locale,theme,platform,zoom,issues.join(",")].join(":"));

    }
  }finally{await browser.close();}
  assert.deepEqual(failures,[]);
});

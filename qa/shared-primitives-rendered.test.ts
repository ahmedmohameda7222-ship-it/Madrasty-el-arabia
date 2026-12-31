import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { chromium } from "@playwright/test";

const repo = resolve(import.meta.dirname, "..");
const web = resolve(repo, "apps/web");
const require = createRequire(import.meta.url);
const { buildSync } = createRequire(require.resolve("tsx/package.json"))("esbuild");
const fixture = buildSync({
  stdin: { contents: `
    import React, {useState,useRef} from 'react';
    import {createRoot} from 'react-dom/client';
    import {Icon} from "./src/ui/Icon";
    import {NativeButton,NativeIconButton,NativeAvatar,NativeActionGroup,NativeChoiceRow,NativeSearchField,NativeScopeSelect,NativeActionSheet} from './src/ui/NativeControls';
    function Fixture() {
      const [value,setValue]=useState("بحث");
      const [checked,setChecked]=useState(false);
      const [count,setCount]=useState(0);
      const dialog=useRef(null);
      return <main className="school-shell" data-platform="android">
        <section className="school-content">
          <NativeActionGroup><NativeButton id="long" variant="primary">Schuljahresabschlussbescheinigung</NativeButton><NativeButton variant="destructive">Löschen</NativeButton></NativeActionGroup>
          <div style={{display:"flex"}}><NativeScopeSelect aria-label="Scope"><option>Schuljahresabschlussbescheinigung</option></NativeScopeSelect></div>
          <NativeAvatar size={48} locale="ar" name="👋 أَحمد"/><NativeAvatar size={80} locale="de" name="! Änne"/><NativeAvatar locale="ar" />
          <NativeSearchField label="Search" locale="de" value={value} onValueChange={setValue}/>
          <NativeChoiceRow checked={checked} onChange={e=>{setChecked(e.target.checked);setCount(c=>c+1)}}>Mehrsprachige Benachrichtigungsoptionen</NativeChoiceRow><output>{count}</output>
          <NativeButton id="busy" busy busyLabel="Saving">Save</NativeButton>
          <NativeButton id="dialog-open" onClick={()=>dialog.current.showModal()}>Open</NativeButton>
          <NativeActionSheet dialogRef={dialog} aria-label="Options"><NativeButton onClick={()=>dialog.current.close()}>Close</NativeButton></NativeActionSheet>
        </section>
        <nav className="school-nav" data-columns="5" data-nav-fit="full">
          {["Start","Klassen","Kontakt","Kalender","Mehr"].map((item,i)=><a key={item} href="#" aria-current={i===2?"page":undefined} aria-describedby={i===2?"chat-nav-unread":undefined}><span className="chat-nav-icon"><Icon name="messages"/>{i===2&&<span className="chat-nav-count" aria-hidden="true">99+</span>}</span><span>{item}</span></a>)}
        </nav><span id="chat-nav-unread" className="chat-nav-screenreader">100 unread messages</span>
      </main>;
    }
    createRoot(document.getElementById("root")).render(<Fixture/>);
  `, loader:"tsx", resolveDir:web, sourcefile:"shared-primitives-fixture.tsx"},
  bundle:true, write:false, jsx:"automatic", platform:"browser"
}).outputFiles[0].text;
const css = readFileSync(resolve(web,"src/app/school.css"),"utf8").replace(/@import "([^"]+)";/g,(_,name)=>{
  const path = resolve(web,"node_modules",name);
  return readFileSync(path,"utf8").replace(/url\(\.\/files\/([^)]*)\)/g,(_,file)=>"url(data:font/woff2;base64,"+readFileSync(resolve(path,"../files",file),"base64")+")");
}) + "\n" + readFileSync(resolve(web,"src/app/native-polish.css"),"utf8");

test("shared production primitives: rendered sizing, interaction, locale and reduced motion", async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE_PATH||undefined,args:["--no-sandbox","--disable-gpu"]});
  try {
    for(const width of [320,390,768,1366])for(const locale of ["ar","de"])for(const theme of ["light","dark"])for(const platform of ["android","ios"]){
      const page=await browser.newPage({viewport:{width,height:900},reducedMotion:"reduce"});
      await page.setContent(`<!doctype html><html lang="${locale}" dir="${locale==="ar"?"rtl":"ltr"}" data-theme="${theme}"><body><div id="root"></div></body></html>`);
      await page.addStyleTag({content:css});
      await page.evaluate(()=>{ document.documentElement.style.fontSize="200%"; Object.defineProperty(Intl,"Segmenter",{value:undefined,configurable:true}); });
      await page.addScriptTag({content:fixture});
      await page.locator("#long").waitFor();
      await page.locator(".school-shell").evaluate((el,p)=>el.setAttribute("data-platform",p),platform);
      await page.evaluate(()=>document.fonts.ready);
      const bounds=await page.evaluate(()=>{
        const button=document.querySelector("#long")!, label=button.lastElementChild!, select=document.querySelector("select")!;
        const b=button.getBoundingClientRect(), l=label.getBoundingClientRect(), s=select.getBoundingClientRect();
        const avatars=[...document.querySelectorAll(".native-avatar")].map(a=>[a.textContent,a.getBoundingClientRect().width,a.getBoundingClientRect().height]);
        return {buttonWidth:b.width,labelWidth:l.width,labelScroll:label.scrollWidth,buttonHeight:b.height,selectWidth:s.width,bodyWidth:document.body.clientWidth,scrollWidth:document.querySelector(".school-content")!.scrollWidth,clientWidth:document.querySelector(".school-content")!.clientWidth,avatars,transition:getComputedStyle(label).transitionDuration};
      });
      const prefix=`${width}:${locale}:${theme}:${platform}`;
      assert.ok(bounds.labelWidth<=bounds.buttonWidth && bounds.labelScroll<=bounds.labelWidth+1, prefix+JSON.stringify(bounds));
      assert.ok(bounds.scrollWidth<=bounds.clientWidth+1,prefix+JSON.stringify(bounds));
      assert.ok(bounds.buttonHeight>=48 && bounds.selectWidth<=bounds.bodyWidth,prefix+JSON.stringify(bounds));
      assert.deepEqual(bounds.avatars,[["أَ",48,48],["Ä",80,80],["",40,40]],prefix);
      assert.equal(bounds.transition,"0s",prefix);
      const badge=await page.locator(".chat-nav-count").evaluate(el=>({font:parseFloat(getComputedStyle(el).fontSize),height:el.getBoundingClientRect().height,scroll:el.scrollHeight,width:el.getBoundingClientRect().width,scrollWidth:el.scrollWidth}));
      assert.ok(badge.font>=20 && badge.height>=badge.scroll && badge.width>=badge.scrollWidth,prefix+JSON.stringify(badge));
      assert.equal(await page.getByRole("link",{name:"Kontakt"}).getAttribute("aria-describedby"),"chat-nav-unread");
      const pairs = [["--ink","--canvas",4.5],["--muted","--canvas",4.5],["--on-primary","--primary",4.5],["--on-selected-container","--selected-container",4.5],["--success","--success-container",4.5],["--warning","--warning-container",4.5],["--error","--error-container",4.5],["--info","--info-container",4.5],["--focus","--canvas",3]] as const;
      const colors=await page.evaluate(keys=>keys.map(key=>getComputedStyle(document.querySelector(".school-shell")!).getPropertyValue(key).trim()),pairs.flatMap(([a,b])=>[a,b]));
      const lum=(hex:string)=>{const channels=hex.slice(1).match(/../g)!.map(x=>parseInt(x,16)/255).map(x=>x<=.04045?x/12.92:((x+.055)/1.055)**2.4);return channels[0]*.2126+channels[1]*.7152+channels[2]*.0722;};
      pairs.forEach(([a,b,min],i)=>{const x=lum(colors[i*2]),y=lum(colors[i*2+1]);const ratio=(Math.max(x,y)+.05)/(Math.min(x,y)+.05);assert.ok(ratio>=min,prefix+JSON.stringify({a,b,min,ratio}));});
      await page.getByRole("button",{name:"Suche leeren"}).click();
      assert.equal(await page.getByRole("searchbox").inputValue(),"");
      assert.equal(await page.getByRole("searchbox").evaluate(el=>document.activeElement===el),true);
      await page.locator(".native-choice-row span").click();
      assert.equal(await page.getByRole("checkbox").isChecked(),true);
      assert.equal(await page.locator("output").textContent(),"1");
      assert.equal(await page.locator("#busy").isDisabled(),true);
      assert.equal(await page.locator(".native-button-status[role=status]").textContent(),"Saving");
      await page.locator("#dialog-open").click();
      assert.equal(await page.getByRole("dialog",{name:"Options"}).isVisible(),true);
      await page.getByRole("button",{name:"Close",exact:true}).click();
      assert.equal(await page.getByRole("dialog",{name:"Options"}).isVisible(),false);
      await page.close();
    }
  } finally {await browser.close();}
});

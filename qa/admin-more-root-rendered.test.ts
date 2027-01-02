import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync,mkdirSync} from "node:fs";
import {createRequire} from "node:module";
import {resolve} from "node:path";
import {chromium} from "@playwright/test";
const web=resolve(import.meta.dirname,"../apps/web"),require=createRequire(import.meta.url),{build}=createRequire(require.resolve("tsx/package.json"))("esbuild");
const bundle=(await build({stdin:{contents:`import React from "react";import {createRoot} from "react-dom/client";import {AdminMoreMenu} from "./src/features/school/AdminMoreMenu";
const locale=document.documentElement.lang==="ar"?"ar":"de",partial=new URLSearchParams(location.search).has("partial");
const access={classes:true,staff:!partial,timetable:!partial,calendar:!partial,finance:true};
createRoot(document.getElementById("root")).render(<main className="school-shell" data-persona="admin" data-platform="android"><section className="school-content" data-shell-title-kind="more"><h1>{locale==="ar"?"المزيد":"Mehr"}</h1><AdminMoreMenu locale={locale} access={access}/></section></main>);`,loader:"tsx",resolveDir:web,sourcefile:"admin-more-fixture.tsx"},bundle:true,define:{"process.env":"{}"},jsx:"automatic",write:false,platform:"browser",outdir:"more-fixture",tsconfig:resolve(web,"tsconfig.json"),loader:{".css":"local-css"},plugins:[{name:"fixture-link",setup(b:any){b.onResolve({filter:/^next\/link$/},(a:any)=>({path:a.path,namespace:"fixture-next"}));b.onLoad({filter:/.*/,namespace:"fixture-next"},()=>({loader:"tsx",resolveDir:web,contents:`import React from "react"; export const useLinkStatus=()=>({pending:false});export default function Link(props:any){return <a {...props}/>;}`}));}}]})).outputFiles!;
const css=readFileSync(resolve(web,"src/app/school.css"),"utf8").replace(/@import "[^"]+";/g,"")+"\n"+readFileSync(resolve(web,"src/app/native-polish.css"),"utf8")+"\n"+(bundle.find((f:any)=>f.path.endsWith(".css"))?.text??"");const js=bundle.find((f:any)=>f.path.endsWith(".js"))!.text;
const paths=["classes","assignments","timetable","calendar","finance-reports"];
test("actual Admin Mehr root has five authorized destinations, exact finance owner, responsive row geometry and absent unauthorized links",async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE_PATH||undefined,args:["--no-sandbox","--disable-gpu"]});const evidence=process.env.MADRASTY_MORE_EVIDENCE;if(evidence)mkdirSync(evidence,{recursive:true});
 try{for(const width of [320,390,1280])for(const locale of ["de","ar"])for(const theme of ["light","dark"]){
  const page=await browser.newPage({viewport:{width,height:844},colorScheme:theme});page.on("pageerror",e=>console.error("PAGEERROR",e.message));
  await page.route("https://fixture.invalid/**",r=>r.fulfill({contentType:"text/html",body:`<!DOCTYPE html><html lang="${locale}" dir="${locale==="ar"?"rtl":"ltr"}"><meta name="viewport" content="width=device-width,initial-scale=1"><body><div id="root"></div></body></html>`}));
  async function mount(s=""){await page.goto("https://fixture.invalid/"+s);await page.addStyleTag({content:css});await page.addScriptTag({content:js});await page.locator("[data-admin-more]").waitFor();}
  await mount();const rows=page.locator("[data-admin-more] a.more-row");assert.equal(await rows.count(),5);assert.deepEqual(await rows.evaluateAll(nodes=>nodes.map(a=>a.getAttribute("href"))),paths.map(path=>`/${locale}/school/more/${path}`));
  assert.ok(await rows.evaluateAll(nodes=>nodes.every(row=>row.getBoundingClientRect().height>=44&&row.getBoundingClientRect().width>0&&row.scrollWidth<=row.clientWidth+1)));
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth+1));
  assert.equal(await page.locator("[data-admin-more] h2").count(),0);assert.equal(await page.locator("[data-admin-more] a[href*='invitation'],[data-admin-more] a[href*='message-reports'],[data-admin-more] a[href*='receipts']").count(),0);
  if(evidence)await page.screenshot({path:`${evidence}/${width}-${locale}-${theme}-admin-more.png`,fullPage:true});
  await rows.last().click();await page.waitForURL(`https://fixture.invalid/${locale}/school/more/finance-reports`);
  await mount("?partial=1");assert.deepEqual(await page.locator("[data-admin-more] a.more-row").evaluateAll(nodes=>nodes.map(a=>a.getAttribute("href"))),[paths[0],paths[4]].map(path=>`/${locale}/school/more/${path}`));await page.close();
 }}finally{await browser.close();}
});

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {chromium} from '@playwright/test';
import {mkdirSync,writeFileSync} from 'node:fs';

// Explicit isolated public preview only, no authentication or production URL.
// First build Web, then start exact local build with loopback-only fake backend:
// APP_ORIGIN=http://127.0.0.1:4318 SUPABASE_URL=http://127.0.0.1:9
// SCHOOL_ENVIRONMENT=prelaunch pnpm --filter @madrasty/web exec next start --hostname 127.0.0.1 --port 4318
const origin='http://127.0.0.1:4318';
const out=process.env.QA_PUBLIC_RESULT_DIR??'/tmp/madrasty-public-signin-evidence';

test('actual public sign-in: branding, invitation guidance, input reflow and password toggle across 12 cases',async()=>{
 mkdirSync(out,{recursive:true});
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE_PATH||undefined,headless:true,args:['--no-sandbox','--disable-gpu']});
 const results=[];
 try {
  for(const locale of ['ar','de'])for(const theme of ['light','dark'] as const)for(const width of [320,390,1366]){
   const context=await browser.newContext({viewport:{width,height:844},colorScheme:theme,serviceWorkers:'block'});
   let outside=0,writes=0;
   await context.route('**/*',route=>{
    const request=route.request();
    if(new URL(request.url()).origin!==origin){outside++;return route.abort();}
    if(!['GET','HEAD','OPTIONS'].includes(request.method())){writes++;return route.abort();}
    return route.continue();
   });
   const page=await context.newPage();
   const response=await page.goto(`${origin}/${locale}/account/sign-in`);
   await page.locator('[data-invitation-guidance]').waitFor({state:'visible',timeout:15000});
   const info=await page.evaluate(()=>({overflow:document.documentElement.scrollWidth-window.innerWidth,dir:document.documentElement.dir,logo:[...document.querySelectorAll('img')].some(i=>i.complete&&i.naturalWidth>0),fields:document.querySelectorAll('input#email,input#password').length}));
   assert.ok(response?.ok());assert.ok(info.overflow<=1);assert.equal(info.dir,locale==='ar'?'rtl':'ltr');assert.ok(info.logo);assert.equal(info.fields,2);
   const password=page.locator('#password');await password.fill('SyntheticOnly123!');const toggle=page.locator('.password-field button').first();await toggle.click();assert.equal(await password.getAttribute('type'),'text');await toggle.click();await password.fill('');
   await page.screenshot({path:`${out}/${locale}-${theme}-${width}.png`,fullPage:true,animations:'disabled'});
   assert.equal(outside,0);assert.equal(writes,0);
   results.push({locale,theme,width,status:response.status(),overflow:info.overflow,logo:info.logo,fields:info.fields});await context.close();
  }
 }finally{await browser.close();}
 writeFileSync(`${out}/results.json`,JSON.stringify(results,null,2));assert.equal(results.length,12);
});

import {expect,test} from "@playwright/test";
import {mkdirSync,writeFileSync} from "node:fs";
import {schoolFixtures} from "../fixtures/school";
import {localOrigin,performanceProduction} from "../support/target";
import {fixtureApi} from "../support/api";
for(const locale of ["de","ar"] as const)for(const width of [320,390,430])for(const colorScheme of ["light","dark"] as const){
 test(`family mobile ${locale} ${width} ${colorScheme}`,async({page,context})=>{
  test.setTimeout(120_000);
  const school=schoolFixtures();try{
   await school.seed();const token=await school.bearer("admin","admin");
   const name="QA Family "+locale+" "+width+" "+colorScheme+" "+crypto.randomUUID().slice(0,6);
   const {payload}=await fixtureApi(school,"/school/families",{token,persona:"admin",method:"POST",status:201,key:crypto.randomUUID(),body:{displayName:name,situation:"separated",guardians:[{displayName:"QA Parent",contactEmail:null,contactPhone:null,correspondenceLocale:locale}],children:[{displayName:"QA Child",guardianLinks:[{guardianIndex:0,relationship:"mother",approved:true}]}]}});
   const cookiePrefix=performanceProduction?"__Host-madrasty-":"madrasty-";
   await context.addCookies([{name:cookiePrefix+"session",value:token,url:localOrigin,httpOnly:true,secure:performanceProduction,sameSite:"Lax"},{name:cookiePrefix+"csrf",value:"a".repeat(64),url:localOrigin,secure:performanceProduction,sameSite:"Lax"}]);await page.setViewportSize({width,height:844});await page.emulateMedia({colorScheme});
   await page.goto(`/${locale}/school/students?view=guardians`);
   // The initial API-backed list proves hydration is complete before typing into the controlled input.
   await expect(page.getByText(name,{exact:true})).toBeVisible({timeout:30000});
   const searchResponse=page.waitForResponse(response=>{const url=new URL(response.url());return url.pathname.endsWith("/school/families")&&url.searchParams.get("query")===name&&response.ok();});
   await page.getByRole("searchbox").fill(name);
   await searchResponse;
   await expect(page.locator(".family-directory-list .family-list li")).toHaveCount(1);await expect(page.getByText(name,{exact:true})).toBeVisible();
   mkdirSync("qa-artifacts/family",{recursive:true});const prefix=`qa-artifacts/family/${locale}-${width}-${colorScheme}`;
   const noOverflow=async()=>expect(await page.locator(".family-workspace").evaluate(el=>el.scrollWidth<=el.clientWidth+2)).toBeTruthy();
   await noOverflow();await page.screenshot({path:prefix+"-list.png",animations:"disabled"});
   await page.getByText(name,{exact:true}).click();await expect(page).toHaveURL(new RegExp("family="+payload.data.familyId));
   await expect(page.getByText("QA Child",{exact:true}).first()).toBeVisible();await noOverflow();await expect(page.locator(".family-profile-header h1")).toBeVisible();
   expect(await page.locator(".family-profile-header h1").evaluate(el=>el.getBoundingClientRect().width)).toBeGreaterThan(width-130);
   await page.screenshot({path:prefix+"-profile.png",animations:"disabled"});
   await page.locator(".school-content").evaluate(el=>el.scrollTop=el.scrollHeight);await page.screenshot({path:prefix+"-profile-bottom.png",animations:"disabled"});
   const yearsReady=page.waitForResponse(response=>new URL(response.url()).pathname.endsWith("/school/years")&&response.ok());
   await page.goto(`/${locale}/school/students?add=family`,{waitUntil:"domcontentloaded"});
   await yearsReady;await expect(page.locator(".family-wizard")).toBeVisible();await noOverflow();await page.screenshot({path:prefix+"-wizard.png",animations:"disabled"});
   const next=page.getByRole("button",{name:locale==="ar"?"التالي":"Weiter",exact:true});
   const familyName=page.getByRole("textbox",{name:locale==="ar"?"اسم الأسرة":"Familienname",exact:true});
   await familyName.fill(name+" New");await expect(familyName).toHaveValue(name+" New");
   await page.locator('input[name="guardian1Name"]').fill("QA Adult");await noOverflow();await page.screenshot({path:prefix+"-guardian.png",animations:"disabled"});
   await page.locator('input[name="child1Name"]').fill("QA Student");await noOverflow();await page.screenshot({path:prefix+"-child.png",animations:"disabled"});await next.click();
   await expect(page.locator(".family-step-track li[aria-current=step] span")).toHaveText("2");
   await page.getByRole("combobox",{name:locale==="ar"?"الوصول إلى بيانات الطفل":"Zugang zum Kind",exact:true}).selectOption("approved");
   await page.getByRole("combobox",{name:locale==="ar"?"العلاقة بالطفل":"Beziehung zum Kind",exact:true}).selectOption("father");await noOverflow();await page.screenshot({path:prefix+"-links.png",animations:"disabled"});await noOverflow();await page.screenshot({path:prefix+"-review.png",animations:"disabled"});
   await expect(page.locator(".family-step-track li[aria-current=step] span")).toHaveText("2");
   await expect(page.locator(".family-review-card")).toContainText("QA Student");
   await expect(page.locator(".family-wizard .family-wizard-actions .primary-button")).toBeDisabled();
  }finally{await school.close();}
 });
 // Import has its own page, context and isolated fixture; an unsaved wizard
 // in another tab cannot own focus or obscure the failing page snapshot.
 test(`family mobile ${locale} ${width} ${colorScheme} — import`,async({page:importPage,context})=>{
  test.setTimeout(120_000);
  const school=schoolFixtures();try{
   await school.seed();const token=await school.bearer("admin","admin");
   const cookiePrefix=performanceProduction?"__Host-madrasty-":"madrasty-";
   await context.addCookies([{name:cookiePrefix+"session",value:token,url:localOrigin,httpOnly:true,secure:performanceProduction,sameSite:"Lax"},{name:cookiePrefix+"csrf",value:"a".repeat(64),url:localOrigin,secure:performanceProduction,sameSite:"Lax"}]);
   mkdirSync("qa-artifacts/family",{recursive:true});const prefix=`qa-artifacts/family/${locale}-${width}-${colorScheme}`;
   const importApi="/api/v1/school/family-imports";
   const importEvents:{event:string;time:number;detail?:string|number}[]=[];
   const record=(event:string,detail?:string|number)=>{if(importEvents.length<200)importEvents.push({event,time:Date.now(),detail});};
   importPage.on("framenavigated",frame=>{if(frame===importPage.mainFrame())record("navigation",new URL(frame.url()).pathname);});
   importPage.on("websocket",socket=>{if(!socket.url().includes("webpack-hmr"))return;socket.on("framereceived",({payload})=>{try{const message=JSON.parse(String(payload));const type=message.action??message.type;if(typeof type==="string"&&/^[a-zA-Z-]{1,40}$/.test(type))record("hmr",type);}catch{/* Ignore non-JSON development frames. */}});});
   importPage.on("request",request=>{if(new URL(request.url()).pathname===importApi)record("request-"+request.method());});
   importPage.on("response",response=>{if(new URL(response.url()).pathname===importApi)record("response-"+response.request().method(),response.status());});
   importPage.on("requestfailed",request=>{if(new URL(request.url()).pathname===importApi)record("request-failed-"+request.method());});
   await importPage.exposeFunction("qaImportFileEvent",(event:string,count:number)=>record(event,count));
   await importPage.addInitScript(()=>{for(const event of ["input","change"])document.addEventListener(event,e=>{if(e.target instanceof HTMLInputElement&&e.target.type==="file")void (window as unknown as {qaImportFileEvent:(event:string,count:number)=>Promise<void>}).qaImportFileEvent(event,e.target.files?.length??0);},true);});
   try{
   await importPage.setViewportSize({width,height:844});await importPage.emulateMedia({colorScheme});
   const importNoOverflow=async()=>expect(await importPage.locator(".family-workspace").evaluate(el=>el.scrollWidth<=el.clientWidth+2)).toBeTruthy();
   // Wait for the client effect and initial API compilation rather than treating
   // the server-rendered upload screen as a ready interactive workflow.
   await Promise.all([
    importPage.waitForResponse(response=>new URL(response.url()).pathname===importApi&&response.request().method()==="GET"&&response.ok(),{timeout:30000}),
    importPage.goto(`/${locale}/school/students/import`,{waitUntil:"domcontentloaded"}),
   ]);
   await expect(importPage.locator(".family-import")).toHaveCount(1,{timeout:10_000});await expect(importPage.locator(".family-import")).toBeVisible();await importNoOverflow();await importPage.screenshot({path:prefix+"-import.png",animations:"disabled"});
   const id=crypto.randomUUID();
   const csv="familyKey,familyName,childKey,childName,guardianKey,guardianName,email,communicationLocale\n"+[id,"QA Import "+id.slice(0,6),id+"-c","QA Imported Child",id+"-g","QA Imported Parent",id+"@madrasty.invalid",locale].join(",");
   await expect(importPage.locator('input[type="file"]')).toBeEnabled();
   record("selection-start");
    await importPage.locator('input[type="file"]').setInputFiles({name:"family.csv",mimeType:"text/csv",buffer:Buffer.from(csv)});
   record("selection-returned");
   await expect(importPage.locator(".family-file-name").filter({hasText:"family.csv"})).toBeVisible();
   record("selection-visible");
   const upload=importPage.getByRole("button",{name:locale==="ar"?"رفع الملف":"Datei hochladen",exact:true});
   await expect(upload).toBeEnabled();
   const selected=await importPage.locator('input[type="file"]').evaluate(el=>{const file=(el as HTMLInputElement).files?.[0];return file?{name:file.name,size:file.size}:null;});
   record("before-upload-file-size",selected?.size??0);
   expect(selected).toEqual({name:"family.csv",size:Buffer.byteLength(csv)});
   record("upload-click");
   const [uploaded]=await Promise.all([
    importPage.waitForResponse(response=>new URL(response.url()).pathname===importApi&&response.request().method()==="POST",{timeout:30000}),
    upload.click(),
   ]);
   expect(uploaded.ok(),`Import upload HTTP ${uploaded.status()}`).toBeTruthy();
   const result=await uploaded.json();
   expect(result.data.id).toBeTruthy();
   await expect(importPage).toHaveURL(new RegExp("[?&]job="+result.data.id+"(?:&|$)"));
   await expect(importPage.locator(".family-import h2:visible")).toHaveText(locale==="ar"?"مطابقة الأعمدة":"Spalten zuordnen",{timeout:30000});await expect(importPage.locator("dialog.family-import-discard")).not.toBeVisible();await importNoOverflow();await importPage.screenshot({path:prefix+"-import-mapping.png",animations:"disabled"});
   await importPage.getByRole("button",{name:locale==="ar"?"معاينة البيانات":"Vorschau anzeigen",exact:true}).click();
   await expect(importPage.locator(".family-import h2:visible")).toHaveText(locale==="ar"?"مراجعة الصفوف":"Zeilen prüfen",{timeout:30000});await importNoOverflow();await expect(importPage.locator(".family-import-counts dd")).toHaveCount(6);
   expect(await importPage.locator(".family-import-confirm").evaluate(el=>el.getBoundingClientRect().height)).toBeGreaterThanOrEqual(44);
   await importPage.screenshot({path:prefix+"-import-review.png",animations:"disabled"});
   await importPage.reload({waitUntil:"domcontentloaded"});await expect(importPage.locator(".family-import h2:visible")).toHaveText(locale==="ar"?"مراجعة الصفوف":"Zeilen prüfen",{timeout:30000});
   await importPage.getByRole("checkbox",{name:locale==="ar"?"راجعت روابط الطلاب وأولياء الأمور.":"Ich habe die Verknüpfungen geprüft."}).check();
   await importPage.getByRole("button",{name:locale==="ar"?"اعتماد الصفوف":"Zeilen übernehmen",exact:true}).click();
   await expect(importPage.locator(".family-import h2:visible")).toHaveText(locale==="ar"?"نتيجة الاستيراد":"Importergebnis",{timeout:30000});await importNoOverflow();await expect(importPage.locator(".family-import-receipt dd")).toHaveText(["1","1","1"]);await importPage.screenshot({path:prefix+"-import-receipt.png",animations:"disabled"});
   await importPage.reload({waitUntil:"domcontentloaded"});await expect(importPage.locator(".family-import h2:visible")).toHaveText(locale==="ar"?"نتيجة الاستيراد":"Importergebnis",{timeout:30000});
   }catch(error){
    if(!importPage.isClosed())await importPage.screenshot({path:prefix+"-import-failed.png",animations:"disabled",timeout:5000}).catch(()=>{});
    throw error;
   }finally{
    const lifecycle=JSON.stringify(importEvents,null,2);
    // Persist outside the temporary Playwright output directory, which the
    // workflow previously uploaded only for error-context.md.
    writeFileSync(prefix+"-import-lifecycle.json",lifecycle);
    await test.info().attach("import-lifecycle",{body:lifecycle,contentType:"application/json"});
   }
  }finally{await school.close();}
 });
}

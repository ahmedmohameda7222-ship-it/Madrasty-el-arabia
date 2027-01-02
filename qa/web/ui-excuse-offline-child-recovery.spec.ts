import {randomUUID} from "node:crypto";
import {mkdir} from "node:fs/promises";
import {expect,test} from "@playwright/test";
import {familyExcuseDay} from "../../packages/contracts/src/attendance/excuses";
import {attendanceSheetSchema} from "../../packages/contracts/src/attendance/sheets";
import {familyAttendanceHistory} from "../../packages/contracts/src/attendance/history";
import {setUpCalendar} from "../fixtures/calendar";
import {curriculumFixtureDay} from "../fixtures/clock";
import {schoolFixtures} from "../fixtures/school";
import {fixtureApi} from "../support/api";
import {localOrigin,performanceProduction} from "../support/target";
import {browserOptionsFor} from "../support/editor-platform";
import {isolateOfflineDevHotReload} from "../support/offline-hmr";

const copy={
  de:{reason:"Grund der Abwesenheit",note:"Zusätzliche Anmerkungen (optional)",draft:"Entschuldigung nicht gesendet",submit:"Entschuldigung an die Schule senden",
    offline:"Sie sind offline. Die Entschuldigung wurde nicht an die Schule gesendet. Versuchen Sie es erneut, sobald die Verbindung besteht.",
    saved:"Der Entwurf ist auf diesem Gerät gespeichert.",unsent:"Auf diesem Gerät gespeichert und nicht an die Schule gesendet.",back:"Zurück",offlineHeading:"Entschuldigungsentwürfe",draftHeading:"Entwurf der Entschuldigung",connectionRetry:"Verbindung erneut versuchen",teacherHeading:"Anwesenheitsentwürfe auf dem Gerät",
    receipt:"Entschuldigung eingegangen",history:"Entschuldigt abwesend"},
  ar:{reason:"سبب الغياب",note:"ملاحظات إضافية (اختياري)",draft:"عذر غير مُرسل",submit:"إرسال العذر للمدرسة",
    offline:"أنت غير متصل بالإنترنت. لم يُرسل العذر إلى المدرسة؛ يمكنك إعادة المحاولة عند عودة الاتصال.",
    saved:"المسودة محفوظة على هذا الجهاز.",unsent:"محفوظ على هذا الجهاز ولم يُرسل إلى المدرسة.",back:"رجوع",offlineHeading:"مسودات أعذار الغياب",draftHeading:"مسودة عذر غياب",connectionRetry:"إعادة محاولة الاتصال",teacherHeading:"مسودات الحضور على الجهاز",
    receipt:"تم استلام العذر",history:"غائب بعذر"}
} as const;

// Real service worker, encrypted device draft vault, actual browser offline,
// signed guardian APIs and teacher approval. These are isolated synthetic users.
for(const locale of ["de","ar"] as const)test(`W12 ${locale} two-child excuse survives child switch (Chromium offline / WebKit online) and submits once before approved family readback`,async({browser,browserName})=>{
  test.skip(!["chromium","webkit"].includes(browserName),"This signed fixture runs Chromium offline and iOS WebKit online; the native role test is independent.");
  test.setTimeout(180_000);
  const school=schoolFixtures(), text=copy[locale];
  const context=await browser.newContext({...browserOptionsFor(browserName==="webkit"?"ios":"android"),locale:locale==="de"?"de-DE":"ar-EG",serviceWorkers:"allow",baseURL:localOrigin});
  try{
    await school.seed();
    const admin=await school.bearer("admin","admin");
    const {apple,ids}=await setUpCalendar(school,admin);
    const guardian={token:await school.bearer("guardian-ar","guardian"),persona:"guardian" as const};
    const teacher={token:await school.bearer("teacher","teacher"),persona:"teacher" as const};
    const path=(child:string)=>`/children/${child}/attendance/excuses`;
    // Run the second locale on a separate teaching day; the first has been approved.
    const initial=familyExcuseDay.parse((await fixtureApi(school,path(ids.ahmed)+(locale==="ar"?"?date="+curriculumFixtureDay:""),guardian)).payload.data);
    const day=initial.schoolDate;
    const snapshot=async(child:string)=>familyExcuseDay.parse((await fixtureApi(school,path(child)+"?date="+day,guardian)).payload.data);
    const second=await snapshot(ids.omar);
    expect(initial.teachingDay).toBe(true);expect(second.teachingDay).toBe(true);
    expect(initial.receipts).toHaveLength(0);expect(second.receipts).toHaveLength(0);
    const sheetPath=`/attendance/classes/${apple.id}/days/${day}`;
    const opened=attendanceSheetSchema.parse((await fixtureApi(school,sheetPath+"/open",{...teacher,method:"POST",key:randomUUID(),body:{},status:[200,201]})).payload.data);
    expect(opened.state).toBe("open");
    await context.addCookies([
      {name:performanceProduction?"__Host-madrasty-session":"madrasty-session",value:guardian.token,url:localOrigin,httpOnly:true,secure:performanceProduction,sameSite:"Lax"},
      {name:performanceProduction?"__Host-madrasty-csrf":"madrasty-csrf",value:randomUUID().replaceAll("-","")+randomUUID().replaceAll("-",""),url:localOrigin,secure:performanceProduction,sameSite:"Lax"},
      {name:"madrasty-ui-locale",value:locale,url:localOrigin,sameSite:"Lax"},
    ]);
    const page=await context.newPage();
    let intentionalOffline=false;
    if(!performanceProduction)await isolateOfflineDevHotReload(page,()=>intentionalOffline);
    const posts:{child:string;key:string|undefined;body:unknown}[]=[];
    context.on("request",request=>{
      if(request.method()!=="POST")return;
      const child=[ids.ahmed,ids.omar].find(id=>new URL(request.url()).pathname==="/api/v1"+path(id));
      if(child)posts.push({child,key:request.headers()["idempotency-key"],body:request.postDataJSON()});
    });
    const onlineRoute=(child:string)=>`/${locale}/school/children/${child}/excuse?date=${day}`;
    const stageOmar=locale==="ar"?"مسودة عمر فقط، اختبار":"Nur Omars synthetischer Entwurf";
    const stageAhmed=locale==="ar"?"مسودة أحمد فقط، اختبار":"Nur Ahmeds synthetischer Entwurf";
    const updatedAhmed=stageAhmed+(locale==="ar"?" بعد التعديل دون اتصال":" offline korrigiert");
    const reason=page.getByRole("textbox",{name:text.reason,exact:true});
    const note=page.getByRole("textbox",{name:text.note,exact:true});
    const noteAhmed="QA W12 note Ahmad "+locale,noteOmar="QA W12 note Omar "+locale,updatedNote=noteAhmed+" offline";
    const submit=page.getByRole("button",{name:text.submit,exact:true});
    async function stage(child:string,name:string,value:string,noteValue:string){
      await page.goto(onlineRoute(child),{waitUntil:"domcontentloaded"});
      await expect(page.getByRole("heading",{name,exact:true})).toBeVisible({timeout:25_000});
      await reason.fill(value);
      await page.locator(".guardian-excuse-editor details summary").click();
      await note.fill(noteValue);
      await expect(page.getByText(text.draft,{exact:true})).toHaveCount(0);
      // Confirm the actual encrypted vault has committed the correct child slot
      // before cutting the whole document's connection, not just memory state.
      await expect.poll(()=>page.evaluate(async({child,day})=>{
        const url="/attendance-vault.mjs";
        const vault=await import(url);
        const scope=await vault.activeAttendanceScope();
        if(!scope)return null;
        const record=await vault.readAttendanceVault(scope,`excuse/${child}/${day}`);
        return record?{reason:record.reason,note:record.note??""}:null;
      },{child,day}),{timeout:20_000}).toEqual({reason:value,note:noteValue});
    }
    await stage(ids.omar,second.child.displayName,stageOmar,noteOmar);
    await stage(ids.ahmed,initial.child.displayName,stageAhmed,noteAhmed);
    if(browserName==="chromium"){
      await expect.poll(()=>page.evaluate(()=>Boolean(navigator.serviceWorker.controller)),{timeout:25_000}).toBe(true);
      intentionalOffline=true;
      await context.setOffline(true);
      await expect.poll(()=>page.evaluate(()=>navigator.onLine)).toBe(false);
      await submit.click();
      await expect(page.getByRole("alert").filter({hasText:text.offline})).toBeVisible();
      await expect(reason).toHaveValue(stageAhmed);
      expect(posts).toHaveLength(0);
      expect((await snapshot(ids.ahmed)).receipts).toHaveLength(0);
      expect((await snapshot(ids.omar)).receipts).toHaveLength(0);
      await mkdir("qa-artifacts/w12-offline-excuse",{recursive:true});
      await page.screenshot({path:`qa-artifacts/w12-offline-excuse/${locale}-offline-send.png`,animations:"disabled"});

      const response=await page.goto(onlineRoute(ids.ahmed),{waitUntil:"load"});
      expect(response?.fromServiceWorker(),"offline navigation really served installed worker").toBe(true);
      await expect(page.locator("html")).toHaveAttribute("lang",locale);
      await expect(page.getByRole("heading",{name:text.offlineHeading,exact:true})).toBeVisible();
      await expect(page.getByRole("heading",{name:text.teacherHeading,exact:true})).toHaveCount(0);
      await expect(page.getByRole("button",{name:text.connectionRetry,exact:true})).toBeVisible();
      const select=async(name:string)=>{
        await page.locator(".offline-list-action").filter({hasText:name}).click();
        await expect(page.getByRole("heading",{name,exact:true})).toBeVisible();
        await expect(page.getByRole("heading",{name:text.draftHeading,exact:true})).toBeVisible();
        await expect(page.getByText(text.unsent,{exact:true})).toBeVisible();
      };
      await select(initial.child.displayName);
      await expect(reason).toHaveValue(stageAhmed);
      await expect(note).toHaveValue(noteAhmed);
      await reason.fill(updatedAhmed);
      await note.fill(updatedNote);
      await expect(page.getByText(text.saved,{exact:true})).toBeVisible();
      await page.getByRole("button",{name:text.back,exact:true}).click();
      await select(second.child.displayName);
      await expect(reason).toHaveValue(stageOmar);
      await expect(note).toHaveValue(noteOmar);
      await expect(submit).toHaveCount(0);
      await page.getByRole("button",{name:text.back,exact:true}).click();
      await select(initial.child.displayName);
      await expect(reason).toHaveValue(updatedAhmed);
      await expect(note).toHaveValue(updatedNote);
      expect(posts).toHaveLength(0);
      expect((await snapshot(ids.ahmed)).receipts).toHaveLength(0);
      await page.screenshot({path:`qa-artifacts/w12-offline-excuse/${locale}-offline-child-return.png`,animations:"disabled"});

      // Online event returns to the selected authenticated child route.
      await context.setOffline(false);
      intentionalOffline=false;
      await expect(page.locator(".school-shell")).toBeVisible({timeout:30_000});
      await expect(page).toHaveURL(url=>url.pathname.endsWith("/"+ids.ahmed+"/excuse"));
      await expect(reason).toHaveValue(updatedAhmed);
      await expect(note).toHaveValue(updatedNote);
    }else{
      // WebKit's old lane was deliberately skipped because the isolated offline
      // service worker transport is Chromium-specific. This is a genuine iOS
      // WebKit online child-isolation and signed-write test, not offline credit.
      await mkdir("qa-artifacts/w12-offline-excuse",{recursive:true});
      await page.goto(onlineRoute(ids.omar),{waitUntil:"domcontentloaded"});
      await expect(page.getByRole("heading",{name:second.child.displayName,exact:true})).toBeVisible();
      await expect(reason).toHaveValue(stageOmar);
      await expect(note).toHaveValue(noteOmar);
      await page.goto(onlineRoute(ids.ahmed),{waitUntil:"domcontentloaded"});
      await expect(page.getByRole("heading",{name:initial.child.displayName,exact:true})).toBeVisible();
      await expect(reason).toHaveValue(stageAhmed);
      await expect(note).toHaveValue(noteAhmed);
      await reason.fill(updatedAhmed);
      await note.fill(updatedNote);
      expect(posts).toHaveLength(0);
      expect((await snapshot(ids.ahmed)).receipts).toHaveLength(0);
      expect((await snapshot(ids.omar)).receipts).toHaveLength(0);
      await page.screenshot({path:`qa-artifacts/w12-offline-excuse/${locale}-webkit-online-child-return.png`,animations:"disabled"});
    }
    await expect(submit).toBeEnabled();
    expect(posts).toHaveLength(0);
    const sent=page.waitForResponse(response=>response.request().method()==="POST"&&new URL(response.url()).pathname==="/api/v1"+path(ids.ahmed));
    await submit.click();
    expect((await sent).status(),"signed CSRF-bound fixture excuse response").toBe(201);
    await expect(page.getByText(text.receipt,{exact:true})).toBeVisible({timeout:25_000});
    const received=await snapshot(ids.ahmed);
    expect(received.receipts).toHaveLength(1);
    expect(received.receipts[0]).toMatchObject({studentId:ids.ahmed,schoolDate:day,reason:updatedAhmed,note:updatedNote,state:"pending"});
    expect((await snapshot(ids.omar)).receipts).toHaveLength(0);
    expect(posts).toHaveLength(1);
    expect(posts[0]).toMatchObject({child:ids.ahmed,key:expect.stringMatching(/^[0-9a-f-]{36}$/i),body:{schoolDate:day,reason:updatedAhmed,note:updatedNote}});
    await page.reload({waitUntil:"domcontentloaded"});
    await expect(page.getByText(text.receipt,{exact:true})).toBeVisible({timeout:25_000});
    expect(posts).toHaveLength(1);
    expect((await snapshot(ids.ahmed)).receipts).toEqual(received.receipts);

    // Authorized teacher reviews actual absence row and approves the school day.
    let sheet=attendanceSheetSchema.parse((await fixtureApi(school,sheetPath,teacher)).payload.data);
    const excused=sheet.rows.find(row=>row.studentId===ids.ahmed)!;
    expect(excused.status).toBe("absent_excused");
    expect((await fixtureApi(school,`/attendance/rows/${excused.id}?detail=private`,teacher)).payload.data.excuseNote).toBe(updatedNote);
    expect((await fixtureApi(school,`/attendance/rows/${excused.id}`,teacher)).payload.data.excuseNote).toBeNull();
    const omarRow=sheet.rows.find(row=>row.studentId===ids.omar)!;
    await fixtureApi(school,`/attendance/sheets/${sheet.id}/rows`,{...teacher,method:"PATCH",key:randomUUID(),
      body:{edits:[{rowId:omarRow.id,revision:omarRow.revision,status:"present"}]}});
    sheet=attendanceSheetSchema.parse((await fixtureApi(school,sheetPath,teacher)).payload.data);
    const approved=attendanceSheetSchema.parse((await fixtureApi(school,`/attendance/sheets/${sheet.id}/approve`,{
      ...teacher,method:"POST",key:randomUUID(),body:{approvalRevision:sheet.approvalRevision,
        expectedRows:sheet.rows.map(row=>({rowId:row.id,revision:row.revision}))}
    })).payload.data);
    expect(approved.state).toBe("approved");
    const historyPath=`/children/${ids.ahmed}/attendance?from=${day}&to=${day}`;
    const history=familyAttendanceHistory.parse((await fixtureApi(school,historyPath,guardian)).payload.data);
    expect(history.entries).toHaveLength(1);
    expect(history.entries[0]).toMatchObject({studentId:ids.ahmed,schoolDate:day,status:"absent_excused"});
    await page.goto(`/${locale}/school/children/${ids.ahmed}/attendance?period=custom&from=${day}&to=${day}`,{waitUntil:"domcontentloaded"});
    await expect(page.locator(".guardian-attendance-history").getByText(text.history,{exact:true})).toBeVisible({timeout:25_000});
    await page.screenshot({path:`qa-artifacts/w12-offline-excuse/${locale}-approved-history.png`,animations:"disabled"});
    expect(posts).toHaveLength(1);
    const otherGuardian=await school.bearer("guardian-other","guardian");
    await fixtureApi(school,path(ids.ahmed)+"?date="+day,{token:otherGuardian,persona:"guardian",status:[403,404]});
  }finally{await context.setOffline(false);await context.close();await school.close();}
});

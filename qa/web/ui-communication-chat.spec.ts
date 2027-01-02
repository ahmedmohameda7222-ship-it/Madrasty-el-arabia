import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { schoolFixtures, type FixtureSchool } from "../fixtures/school";
import { setUpCalendar } from "../fixtures/calendar";
import { schoolClock } from "../fixtures/clock";
import { calendarWorkspaceSchema, schoolEventEntry } from "../../packages/contracts/src/comms/schoolPublishing";
import { fixtureApi } from "../support/api";
import {fixtureEmail, localOrigin, performanceProduction} from "../support/target";

test("direct chat presents sent and received bubbles and compact actions", async ({page})=>{
  test.setTimeout(120000);
  const school=schoolFixtures();
  try {
    await school.seed();
    const admin=await school.bearer("admin","admin");
    await setUpCalendar(school,admin);
    const guardian=await school.bearer("guardian-de","guardian");
    const teacher=await school.bearer("teacher","teacher");
    const contacts=(await fixtureApi(school,"/directory",{token:guardian})).payload.data;
    const target=contacts.find((c:{displayName:string})=>c.displayName==="يوسف عبد الرحمن محمود").target;
    const thread=(await fixtureApi(school,"/threads",{token:guardian,persona:"guardian",method:"POST",key:randomUUID(),body:{target}})).payload.data.threadId;
    for(const [token,persona,body] of [[guardian,"guardian","Hallo Schule"],[teacher,"teacher","Guten Tag"]] as const){
      const id=randomUUID();
      const sent=await fixtureApi(school,`/threads/${thread}/messages`,{token,persona,method:"POST",key:id,status:201,body:{clientMessageId:id,body}});
      if(persona==="guardian")await fixtureApi(school,`/threads/${thread}/messages/${sent.payload.data.id}/reaction`,{token:teacher,persona:"teacher",method:"PUT",body:{emoji:"👍"}});
    }
    await signInForWrite(page,school,"guardian-de");
    await page.setViewportSize({width:390,height:844});
    // Sign-in may still be finishing its client-side redirect. Use the actual
    // inbox navigation after the authenticated shell has rendered.
    await expect(page.locator(".school-content")).toBeVisible({timeout:20000});
    const inbox=page.locator('a[href="/de/school/messages"]').first();
    await expect(inbox).toBeVisible({timeout:20000});
    await inbox.click();
    await expect(page.getByRole("heading",{name:"Kontakt",exact:true})).toHaveCount(1);
    await expect(page.locator(".comms-inbox-heading h2")).toHaveCount(0);
    await expect(page.getByRole("link",{name:"Neue Nachricht",exact:true})).toBeVisible();
    await expect(page.getByRole("button",{name:"Suchen",exact:true})).toHaveCount(0);
    const row=page.locator(".comms-thread-row").filter({has:page.locator('small', {hasText:"Guten Tag"})});
    await expect(row).toBeVisible({timeout:20000});
    await row.click();
    await expect.poll(()=>new URL(page.url()).searchParams.get("thread")).toBe(thread);
    await expect(page.locator(".comms-message[data-own=true]").filter({hasText:"Hallo Schule"})).toBeVisible({timeout:20000});
    await expect(page.locator(".comms-message[data-own=false]").filter({hasText:"Guten Tag"})).toBeVisible();
    await expect(page.locator(".comms-day-divider")).toHaveCount(1);
    await expect(page.locator(".comms-message-actions[open]")).toHaveCount(0);
    await expect(page.getByRole("button",{name:"👍 1",exact:true})).toBeVisible();
    const footer=page.locator(".comms-message-footer").first();
    const layout=await footer.evaluate(el=>{const stamp=el.querySelector(".comms-message-time")!.getBoundingClientRect(),actions=el.querySelector("summary")!.getBoundingClientRect();return {gap:Math.abs(stamp.y+stamp.height/2-actions.y-actions.height/2),target:actions.height};});
    expect(layout.gap,"timestamp and actions share the same compact row").toBeLessThanOrEqual(8);
    expect(layout.target).toBeGreaterThanOrEqual(44);
    const timestamp=footer.locator(".comms-message-actions>summary");
    await expect(timestamp).not.toContainText("⋯");
    await expect(timestamp).toHaveAccessibleName(/Nachrichtenoptionen · /);
    await timestamp.focus();
    await timestamp.press("Enter");
    await expect(footer.locator(".comms-message-actions")).toHaveAttribute("open","");
    await expect(footer.getByRole("button",{name:"Text kopieren"})).toBeVisible();
    await timestamp.press("Enter");
    await expect(footer.locator(".comms-message-actions")).not.toHaveAttribute("open","");
    await expect(page.locator(".comms-composer textarea")).toBeVisible();
    await expect(page.locator(".school-nav")).toBeHidden();
    await expect(page.locator(".school-header")).toBeHidden();
    await expect(page.locator(".school-header .account-settings-action")).toBeHidden();
    const area=page.locator(".comms-message-area");
    const composer=page.locator(".comms-composer");
    expect((await area.boundingBox())!.height,"timeline uses remaining screen").toBeGreaterThan(460);
    for(const height of [844,480]){
      await page.setViewportSize({width:390,height});
      await expect.poll(async()=>{const a=await area.boundingBox(),c=await composer.boundingBox();return !!a&&!!c&&a.height>=80&&c.y+c.height<=height+1;}).toBe(true);
      expect(await page.locator(".school-content").evaluate(el=>el.scrollHeight-el.clientHeight)).toBeLessThanOrEqual(1);
    }
    await page.setViewportSize({width:390,height:844});
    await composer.locator("textarea").fill("QA gallery retains draft");
    await page.getByRole("button",{name:"Kontaktinformationen",exact:true}).click();
    const profile=page.getByRole("dialog",{name:"Kontaktinformationen"});
    await expect(profile.getByText("يوسف عبد الرحمن محمود",{exact:true})).toBeVisible();
    await profile.getByRole("button",{name:"Schließen",exact:true}).click();
    await expect(composer.locator("textarea")).toHaveValue("QA gallery retains draft");
    const optionsTrigger=page.locator(".comms-thread-toolbar").getByRole("button",{name:"Chat-Optionen",exact:true});
    await expect(optionsTrigger).toBeVisible();
    await expect(page.locator(".comms-chat-options")).not.toBeVisible();
    const beforeOptions=(await area.boundingBox())!.height;
    await optionsTrigger.click();
    const optionsSheet=page.getByRole("dialog",{name:"Chat-Optionen",exact:true});
    await expect(optionsSheet).toBeVisible();
    const profileEntry=optionsSheet.getByRole("link",{name:"Profil",exact:true});
    await expect(profileEntry).toBeVisible();
    expect(new URL((await profileEntry.getAttribute("href"))!,localOrigin).searchParams.get("returnTo")).toBe("/de/school/messages?thread="+thread);
    expect((await area.boundingBox())!.height).toBe(beforeOptions);
    await optionsSheet.getByRole("button",{name:"Geteilte Medien",exact:true}).click();
    const gallery=page.getByRole("dialog",{name:"Geteilte Medien"});
    await expect(gallery).toBeVisible();
    await expect(gallery.getByText("Keine geteilten Medien in dieser Unterhaltung.")).toBeVisible();
    await gallery.getByRole("button",{name:"Schließen",exact:true}).click();
    await expect(composer.locator("textarea")).toHaveValue("QA gallery retains draft");
    await optionsSheet.getByRole("button",{name:"Schließen",exact:true}).click();
    await expect(optionsTrigger).toBeFocused();
    await expect(optionsSheet).not.toBeVisible();
    await composer.locator("textarea").fill("");
    await page.setViewportSize({width:1280,height:840});
    await expect(page.locator(".comms-split-sidebar")).toBeVisible();
    await expect(page.locator(".comms-split-sidebar .comms-thread-row[aria-current=page]")).toBeVisible();
    await expect(composer.locator("textarea")).toBeVisible();
    await page.setViewportSize({width:390,height:844});
    await expect(page.locator(".comms-split-sidebar")).toHaveCount(0);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);
    mkdirSync("qa-artifacts/ui-after",{recursive:true});
    await page.screenshot({path:"qa-artifacts/ui-after/communication-chat-de-390.png",animations:"disabled"});
    // Parent archive action is retired; existing historical preferences remain untouched.
    await optionsTrigger.click();
    await expect(optionsSheet.getByRole("button",{name:"Für mich archivieren",exact:true})).toHaveCount(0);
    await optionsSheet.getByRole("button",{name:"Schließen",exact:true}).click();
    await page.locator(".comms-thread-toolbar a.comms-icon-button").click();
    await expect(row).toBeVisible({timeout:20000});await row.click();
    await expect.poll(()=>new URL(page.url()).searchParams.get("thread")).toBe(thread);
    const caller=new URL(page.url()).pathname+new URL(page.url()).search;
    await optionsTrigger.click();
    const archivedProfile=optionsSheet.getByRole("link",{name:"Profil",exact:true});
    await expect(archivedProfile).toBeVisible();
    expect(new URL((await archivedProfile.getAttribute("href"))!,localOrigin).searchParams.get("returnTo")).toBe(caller);
    await archivedProfile.click();
    await expect(page).toHaveURL(url=>url.pathname==="/de/account/profile",{timeout:30000});
    const back=page.locator(".school-header-context .more-back-link:visible, .school-content > .more-back-link:visible, .shell-context-back .more-back-link:visible");
    await expect(back).toHaveCount(1);
    await expect(back).toHaveAttribute("href",caller);
    await back.click();
    await expect(page).toHaveURL(new URL(caller,localOrigin).href,{timeout:30000});
    await expect(page.locator(".comms-message[data-own=false]").filter({hasText:"Guten Tag"})).toBeVisible();
    await page.locator(".comms-thread-toolbar a.comms-icon-button").click();
    await expect(row).toBeVisible({timeout:20000});
  }finally{await school.close();}
});

test("guardian contact picker searches the complete authorized directory without exposing unrelated teachers",async({page,context})=>{
  const school=schoolFixtures();
  try{
    await school.seed();
    const admin=await school.bearer("admin","admin");
    await setUpCalendar(school,admin);
    const guardian=await school.bearer("guardian-de","guardian");
    await context.addCookies([{name:performanceProduction?"__Host-madrasty-session":"madrasty-session",value:guardian,url:localOrigin,httpOnly:true,secure:performanceProduction,sameSite:"Lax"}]);
    await page.setViewportSize({width:320,height:844});
    await page.goto("/de/school/messages");
    await page.getByRole("link",{name:/^(Neue Nachricht|Unterhaltung beginnen)$/}).click();
    await expect(page.getByRole("button",{name:"Meine Kontakte"})).toHaveCount(0);
    await expect(page.locator(".comms-people-group h2").first()).toHaveText("Lehrkräfte meiner Kinder");
    await expect(page.locator(".comms-person-row").filter({hasText:"Johannes Peter Schneider"})).toHaveCount(0);
    await expect(page.getByRole("button",{name:"Alle Personen"})).toHaveCount(0);
    const unrelated="Johannes Peter Schneider";
    const search=page.getByRole("searchbox",{name:"Person suchen"});
    const deniedSearch=page.waitForResponse(r=>new URL(r.url()).pathname==="/api/v1/directory"&&new URL(r.url()).searchParams.get("query")===unrelated&&new URL(r.url()).searchParams.get("view")==="mine"&&r.ok());
    await search.fill(unrelated);
    expect((await (await deniedSearch).json()).data).toEqual([]);
    await expect(page.locator(".comms-person-row").filter({hasText:unrelated})).toHaveCount(0);
    const allowed="يوسف عبد الرحمن محمود";
    const allowedSearch=page.waitForResponse(r=>new URL(r.url()).pathname==="/api/v1/directory"&&new URL(r.url()).searchParams.get("query")===allowed&&new URL(r.url()).searchParams.get("view")==="mine"&&r.ok());
    await search.fill(allowed);
    expect((await (await allowedSearch).json()).data.map((row:{displayName:string})=>row.displayName)).toEqual([allowed]);
    await expect(page.locator(".comms-person-row").filter({hasText:allowed})).toBeVisible();
    await expect(page.locator(".comms-person-row")).toHaveCount(1);
    // Same-query foreground refresh must not replace the visible directory with a skeleton.
    // Hold only the real matching fetch at the page boundary. This also works
    // when a browser service worker makes Playwright network routes invisible.
    await page.bringToFront();
    await page.evaluate(()=>{
      const original=window.fetch;
      let release!:()=>void;
      const gate=new Promise<void>(resolve=>{release=resolve;});
      const state={started:false,restore:()=>{window.fetch=original;release();}};
      (window as typeof window & {__qaDirectoryRefresh?:typeof state}).__qaDirectoryRefresh=state;
      window.fetch=async(input,init)=>{
        const url=new URL(typeof input==="string"?input:input instanceof URL?input.href:input.url,location.origin);
        if(url.pathname==="/api/v1/directory"&&url.searchParams.get("view")==="mine"&&url.searchParams.get("query")==="يوسف عبد الرحمن محمود"){
          state.started=true;await gate;
        }
        return original.call(window,input,init);
      };
      window.dispatchEvent(new Event("focus"));
    });
    try{
      await expect.poll(()=>page.evaluate(()=>(window as typeof window & {__qaDirectoryRefresh?:{started:boolean}}).__qaDirectoryRefresh?.started)).toBe(true);
      await expect(page.locator(".comms-person-row").filter({hasText:"يوسف عبد الرحمن محمود"})).toBeVisible({timeout:1500});
      await expect(page.locator(".comms-directory [data-async-state=loading]")).toHaveCount(0);
    }finally{await page.evaluate(()=>(window as typeof window & {__qaDirectoryRefresh?:{restore:()=>void}}).__qaDirectoryRefresh?.restore());}
    expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);
    mkdirSync("qa-artifacts/ui-after",{recursive:true});
    await page.screenshot({path:"qa-artifacts/ui-after/communication-directory-de-320.png",animations:"disabled"});
  }finally{await school.close();}
});


test("announcement draft survives changing tabs without selecting recipients automatically",async({page,context})=>{
  const school=schoolFixtures();
  try{
    await school.seed();
    const admin=await school.bearer("admin","admin");
    await setUpCalendar(school,admin);
    await context.addCookies([{name:performanceProduction?"__Host-madrasty-session":"madrasty-session",value:admin,url:localOrigin,httpOnly:true,secure:performanceProduction,sameSite:"Lax"}]);
    await page.setViewportSize({width:390,height:844});
    await page.goto("/de/school/more/broadcasts");
    await expect(page.getByRole("button",{name:"Veröffentlichte Mitteilungen",exact:true})).toHaveAttribute("aria-pressed","true");
    await page.getByRole("button",{name:"Neue Mitteilung",exact:true}).click();
    await expect(page.getByLabel("Zielgruppe")).toHaveValue("");
    await page.getByLabel("Titel",{exact:true}).fill("Unpublished QA draft");
    await page.getByRole("button",{name:"Veröffentlichte Mitteilungen"}).click();
    await page.getByRole("button",{name:"Neue Mitteilung"}).click();
    await expect(page.getByLabel("Zielgruppe")).toHaveValue("");
    await expect(page.getByLabel("Titel",{exact:true})).toHaveValue("Unpublished QA draft");
    await expect(page.getByRole("button",{name:"Vorschau erstellen"})).toBeDisabled();
  }finally{await school.close();}
});


test("calendar detail returns to the same month, day and class filter",async({page,context})=>{
  const school=schoolFixtures();
  try{
    await school.seed();
    const admin=await school.bearer("admin","admin");
    const {apple}=await setUpCalendar(school,admin);
    const guardian=await school.bearer("guardian-de","guardian");
    const day=schoolClock.day;
    const title="QA event for calendar return "+randomUUID().slice(0,8);
    const event=(await fixtureApi(school,"/events",{token:admin,persona:"admin",method:"POST",key:randomUUID(),body:{audience:{kind:"class",classId:apple.id},sourceLocale:"de",copy:{de:{title,body:"Test"}},timing:{start:{date:day,time:null},end:null,allDay:true}},status:[200,201]})).payload.data;
    await fixtureApi(school,"/events/"+event.id,{token:admin,persona:"admin",method:"PATCH",key:randomUUID(),body:{action:"publish",revision:event.revision}});
    await context.addCookies([{name:performanceProduction?"__Host-madrasty-session":"madrasty-session",value:guardian,url:localOrigin,httpOnly:true,secure:performanceProduction,sameSite:"Lax"}]);
    await page.setViewportSize({width:390,height:844});
    const params=new URLSearchParams({month:day.slice(0,7),day,classId:apple.id});
    await page.goto("/de/school/messages?section=calendar&"+params);
    await expect(page).toHaveURL(/\/school\/calendar\?/);
    await expect(page.locator(".school-nav [aria-current=page]")).toHaveText("Kalender");
    const agendaEntry=page.locator(`a.calendar-agenda-row[href*="item=${event.id}"]`);
    await expect(agendaEntry).toContainText(title);
    await agendaEntry.click();
    await expect(page.getByRole("heading",{name:title,exact:true})).toBeVisible();
    // The detail and list share the same pathname. Wait for the list navigation
    // itself to finish, not merely a URL regex that already matches the detail.
    async function expectReturn(target:Page){
      await expect.poll(()=>new URL(target.url()).searchParams.has("item")).toBe(false);
      await expect(target.locator(".school-month-grid[data-calendar-ready=true]")).toBeVisible();
      await expect(target.getByRole("link",{name:"Zurück zum Kalender",exact:true})).toHaveCount(0);
      const returned=new URL(target.url());
      expect(returned.pathname).toBe("/de/school/calendar");
      for(const [key,value] of params)assertContext(returned.searchParams,key,value);
    }
    await page.getByRole("link",{name:"Zurück zum Kalender",exact:true}).click();
    await expectReturn(page);
    const legacy="/de/school/more/events?item="+event.id+"&"+params;
    const redirect=await page.request.get(legacy,{maxRedirects:0});
    expect(redirect.status()).toBe(307);
    const destination=new URL(redirect.headers().location!,localOrigin);
    expect(destination.pathname).toBe("/de/school/calendar");
    assertContext(destination.searchParams,"item",event.id);
    for(const [key,value] of params)assertContext(destination.searchParams,key,value);
    // Exercise a real external bookmark in an independent browser document,
    // so it cannot race with the preceding client-side calendar return.
    const bookmark=await context.newPage();
    try{
      await bookmark.setViewportSize({width:390,height:844});
      await bookmark.goto(legacy);
      await expect.poll(()=>new URL(bookmark.url()).searchParams.get("item")).toBe(event.id);
      await expect(bookmark).toHaveURL(/\/school\/calendar\?/);
      for(const [key,value] of params)assertContext(new URL(bookmark.url()).searchParams,key,value);
      await expect(bookmark.getByRole("heading",{name:title,exact:true})).toBeVisible();
      await bookmark.getByRole("link",{name:"Zurück zum Kalender",exact:true}).click();
      await expectReturn(bookmark);
    }finally{await bookmark.close();}
  }finally{await school.close();}
});
function assertContext(params:URLSearchParams,key:string,value:string){expect(params.get(key)).toBe(value);}

test("calendar month stays interactive when summary fails and Today updates both date fields atomically",async({page,context})=>{
  const school=schoolFixtures();
  try{
    await school.seed();
    const admin=await school.bearer("admin","admin");
    const {apple}=await setUpCalendar(school,admin);
    const token=await school.bearer("guardian-de","guardian");
    await context.addCookies([{name:performanceProduction?"__Host-madrasty-session":"madrasty-session",value:token,url:localOrigin,httpOnly:true,secure:performanceProduction,sameSite:"Lax"}]);
    await page.setViewportSize({width:390,height:844});
    await page.goto("/de/school/calendar?classId="+apple.id);
    const grid=page.locator(".school-month-grid");
    await expect(grid).toHaveAttribute("data-calendar-ready","true");
    const today=await grid.locator("[aria-current=date]").getAttribute("aria-label");
    expect(today).toBeTruthy();
    await page.evaluate(()=>{
      const original=window.fetch;
      let fail=true;
      window.fetch=async(input,init)=>{
        const url=new URL(typeof input==="string"?input:input instanceof URL?input.href:input.url,location.origin);
        if(fail&&url.pathname==="/api/v1/comms/calendar"&&url.searchParams.get("projection")==="workspace"){fail=false;throw new TypeError("QA transient calendar connection failure");}
        return original(input,init);
      };
      const replace=history.replaceState.bind(history);
      document.documentElement.dataset.qaCalendarWrites="0";
      history.replaceState=(state,title,url)=>{
        if(state===null&&url!=null&&new URL(url,location.href).pathname.endsWith("/school/calendar"))
          document.documentElement.dataset.qaCalendarWrites=String(Number(document.documentElement.dataset.qaCalendarWrites??"0")+1);
        replace(state,title,url);
      };
    });
    await page.getByRole("button",{name:"Nächster Monat",exact:true}).click();
    await expect(grid).toHaveAttribute("data-month",schoolClock.nextMonth);
    const error=page.locator(".comms-calendar [data-async-state=error]");
    await expect(error).toBeVisible();
    await expect(grid.getByRole("button").first()).toBeEnabled();
    await error.getByRole("button",{name:"Erneut versuchen"}).click();
    await expect(grid).toHaveAttribute("data-calendar-ready","true");
    await page.evaluate(()=>document.documentElement.dataset.qaCalendarWrites="0");
    await page.getByRole("button",{name:"Heute",exact:true}).click();
    await expect(grid).toHaveAttribute("data-month",schoolClock.month);
    await expect(grid.locator("[aria-current=date]")).toHaveAttribute("aria-pressed","true");
    await expect(page.locator("html")).toHaveAttribute("data-qa-calendar-writes","1");
    await expect.poll(()=>new URL(page.url()).searchParams.get("day")).toBe(schoolClock.day);
    expect(new URL(page.url()).searchParams.get("classId")).toBe(apple.id);
  }finally{await school.close();}
});



test("a touch long press exposes message actions and copies the actual message text",async({page,context})=>{
  const school=schoolFixtures();
  try{
    await school.seed();
    const admin=await school.bearer("admin","admin");
    await setUpCalendar(school,admin);
    const guardian=await school.bearer("guardian-de","guardian");
    const contacts=(await fixtureApi(school,"/directory",{token:guardian,persona:"guardian"})).payload.data;
    const target=contacts.find((c:{displayName:string})=>c.displayName==="يوسف عبد الرحمن محمود").target;
    const thread=(await fixtureApi(school,"/threads",{token:guardian,persona:"guardian",method:"POST",key:randomUUID(),body:{target}})).payload.data.threadId;
    const body="Diese Nachricht soll kopiert werden.";
    const id=randomUUID();
    await fixtureApi(school,`/threads/${thread}/messages`,{token:guardian,persona:"guardian",method:"POST",key:id,status:201,body:{clientMessageId:id,body}});
    // The OS clipboard is outside browser automation's control. Observe the
    // real writeText invocation at that browser boundary, not a UI-only toast.
    await page.addInitScript(()=>{
      Object.defineProperty(navigator,"clipboard",{configurable:true,value:{
        writeText:async(value:string)=>{document.documentElement.dataset.qaCopied=value;},
      }});
    });
    await context.addCookies([{name:performanceProduction?"__Host-madrasty-session":"madrasty-session",value:guardian,url:localOrigin,httpOnly:true,secure:performanceProduction,sameSite:"Lax"}]);
    await page.setViewportSize({width:390,height:844});
    await page.goto("/de/school/messages?thread="+thread);
    const bubble=page.locator(".comms-message[data-own=true]").filter({hasText:body});
    await expect(bubble).toBeVisible();
    const actions=bubble.locator(".comms-message-actions");
    await expect(actions).not.toHaveAttribute("open","");
    const message=bubble.getByText(body,{exact:true});
    await message.dispatchEvent("pointerdown",{pointerType:"touch",pointerId:1,isPrimary:true,button:0,clientX:200,clientY:200});
    await expect(actions).toHaveAttribute("open","");
    await message.dispatchEvent("pointerup",{pointerType:"touch",pointerId:1,isPrimary:true,button:0});
    await bubble.getByRole("button",{name:"Text kopieren"}).click();
    await expect(page.locator("html")).toHaveAttribute("data-qa-copied",body);
    await actions.locator(":scope > summary").click();
    await expect(actions).not.toHaveAttribute("open","");
    await message.dispatchEvent("contextmenu",{button:2});
    await expect(actions).toHaveAttribute("open","");
    await expect(bubble.getByRole("button",{name:"Text kopieren"})).toBeVisible();
  }finally{await school.close();}
});


test("mobile chat composer keeps media actions collapsed until requested",async({context})=>{
  test.setTimeout(120_000);
  const school=schoolFixtures();
  try{
    await school.seed();
    const admin=await school.bearer("admin","admin");
    await setUpCalendar(school,admin);
    const guardian=await school.bearer("guardian-ar","guardian");
    const contacts=(await fixtureApi(school,"/directory",{token:guardian,persona:"guardian"})).payload.data;
    const target=contacts.find((c:{displayName:string})=>c.displayName==="يوسف عبد الرحمن محمود").target;
    const thread=(await fixtureApi(school,"/threads",{token:guardian,persona:"guardian",method:"POST",key:randomUUID(),body:{target}})).payload.data.threadId;
    // This guardian/teacher pair is separate from the preceding chat fixtures.
    const initialMessages=await fixtureApi(school,`/threads/${thread}/messages?limit=30`,{token:guardian,persona:"guardian"});
    expect(initialMessages.payload.data,"empty-state fixture must really be empty").toEqual([]);
    await context.addCookies([{name:performanceProduction?"__Host-madrasty-session":"madrasty-session",value:guardian,url:localOrigin,httpOnly:true,secure:performanceProduction,sameSite:"Lax"}]);
    for(const scenario of [
      {locale:"de",width:390,attach:"Anhang hinzufügen",voice:"Sprachnachricht aufnehmen",send:"Senden",permission:"Erlaube den Zugriff auf das Mikrofon",close:"Schließen",actions:["Foto auswählen","Foto aufnehmen"]},
      {locale:"ar",width:320,attach:"إضافة مرفق",voice:"تسجيل رسالة صوتية",send:"إرسال",permission:"اسمح بالميكروفون",close:"إغلاق",actions:["اختيار صورة","تصوير"]},
    ] as const){
      // Isolate both hardware boundaries. Headless WebKit may deny AudioContext
      // construction before getUserMedia, or recreate the native MediaDevices wrapper.
      // Keep the real capture/controller path and verify its request and cleanup.
      const page=await context.newPage();
      try {
      page.setDefaultTimeout(15000);
      page.setDefaultNavigationTimeout(30000);
      console.info("Composer scenario",scenario.locale,"initial navigation");
      await page.setViewportSize({width:scenario.width,height:844});
      await page.addInitScript(()=>Object.defineProperty(navigator,"userAgent",{configurable:true,get:()=>"Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148"}));
      await page.goto("/"+scenario.locale+"/school/messages?thread="+thread);
      await expect(page.locator("html")).toHaveAttribute("lang",scenario.locale);
      const composer=page.locator(".comms-composer");
      const input=composer.locator("textarea");
      await expect(input).toBeVisible();
      await expect(page.locator(".school-shell")).toHaveAttribute("data-platform","ios");
      await expect(page.locator(".school-shell")).toHaveAttribute("data-view","thread");
      await expect(page.locator(".school-content")).toHaveCSS("padding-bottom","0px");
      await expect(page.locator(".comms-empty-thread")).toHaveText(scenario.locale==="ar"?"لا توجد رسائل بعد":"Noch keine Nachrichten");
      const mic=composer.getByRole("button",{name:scenario.voice,exact:true});
      const send=composer.getByRole("button",{name:scenario.send,exact:true});
      await expect(mic).toBeEnabled();
      await expect(send).toHaveCount(0);
      await page.evaluate(()=>{
        const state={opened:0,requests:0,closed:0,constraints:null as MediaStreamConstraints|null};
        Object.defineProperty(window,"__qaDeniedMicrophone",{configurable:true,value:state});
        const mediaDevices={getUserMedia:async(constraints:MediaStreamConstraints)=>{
          state.requests++;state.constraints=constraints;
          throw new DOMException("QA permission denied","NotAllowedError");
        }};
        class DeniedAudioContext {
          sampleRate=48000;
          constructor(){state.opened++;}
          resume(){return Promise.resolve();}
          close(){state.closed++;return Promise.resolve();}
        }
        Object.defineProperty(navigator,"mediaDevices",{configurable:true,value:mediaDevices});
        Object.defineProperty(window,"AudioContext",{configurable:true,value:DeniedAudioContext});
        if(navigator.mediaDevices!==mediaDevices || window.AudioContext!==DeniedAudioContext as unknown as typeof AudioContext)
          throw new Error("QA hardware boundary was not installed");
      });
      console.info("Composer scenario",scenario.locale,"microphone denial");
      await mic.click();
      await expect.poll(()=>page.evaluate(()=>(window as Window & {__qaDeniedMicrophone?:unknown}).__qaDeniedMicrophone)).toEqual({
        opened:1,requests:1,closed:1,constraints:{audio:{channelCount:1},video:false},
      });
      await expect(composer.getByRole("alert")).toContainText(scenario.permission);
      await expect(mic).toBeEnabled();
      await input.fill("QA unsent draft");
      await expect(send).toBeEnabled();
      await expect(mic).toHaveCount(0);
      await input.fill("   ");
      await expect(mic).toBeEnabled();
      await input.fill("QA unsent draft");
      console.info("Composer scenario",scenario.locale,"attachment modal");
      // A shown modal makes the background trigger inert and hides it from the accessibility tree.
      // Inspect the same trigger DOM node while the modal is open, not its unavailable role query.
      const toggle=composer.locator(".comms-attach-button");
      await expect(toggle).toHaveAttribute("aria-label",scenario.attach);
      await expect(toggle).toHaveAttribute("aria-expanded","false");
      const sheet=composer.locator(".comms-attachment-sheet");
      await expect(sheet).toBeHidden();
      await expect(composer.locator(".comms-camera-shortcut")).toBeVisible();
      expect((await composer.boundingBox())!.height,"idle composer must leave room for chat messages").toBeLessThanOrEqual(180);
      await toggle.click();
      await expect(sheet).toBeVisible();
      await expect(sheet).toHaveJSProperty("open",true);
      await expect(toggle).toHaveAttribute("aria-expanded","true");
      for(const action of scenario.actions)await expect(sheet.getByRole("button",{name:action,exact:true})).toBeVisible();
      await expect(sheet.locator(".comms-attachment-options button")).toHaveCount(2);
      await sheet.getByRole("button",{name:scenario.close,exact:true}).click();
      await expect(toggle).toHaveAttribute("aria-expanded","false");
      await expect(input).toHaveValue("QA unsent draft");
      await expect(sheet).toBeHidden();
      expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);
      console.info("Composer scenario",scenario.locale,"profile return");
      const threadPath="/"+scenario.locale+"/school/messages?thread="+thread;
      await expect(page.locator(".school-header")).toBeHidden();
      await page.locator(".comms-thread-options-trigger").click();
      const profileEntry=page.locator(".comms-chat-options .comms-profile-menu-action");
      await expect(profileEntry).toBeVisible();
      expect(new URL((await profileEntry.getAttribute("href"))!,localOrigin).searchParams.get("returnTo")).toBe(threadPath);
      await page.evaluate(()=>Object.defineProperty(window,"__qaProfileDraftDocument",{value:"same-document",configurable:true}));
      await profileEntry.click();
      await expect(page).toHaveURL(/\/account\/profile\?/, {timeout:30000});
      expect(await page.evaluate(()=>(window as Window & {__qaProfileDraftDocument?:string}).__qaProfileDraftDocument)).toBe("same-document");
      const back=page.locator(".school-header a.more-back-link:visible, #school-content a.more-back-link:visible").first();
      await expect(back).toHaveAttribute("href",threadPath);
      await back.click();
      await expect(page).toHaveURL(new URL(threadPath,localOrigin).href,{timeout:30000});
      await expect(input).toHaveValue("QA unsent draft");
      } finally { await page.close(); }
    }
  }finally{await school.close();}
});


// Exercise the same password sign-in flow as actual users.
async function signInForWrite(page:Page,school:FixtureSchool,principal:"admin"|"guardian-de"|"guardian-other"){
  await page.goto("/de/account/sign-in");
  await page.locator('input[name="email"]').fill(fixtureEmail(school.run,principal));
  await page.locator('input[name="password"]').fill(school.password);
  await page.getByRole("button",{name:"Anmelden",exact:true}).click();
  await expect(page).toHaveURL(/\/de\/school\/home(?:\?.*)?$/, {timeout:20000});
}

// The canonical page loads authorization asynchronously. Require a real
// successful publishing-options read and the actual Admin shell before
// exercising its CTA; legacy alias redirects are covered by mobile sections.
async function openAdminNewsFeed(page:Page){
  const [options]=await Promise.all([
    page.waitForResponse(r=>new URL(r.url()).pathname==="/api/v1/school/publishing-options"&&r.request().method()==="GET",{timeout:30000}),
    page.goto("/de/school/more/updates",{waitUntil:"domcontentloaded"}),
  ]);
  expect(options.ok(),"current publishing-options request must succeed").toBe(true);
  expect((await options.json()).data.schoolWide).toBe(true);
  await expect(page).toHaveURL(/\/de\/school\/more\/updates(?:\?|$)/,{timeout:30000});
  await expect(page.locator(".school-shell")).toHaveAttribute("data-persona","admin",{timeout:30000});
}

test("private attachment staging never appears in feed; canonical news publishes and withdraws exactly once",async({page})=>{
  test.setTimeout(90000);
  const school=schoolFixtures();
  try{
    await school.seed();
    const admin=await school.bearer("admin","admin");
    await setUpCalendar(school,admin);
    const guardian=await school.bearer("guardian-de","guardian");
    await signInForWrite(page,school,"admin");
    await page.setViewportSize({width:390,height:844});
    await openAdminNewsFeed(page);
    const create=page.locator("#admin-news-create");
    await expect(create).toHaveAttribute("href","/de/school/more/news?create=1&from=updates",{timeout:30000});
    await create.click();
    await expect(page).toHaveURL(/\/school\/more\/news\?create=1&from=updates$/,{timeout:30000});
    const title="QA draft "+randomUUID().slice(0,8);
    await page.getByRole("combobox",{name:"Zielgruppe",exact:true}).selectOption("school");
    await page.getByLabel("Titel",{exact:true}).fill(title);
    await page.getByLabel("Text",{exact:true}).fill("Nur synthetische Testdaten.");
    await page.getByRole("button",{name:"Vorschau",exact:true}).click();
    const saveResponse=page.waitForResponse(r=>r.url().endsWith("/api/v1/news")&&r.request().method()==="POST");
    await page.getByRole("button",{name:"Anhang hinzufügen (optional)",exact:true}).click();
    const staged=await saveResponse;expect(staged.status(),"private attachment preparation must succeed").toBe(201);
    const draft=(await staged.json()).data;
    const feed=async()=> (await fixtureApi(school,"/comms/feed?limit=25&locale=de&filter=news",{token:guardian,persona:"guardian"})).payload.data;
    expect((await feed()).some((item:{title:string})=>item.title===title)).toBe(false);
    await page.getByRole("button",{name:"Veröffentlichen",exact:true}).click();
    await expect(page.getByRole("status").filter({hasText:"Veröffentlicht."})).toBeVisible();
    expect((await feed()).filter((item:{title:string})=>item.title===title)).toHaveLength(1);
    await page.getByRole("button",{name:"Fertig",exact:true}).click();
    const row=page.locator("article.comms-feed-card").filter({hasText:title});
    await row.locator(`a[href*="item=${draft.id}"]`).click();
    await page.getByRole("button",{name:"Bearbeiten",exact:true}).click();
    await page.getByRole("button",{name:"Zurückziehen",exact:true}).click();
    await page.getByRole("dialog",{name:"Soll der Beitrag zurückgezogen werden?"}).getByRole("button",{name:"Zurückziehen",exact:true}).click();
    await expect(page.getByRole("status").filter({hasText:"Zurückgezogen."})).toBeVisible();
    expect((await feed()).some((item:{title:string})=>item.title===title)).toBe(false);
  }finally{await school.close();}
});

test("ordinary Admin news publishes directly without staging and withdraws the exact class-scoped receipt",async({page})=>{
  test.setTimeout(90000);
  const school=schoolFixtures();
  try{
    await school.seed();
    const admin=await school.bearer("admin","admin");
    const {apple}=await setUpCalendar(school,admin);
    const guardian=await school.bearer("guardian-de","guardian");
    const outsider=await school.bearer("guardian-other","guardian");
    const teacher=await school.bearer("teacher","teacher");
    const title="QA direct "+randomUUID().slice(0,8),body="Nur synthetische Testdaten.";
    const content={audience:{kind:"class",classId:apple.id},sourceLocale:"de",copy:{de:{title,body}}};
    await fixtureApi(school,"/news/publish",{token:teacher,persona:"teacher",method:"POST",key:randomUUID(),body:{content},status:403});
    await fixtureApi(school,"/news/publish",{token:guardian,persona:"guardian",method:"POST",key:randomUUID(),body:{content},status:403});
    const feed=async(token:string)=>(await fixtureApi(school,"/comms/feed?limit=25&locale=de&filter=news",{token,persona:"guardian"})).payload.data.filter((item:{title:string})=>item.title===title);
    const managed=async()=>(await fixtureApi(school,"/news?view=managed&limit=100",{token:admin,persona:"admin"})).payload.data.filter((item:{copy?:{de?:{title?:string}}})=>item.copy?.de?.title===title);
    await signInForWrite(page,school,"admin");
    await page.setViewportSize({width:390,height:844});
    await openAdminNewsFeed(page);
    const create=page.locator("#admin-news-create");
    await expect(create).toHaveAttribute("href","/de/school/more/news?create=1&from=updates",{timeout:30000});
    await create.click();
    await expect(page).toHaveURL(/\/school\/more\/news\?create=1&from=updates$/,{timeout:30000});
    const writes:string[]=[];
    page.on("request",request=>{
      const path=new URL(request.url()).pathname;
      if(request.method()==="POST"&&path.startsWith("/api/v1/news"))writes.push(path);
    });
    const audience=page.getByRole("combobox",{name:"Zielgruppe",exact:true});
    await expect(audience.locator('option[value="'+apple.id+'"]')).toHaveText("QA_A · Klasse A");
    await audience.selectOption(apple.id);
    await page.getByLabel("Titel",{exact:true}).fill(title);
    await page.getByLabel("Text",{exact:true}).fill(body);
    await page.getByRole("button",{name:"Vorschau",exact:true}).click();
    await expect(page.getByRole("heading",{name:title,exact:true})).toBeVisible();
    await expect(page.getByRole("button",{name:"Speichern",exact:true})).toHaveCount(0);
    expect(await managed()).toHaveLength(0);
    expect(await feed(guardian)).toHaveLength(0);
    const publication=page.waitForResponse(r=>new URL(r.url()).pathname==="/api/v1/news/publish"&&r.request().method()==="POST");
    await page.getByRole("button",{name:"Veröffentlichen",exact:true}).click();
    const response=await publication;expect(response.status()).toBe(201);
    const record=(await response.json()).data;
    expect(record).toMatchObject({...content,state:"published"});
    expect(record.publishedAt).toBeTruthy();
    expect(writes).toEqual(["/api/v1/news/publish"]);
    await expect(page.getByRole("status").filter({hasText:"Veröffentlicht."})).toBeVisible();
    expect(await managed()).toHaveLength(1);
    expect(await feed(guardian)).toHaveLength(1);
    expect(await feed(outsider)).toHaveLength(0);
    await fixtureApi(school,"/news/"+record.id,{token:outsider,persona:"guardian",status:404});
    const visible=(await fixtureApi(school,"/news/"+record.id,{token:guardian,persona:"guardian"})).payload.data;
    expect(visible).toMatchObject({id:record.id,audience:content.audience,copy:content.copy,state:"published",canEdit:false});
    await page.getByRole("button",{name:"Fertig",exact:true}).click();
    const row=page.locator("article.comms-feed-card").filter({hasText:title});
    await row.locator(`a[href*="item=${record.id}"]`).click();
    await page.getByRole("button",{name:"Bearbeiten",exact:true}).click();
    await page.getByRole("button",{name:"Zurückziehen",exact:true}).click();
    await page.getByRole("dialog",{name:"Soll der Beitrag zurückgezogen werden?"}).getByRole("button",{name:"Zurückziehen",exact:true}).click();
    await expect(page.getByRole("status").filter({hasText:"Zurückgezogen."})).toBeVisible();
    expect(await feed(guardian)).toHaveLength(0);
    const withdrawn=(await fixtureApi(school,"/news/"+record.id,{token:admin,persona:"admin"})).payload.data;
    expect(withdrawn).toMatchObject({id:record.id,state:"withdrawn",revision:record.revision+1});
    await fixtureApi(school,"/news/"+record.id,{token:guardian,persona:"guardian",status:404});
    expect(await managed()).toHaveLength(1);
  }finally{await school.close();}
});

test("message retry preserves the client identifier and a remote reply arrives without reloading",async({page})=>{
  test.setTimeout(90000);
  const school=schoolFixtures();
  try{
    await school.seed();
    const admin=await school.bearer("admin","admin");
    await setUpCalendar(school,admin);
    const guardian=await school.bearer("guardian-de","guardian");
    const teacher=await school.bearer("teacher","teacher");
    const contacts=(await fixtureApi(school,"/directory",{token:guardian,persona:"guardian"})).payload.data;
    const target=contacts.find((c:{displayName:string})=>c.displayName==="يوسف عبد الرحمن محمود").target;
    const thread=(await fixtureApi(school,"/threads",{token:guardian,persona:"guardian",method:"POST",key:randomUUID(),body:{target}})).payload.data.threadId;
    await signInForWrite(page,school,"guardian-de");
    await page.setViewportSize({width:390,height:844});
    // Simulate one lost connection at the actual browser fetch boundary.
    // The app's installed Service Worker can hide requests from Playwright routing.
    // Only this local synthetic message endpoint is affected; the retry uses
    // the real fetch implementation, application authentication and database.
    await page.addInitScript(({path})=>{
      const original=window.fetch.bind(window);
      const ids:string[]=[];
      Object.defineProperty(window,"__qaMessageAttempts",{value:ids});
      window.fetch=(input,init)=>{
        const url=new URL(input instanceof Request?input.url:String(input),location.origin);
        const method=init?.method??(input instanceof Request?input.method:"GET");
        if(url.origin===location.origin&&url.pathname===path&&method.toUpperCase()==="POST"&&typeof init?.body==="string"){
          const message=JSON.parse(init.body) as {clientMessageId:string};
          ids.push(message.clientMessageId);
          if(ids.length===1)return Promise.reject(new TypeError("Synthetic QA connection interruption"));
        }
        return original(input,init);
      };
    },{path:"/api/v1/threads/"+thread+"/messages"});
    await page.goto("/de/school/messages?thread="+thread);
    const body="Retry QA "+randomUUID().slice(0,8);
    const attempts=()=>page.evaluate(()=>(window as Window&{__qaMessageAttempts:string[]}).__qaMessageAttempts);
    const composer=page.locator(".comms-composer");
    const input=composer.locator("textarea");
    await input.fill(body);
    await composer.getByRole("button",{name:"Senden",exact:true}).click();
    await expect.poll(async()=>(await attempts()).length,{message:"browser send reached the failure simulation"}).toBe(1);
    await expect(composer.getByRole("button",{name:"Erneut senden"})).toBeVisible();
    await expect(input).toHaveValue(body);
    const before=(await fixtureApi(school,"/threads/"+thread+"/messages",{token:teacher,persona:"teacher"})).payload.data;
    expect(before.filter((item:{body:string})=>item.body===body)).toHaveLength(0);
    await composer.getByRole("button",{name:"Erneut senden"}).click();
    await expect(page.locator(".comms-timeline .comms-message").filter({hasText:body})).toHaveCount(1);
    const ids=await attempts();
    expect(ids).toHaveLength(2);
    expect(ids[1]).toBe(ids[0]);
    const actual=(await fixtureApi(school,"/threads/"+thread+"/messages",{token:teacher,persona:"teacher"})).payload.data;
    expect(actual.filter((item:{body:string})=>item.body===body)).toHaveLength(1);
    const reply="QA reply "+randomUUID().slice(0,8),id=randomUUID();
    await fixtureApi(school,"/threads/"+thread+"/messages",{token:teacher,persona:"teacher",method:"POST",key:id,status:201,body:{clientMessageId:id,body:reply}});
    // Simulate the opaque, verified service-worker refresh hint; the response is still the actual scoped API.
    const wake=page.waitForResponse(response=>response.url().includes("/api/v1/threads/"+thread+"/messages?")&&response.request().method()==="GET");
    await page.evaluate(()=>window.dispatchEvent(new Event("madrasty-communication-wake")));
    expect((await wake).ok()).toBe(true);
    await expect(page.locator(".comms-timeline .comms-message[data-own=false]").filter({hasText:reply})).toBeVisible({timeout:20000});
  }finally{await school.close();}
});


for(const scenario of [
  {actor:"admin",persona:"admin",locale:"de",width:390},
  {actor:"teacher",persona:"teacher",locale:"ar",width:320},
  {actor:"guardian-ar",persona:"guardian",locale:"ar",width:390},
  {actor:"admin",persona:"admin",locale:"ar",width:320},
  {actor:"teacher",persona:"teacher",locale:"de",width:390},
  {actor:"guardian-de",persona:"guardian",locale:"de",width:320},
] as const){
  test("communication mobile sections "+scenario.persona+" "+scenario.locale,async({page,context})=>{
    test.setTimeout(90000);
    const school=schoolFixtures();
    try{
      await school.seed();
      const admin=await school.bearer("admin","admin");
      await setUpCalendar(school,admin);
      const token=await school.bearer(scenario.actor,scenario.persona);
      await context.addCookies([{name:performanceProduction?"__Host-madrasty-session":"madrasty-session",value:token,url:localOrigin,httpOnly:true,secure:performanceProduction,sameSite:"Lax"}]);
      await page.setViewportSize({width:scenario.width,height:844});
      const ar=scenario.locale==="ar";
      for(const section of ["chat","feed","calendar"] as const){
        const endpoint=section==="chat"?"/api/v1/threads?":section==="feed"?"/api/v1/comms/feed?":"/api/v1/comms/calendar?projection=workspace";
        const read=page.waitForResponse(r=>r.url().includes(endpoint)&&r.request().method()==="GET",{timeout:25000});
        await page.goto("/"+scenario.locale+"/school/"+(section==="calendar"?"calendar":"messages?section="+section));
        expect((await read).ok(),section+" data request must succeed").toBe(true);
        const content=page.locator(section==="chat"?".comms-hub":".school-content");
        const result=section==="chat"?".comms-thread-row, [data-async-state=empty]":section==="feed"?".comms-feed-card, [data-async-state=empty]":".school-month-grid";
        await expect(content.locator(result).first()).toBeVisible({timeout:25000});
        if(section==="calendar"){
          await expect(page.locator(".school-nav [aria-current=page]")).toHaveText(ar?"التقويم":"Kalender");
          await expect(page.locator(".comms-hub-tabs")).toHaveCount(0);
        }else{
          await expect(page.locator(".comms-hub-tabs")).toHaveCount(0);
          if(section==="chat"){
            await expect(page.locator(".school-nav [aria-current=page]")).toHaveAccessibleName(ar?"التواصل":"Kontakt");
            await expect(content.getByRole("heading",{name:ar?"التواصل":"Kontakt",exact:true})).toBeVisible();
          }else{
            await expect(page).toHaveURL(new RegExp("/"+scenario.locale+"/school/more/updates(?:\\?|$)"));
            await expect(content.getByRole("heading",{name:ar?"المستجدات":"Aktuelles",exact:true})).toBeVisible();
          }
          await expect(page.locator(".school-nav").getByRole("link",{name:ar?"التقويم":"Kalender",exact:true})).toBeVisible();
        }
        if(scenario.persona==="guardian"&&section==="feed")await expect(content.locator(".comms-publish-menu")).toHaveCount(0);
        expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);
        mkdirSync("qa-artifacts/ui-after",{recursive:true});
        await page.screenshot({path:"qa-artifacts/ui-after/comms-"+scenario.persona+"-"+scenario.locale+"-"+scenario.width+"-"+section+".png",animations:"disabled"});
      }
    }finally{await school.close();}
  });
}


test("first-contact attachment preserves typed text and opens the actual composer",async({page})=>{
  test.setTimeout(90000);
  const school=schoolFixtures();
  try{
    await school.seed();
    const admin=await school.bearer("admin","admin");await setUpCalendar(school,admin);
    const guardian=await school.bearer("guardian-other","guardian");
    // The synthetic run is shared across this suite. Select an actually unused person
    // instead of the teacher whom earlier tests have already messaged.
    const rows=(await fixtureApi(school,"/directory?view=mine&limit=100",{token:guardian,persona:"guardian"})).payload.data as {id:string;displayName:string;target:{kind:string}}[];
    let target:typeof rows[number]|undefined;
    for(const row of rows.filter(row=>row.target.kind==="person"&&row.displayName)){
      const detail=(await fixtureApi(school,"/directory/"+row.id,{token:guardian,persona:"guardian"})).payload.data;
      if(!detail.directThreadId){target=row;break;}
    }
    expect(target,"fixture must include an unmessaged person").toBeTruthy();
    if(!target)throw Error("No unused contact in synthetic directory");
    await signInForWrite(page,school,"guardian-other");
    await page.setViewportSize({width:390,height:844});
    await page.locator('.school-nav a[href*="/school/messages"]').click();
    await page.getByRole("link",{name:/^(Neue Nachricht|Unterhaltung beginnen)$/}).click();
    await expect(page.locator(".comms-person-row").first()).toBeVisible({timeout:20000});
    const all=page.getByRole("button",{name:"Alle Personen",exact:true});
    await expect(all).toHaveCount(0);
    const search=page.getByRole("searchbox",{name:"Person suchen"});
    const searched=page.waitForResponse(r=>{const url=new URL(r.url());return url.pathname==="/api/v1/directory"&&url.searchParams.get("view")==="mine"&&url.searchParams.get("query")===target!.displayName&&r.request().method()==="GET";});
    await search.fill(target.displayName);
    await expect(search).toHaveValue(target.displayName);
    expect((await searched).ok()).toBe(true);
    const row=page.locator(".comms-person-row").filter({hasText:target.displayName});
    await expect(row).toHaveCount(1);
    const header=page.locator(".school-header");
    const account=header.getByRole("button",{name:"Profil",exact:true});
    await account.click();
    const accountMenu=header.getByRole("dialog",{name:"Profil",exact:true});
    const unifiedProfile=accountMenu.getByRole("link",{name:"Profil & Einstellungen",exact:true});
    await expect(unifiedProfile).toBeVisible();
    await expect(accountMenu.getByRole("link")).toHaveCount(1);
    const profileTarget=new URL((await unifiedProfile.getAttribute("href"))!,localOrigin);
    expect(profileTarget.pathname).toBe("/de/account/profile");
    expect(profileTarget.searchParams.get("returnTo")).toBe("/de/directory");
    await expect(accountMenu.getByRole("link",{name:"Profil",exact:true})).toHaveCount(0);
    await expect(accountMenu.getByRole("link",{name:"App-Einstellungen",exact:true})).toHaveCount(0);
    await page.keyboard.press("Escape");
    await expect(accountMenu).not.toBeVisible();
    await row.click();
    await expect(page.locator(".comms-first-contact")).toBeVisible();
    const firstComposer=page.locator(".comms-directory[data-compose=true] .comms-composer");
    await expect(page.locator(".school-nav")).toBeHidden();
    await expect(account).toHaveCount(0);
    await expect(header.getByRole("link",{name:"Profil & Einstellungen",exact:true})).toHaveCount(0);
    await expect(header.getByRole("link",{name:"App-Einstellungen",exact:true})).toHaveCount(0);
    await expect(page.getByRole("button",{name:"Zurück zu Personen",exact:true})).toBeVisible();
    mkdirSync("qa-artifacts/ui-after",{recursive:true});
    for(const height of [844,480]){
      await page.setViewportSize({width:390,height});
      try{
        await expect.poll(async()=>{const c=await firstComposer.boundingBox();return c?Math.round(height-c.y-c.height):999;}).toBeGreaterThanOrEqual(-1);
        await expect.poll(async()=>{const c=await firstComposer.boundingBox();return c?Math.round(height-c.y-c.height):999;}).toBeLessThanOrEqual(16);
      }finally{
        await page.screenshot({path:`qa-artifacts/ui-after/communication-first-contact-390x${height}.png`,animations:"disabled"});
      }
      expect(await page.locator(".school-content").evaluate(el=>el.scrollHeight-el.clientHeight)).toBeLessThanOrEqual(1);
    }
    await page.setViewportSize({width:390,height:844});
    const body="QA first message with attachment";
    const firstMic=page.getByRole("button",{name:"Sprachnachricht aufnehmen",exact:true});
    await expect(firstMic).toBeEnabled();
    await expect(page.getByRole("button",{name:"Senden",exact:true})).toHaveCount(0);
    await page.locator(".comms-composer textarea").fill(body);
    await expect(firstMic).toHaveCount(0);
    await expect(page.getByRole("button",{name:"Senden",exact:true})).toBeEnabled();
    await page.getByRole("button",{name:"Anhang hinzufügen",exact:true}).click();
    await expect.poll(()=>new URL(page.url()).searchParams.get("thread")).not.toBeNull();
    await expect(page.locator(".comms-conversation textarea")).toHaveValue(body);
    await expect(page.getByRole("button",{name:"Foto auswählen",exact:true})).toBeVisible();
    const thread=new URL(page.url()).searchParams.get("thread")!;
    expect((await fixtureApi(school,"/threads/"+thread+"/messages",{token:guardian,persona:"guardian"})).payload.data).toHaveLength(0);
    expect(await page.evaluate(text=>JSON.stringify(localStorage).includes(text)||JSON.stringify(sessionStorage).includes(text),body)).toBe(false);
  }finally{await school.close();}
});

test("unsent chat text survives leaving and returning to the thread in the same document",async({page,context})=>{
  const school=schoolFixtures();
  try{
    await school.seed();const admin=await school.bearer("admin","admin");await setUpCalendar(school,admin);
    const guardian=await school.bearer("guardian-de","guardian");
    const contacts=(await fixtureApi(school,"/directory",{token:guardian})).payload.data;
    const target=contacts.find((c:{displayName:string})=>c.displayName==="يوسف عبد الرحمن محمود").target;
    const thread=(await fixtureApi(school,"/threads",{token:guardian,persona:"guardian",method:"POST",key:randomUUID(),body:{target}})).payload.data.threadId;
    const id=randomUUID();await fixtureApi(school,"/threads/"+thread+"/messages",{token:guardian,persona:"guardian",method:"POST",key:id,status:201,body:{clientMessageId:id,body:"QA previous message"}});
    await context.addCookies([{name:performanceProduction?"__Host-madrasty-session":"madrasty-session",value:guardian,url:localOrigin,httpOnly:true,secure:performanceProduction,sameSite:"Lax"}]);
    await page.setViewportSize({width:390,height:844});await page.goto("/de/school/messages?thread="+thread);
    const body="QA private unsent message";
    await page.locator(".comms-conversation textarea").fill(body);
    await page.getByRole("link",{name:"Zurück zu den Chats"}).click();
    await page.locator('.comms-thread-row[href*="'+thread+'"]').click();
    await expect(page.locator(".comms-conversation textarea")).toHaveValue(body);
  }finally{await school.close();}
});

test("guardian calendar defaults to chronological month events and selects exact days without redundant controls",async({page,context})=>{
  const school=schoolFixtures();
  try{
    await school.seed();
    const admin=await school.bearer("admin","admin");
    const {apple,berry}=await setUpCalendar(school,admin);
    const guardian=await school.bearer("guardian-de","guardian");
    const month=schoolClock.month;
    // This signed browser suite shares one seeded run (including the earlier
    // calendar-return test's published event). Do not assume its month is empty.
    const readMonth=async()=>{
      const list=(await fixtureApi(school,`/events?month=${month}&limit=100`,{token:guardian,persona:"guardian"})).payload;
      const workspace=calendarWorkspaceSchema.parse((await fixtureApi(school,`/comms/calendar?projection=workspace&month=${month}`,{token:guardian,persona:"guardian"})).payload.data);
      expect(list.meta?.nextCursor).toBeUndefined();
      expect(workspace.nextCursor).toBeUndefined();
      const items=schoolEventEntry.array().parse(list.data);
      expect(items.every(item=>item.state==="published"&&!item.canEdit)).toBe(true);
      expect(items.map(item=>item.id).sort()).toEqual(workspace.items.map(item=>item.id).sort());
      expect(new Set(items.map(item=>item.id)).size).toBe(items.length);
      expect(workspace.options.schoolWide).toBe(false);
      expect(workspace.options.classes.every(item=>!item.canWrite)).toBe(true);
      expect(workspace.options.notificationPreview).toBeUndefined();
      return workspace;
    };
    const baseline=await readMonth();
    const available=baseline.days.filter(day=>day.events===0).map(day=>day.date).sort();
    expect(available.length).toBeGreaterThanOrEqual(3);
    const [dayA,empty,dayB]=available.slice(0,3);
    const event=async(title:string,date:string,time:string,classId:string,published=true)=>{
      const created=(await fixtureApi(school,"/events",{token:admin,persona:"admin",method:"POST",key:randomUUID(),body:{audience:{kind:"class",classId},sourceLocale:"de",copy:{de:{title,body:"Treffpunkt: Schulhof. Vollständiger Veranstaltungstext."}},timing:{start:{date,time},end:null,allDay:false}},status:[200,201]})).payload.data;
      if(published)await fixtureApi(school,`/events/${created.id}`,{token:admin,persona:"admin",method:"PATCH",key:randomUUID(),body:{action:"publish",revision:created.revision}});
      return created.id as string;
    };
    const second=await event("QA Später",dayB,"10:00",apple.id);
    const first=await event("QA Früher",dayA,"09:00",apple.id);
    const foreign=await event("QA Fremde Klasse",dayA,"11:00",berry.id);
    const draft=await event("QA Unveröffentlicht",dayA,"12:00",apple.id,false);
    const after=await readMonth();
    const expected=[...baseline.items.map(item=>item.id),first,second].sort();
    expect(after.items.map(item=>item.id).sort()).toEqual(expected);
    expect(new Set(expected).size).toBe(expected.length);
    for(const id of [foreign,draft]){
      expect(expected).not.toContain(id);
      await fixtureApi(school,`/events/${id}`,{token:guardian,persona:"guardian",status:404});
    }
    for(const day of baseline.days){
      const updated=after.days.find(item=>item.date===day.date);
      expect(updated?.events).toBe(day.events+Number(day.date===dayA||day.date===dayB));
    }
    // Chronological date/time, independent of insertion ordering; tied times
    // do not impose an undocumented secondary order on unrelated existing events.
    const timeKey=new Map(after.items.map(item=>[item.id,
      (item.timing.start.date<month+"-01"?month+"-01":item.timing.start.date)+"T"+(item.timing.start.time??"00:00")]));
    const rowIds=async()=>await page.locator("a.calendar-agenda-row").evaluateAll(links=>links.map(link=>new URL((link as HTMLAnchorElement).href).searchParams.get("item")??""));
    const expectMonth=async()=>{
      await expect(page.locator("a.calendar-agenda-row")).toHaveCount(expected.length);
      const actual=await rowIds();
      expect([...actual].sort()).toEqual(expected);
      expect(actual.indexOf(first)).toBeLessThan(actual.indexOf(second));
      const times=actual.map(id=>timeKey.get(id)!);
      expect(times).toEqual([...times].sort());
      await expect(page.locator("#event-agenda-"+first)).toContainText("QA Früher");
      await expect(page.locator("#event-agenda-"+second)).toContainText("QA Später");
    };
    await context.addCookies([{name:performanceProduction?"__Host-madrasty-session":"madrasty-session",value:guardian,url:localOrigin,httpOnly:true,secure:performanceProduction,sameSite:"Lax"}]);
    await page.setViewportSize({width:390,height:844});
    await page.goto("/de/school/calendar");
    const grid=page.locator(".school-month-grid"),rows=page.locator("a.calendar-agenda-row");
    await expect(grid).toHaveAttribute("data-calendar-ready","true");
    await expect(grid).toHaveAttribute("data-month",month);
    await expectMonth();
    await expect(grid.locator(`[data-day-cell="${dayA}"] .school-month-dot`)).toHaveCount(1);
    await expect(grid.locator(`[data-day-cell="${empty}"] .school-month-dot`)).toHaveCount(0);
    await expect(page.getByLabel("Tag auswählen",{exact:true})).toBeHidden();
    await expect(page.locator(".calendar-legend")).toHaveCount(0);
    await expect(page.getByRole("button",{name:"Neue Veranstaltung",exact:true})).toHaveCount(0);
    await grid.locator(`[data-day-cell="${dayA}"]`).click();
    await expect(rows).toHaveCount(1);
    expect(await rowIds()).toEqual([first]);
    await expect(page.locator("#event-agenda-"+first)).toContainText("QA Früher");
    await page.locator("#event-agenda-"+first).click();
    await expect(page.getByRole("heading",{name:"QA Früher",exact:true})).toBeVisible();
    await expect(page.getByText("Treffpunkt: Schulhof. Vollständiger Veranstaltungstext.",{exact:true})).toBeVisible();
    await expect(page.locator(".comms-event-detail")).not.toContainText("Europe/Berlin");
    await expect(page.locator(".comms-event-detail")).not.toContainText("Veröffentlicht");
    await page.getByRole("link",{name:"Zurück zum Kalender",exact:true}).click();
    await expect(rows).toHaveCount(1);
    expect(await rowIds()).toEqual([first]);
    expect(new URL(page.url()).searchParams.get("day")).toBe(dayA);
    await grid.locator(`[data-day-cell="${empty}"]`).click();
    await expect(page.getByText("An diesem Tag gibt es keine Veranstaltungen.",{exact:true})).toBeVisible();
    await expect(rows).toHaveCount(0);
    await page.getByRole("button",{name:"Alle Veranstaltungen des Monats",exact:true}).click();
    await expectMonth();
    for(const [id,title] of [[foreign,"QA Fremde Klasse"],[draft,"QA Unveröffentlicht"]]){
      await page.goto(`/de/school/calendar?item=${id}&month=${month}`);
      await expect(page.locator("[data-async-state=forbidden]")).toBeVisible();
      await expect(page.getByText(title,{exact:true})).toHaveCount(0);
      await expect(page.locator("[data-event-detail-ready=true]")).toHaveCount(0);
    }
    await page.goto(`/de/school/calendar?item=${second}&month=${month}`);
    await expect(page.getByRole("heading",{name:"QA Später",exact:true})).toBeVisible();
    expect(first).not.toBe(second);
  }finally{await school.close();}
});

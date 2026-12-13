import {randomUUID} from "node:crypto";
import {mkdir,writeFile} from "node:fs/promises";
import {expect,test,type Locator} from "@playwright/test";
import {setUpCalendar} from "../fixtures/calendar";
import {schoolFixtures} from "../fixtures/school";
import {fixtureApi} from "../support/api";
import {browserOptionsFor} from "../support/editor-platform";
import {localOrigin,performanceProduction} from "../support/target";

const adapter=process.env.QA_V3_NEWS_DIRTY_CONFIRMATION_ADAPTER??"android";
const labels={
 de:{manage:"Veröffentlichen & verwalten",create:"Neue Neuigkeit",newAction:"Neuer Beitrag",title:"Titel",body:"Text",audience:"Zielgruppe",back:"Zurück",prompt:"Nicht gespeicherte Änderungen verwerfen?",keep:"Weiter bearbeiten",discard:"Änderungen verwerfen"},
 ar:{manage:"نشر وإدارة",create:"خبر جديد",newAction:"منشور جديد",title:"العنوان",body:"النص",audience:"الجمهور",back:"عودة",prompt:"تجاهل التعديلات غير المحفوظة؟",keep:"متابعة التعديل",discard:"تجاهل التعديلات"},
} as const;

test("UI-T07-07 actual News unsaved-exit confirmation has safe focus and distinct localized actions",async({browser,browserName})=>{
 test.setTimeout(120_000);
 expect(["android","ios","web"]).toContain(adapter);
 expect(browserName).toBe(adapter==="ios"?"webkit":"chromium");
 const school=schoolFixtures();
 try{
  await school.seed();
  const token=await school.bearer("admin","admin");
  await setUpCalendar(school,token);
  await mkdir("qa-artifacts/ui-after",{recursive:true});
  await mkdir("qa-artifacts/ui-manifests",{recursive:true});
  const observations=[];
  for(const locale of ["de","ar"] as const){
   const t=labels[locale];
   const context=await browser.newContext({...browserOptionsFor(adapter),baseURL:localOrigin,serviceWorkers:"block"});
   try{
    await context.addCookies([
     {name:performanceProduction?"__Host-madrasty-session":"madrasty-session",value:token,url:localOrigin,httpOnly:true,secure:performanceProduction,sameSite:"Lax"},
     {name:"madrasty-ui-locale",value:locale,url:localOrigin},
    ]);
    let writes=0;
    await context.route(url=>url.origin===localOrigin&&/^\/api\/v1\/news(?:\/|$)/.test(url.pathname),async route=>{
     if(["GET","HEAD","OPTIONS"].includes(route.request().method()))return route.continue();
     writes++;await route.abort("failed");
    });
    const page=await context.newPage();
    const activate=(l:Locator)=>adapter==="web"?l.click():l.tap();
    const suffix=randomUUID().slice(0,8);
    const title=(locale==="de"?"Nicht gespeicherter Testentwurf ":"مسودة تجريبية غير محفوظة ")+suffix;
    const body=locale==="de"?"Synthetischer ungespeicherter Inhalt.":"محتوى تجريبي غير محفوظ.";
    const draftCount=async()=>((await fixtureApi(school,"/news?view=managed&limit=100",{token,persona:"admin"})).payload.data as {copy:Partial<Record<"de"|"ar",{title:string}>>}[]).filter(row=>row.copy[locale]?.title===title).length;
    expect(await draftCount()).toBe(0);
    expect((await page.goto("/"+locale+"/school/messages?section=feed"))?.status()).toBe(200);
    await expect(page.locator(".school-shell")).toHaveAttribute("data-platform",adapter);
    await expect(page.locator(".school-shell")).toHaveAttribute("data-persona","admin");
    await expect(page.locator("html")).toHaveAttribute("dir",locale==="ar"?"rtl":"ltr");
    await activate(page.getByLabel(t.manage,{exact:true}));
    await activate(page.getByRole("link",{name:t.create,exact:true}));
    await expect(page).toHaveURL(url=>url.pathname==="/"+locale+"/school/more/news"&&url.searchParams.get("create")==="1"&&url.searchParams.get("from")==="updates");
    const before=page.url();
    const main=page.locator("#school-content .comms-publications");
    const input=main.getByRole("textbox",{name:t.title,exact:true});
    const content=main.getByRole("textbox",{name:t.body,exact:true});
    await main.getByRole("combobox",{name:t.audience,exact:true}).selectOption("school");
    await input.fill(title);await content.fill(body);
    const back=main.getByRole("button",{name:t.back,exact:true});
    const dialog=main.getByRole("dialog",{name:t.prompt,exact:true});
    const safe=dialog.getByRole("button",{name:t.keep,exact:true});
    const danger=dialog.getByRole("button",{name:t.discard,exact:true});
    const open=async()=>{
     await activate(back);
     await expect(dialog).toBeVisible();
     expect(await dialog.evaluate(el=>el.matches(":modal"))).toBe(true);
     await expect(safe).toBeFocused();
     await expect(danger).not.toBeFocused();
     await expect(page).toHaveURL(before);
    };
    await open();
    await expect(dialog.getByRole("button")).toHaveCount(2);
    const dims=await dialog.evaluate(el=>{
     const css=getComputedStyle(el),group=el.querySelector(".native-action-group");
     if(!group)throw Error("Missing actual News confirmation action group");
     const [a,b]=Array.from(group.querySelectorAll("button"));
     if(!a||!b)throw Error("Missing actual safe/destructive controls");
     const x=a.getBoundingClientRect(),y=b.getBoundingClientRect(),d=el.getBoundingClientRect(),g=getComputedStyle(group);
     const safe=getComputedStyle(a),danger=getComputedStyle(b);
     const px=(s:string)=>Number.parseFloat(s);
     return {radii:[css.borderTopLeftRadius,css.borderTopRightRadius,css.borderBottomLeftRadius,css.borderBottomRightRadius].map(px),
      padding:[css.paddingTop,css.paddingRight,css.paddingBottom,css.paddingLeft].map(px),
      cssGap:[g.rowGap,g.columnGap].map(px),gap:Math.max(y.left-x.right,x.left-y.right,y.top-x.bottom,x.top-y.bottom),
      hit:Math.min(x.height,y.height),width:d.width,margin:Math.min(d.left,innerWidth-d.right),flushBottom:innerHeight-d.bottom<1,
      fullyVisible:[x,y].every(b=>b.left>=d.left-1&&b.right<=d.right+1&&b.top>=d.top-1&&b.bottom<=d.bottom+1),
      distinct:safe.color!==danger.color&&safe.backgroundColor!==danger.backgroundColor};
    });
    await dialog.screenshot({path:`qa-artifacts/ui-after/news-dirty-confirmation-${adapter}-${locale}.png`,animations:"disabled"});
    await activate(safe);
    await expect(dialog).toHaveCount(0);
    await expect(back).toBeFocused();
    await expect(input).toHaveValue(title);await expect(content).toHaveValue(body);
    await expect(page).toHaveURL(before);
    expect(await draftCount()).toBe(0);expect(writes).toBe(0);
    await open();await activate(danger);
    await expect(dialog).toHaveCount(0);await expect(input).toHaveCount(0);
    await expect(page).toHaveURL(url=>url.pathname==="/"+locale+"/school/more/news"&&url.searchParams.get("from")==="updates"&&url.searchParams.get("view")==="managed"&&!url.searchParams.has("create")&&!url.searchParams.has("add"));
    await expect(main.getByRole("button",{name:t.newAction,exact:true})).toBeVisible();
    expect(await draftCount()).toBe(0);expect(writes).toBe(0);
    observations.push({...dims,locale,safeDefault:true,explicitDiscard:true,writeAttempts:writes});
   }finally{await context.close();}
  }
  await writeFile(`qa-artifacts/ui-manifests/news-dirty-confirmation-${adapter}.json`,JSON.stringify({caseId:"UI-T07-07",owner:"WF-023-news-unsaved-exit",profile:adapter,observations}));
  for(const m of observations){
   expect.soft(m.radii.every(r=>r===24)||m.radii.every(r=>r===28),m.locale+" confirmation corners").toBe(true);
   expect.soft(m.padding,m.locale+" confirmation padding").toEqual([24,24,24,24]);
   expect.soft(m.cssGap,m.locale+" confirmation CSS gap").toEqual([12,12]);
   expect.soft(m.gap,m.locale+" independent rendered action gap").toBeGreaterThanOrEqual(11.9);
   expect.soft(m.hit,m.locale+" action height").toBeGreaterThanOrEqual(adapter==="android"?48:44);
   expect.soft(m.width,m.locale+" confirmation width").toBeLessThanOrEqual(480);
   if(adapter!=="web")expect.soft(m.margin,m.locale+" confirmation margins").toBeGreaterThanOrEqual(15.9);
   expect.soft(m.flushBottom,m.locale+" is dialog, not bottom sheet").toBe(false);
   expect.soft(m.fullyVisible,m.locale+" both actions fully visible").toBe(true);
   expect.soft(m.distinct,m.locale+" destructive action visually distinct").toBe(true);
  }
 }finally{await school.close();}
});

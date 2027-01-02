import {mkdir} from "node:fs/promises";
import {randomUUID} from "node:crypto";
import {expect,test} from "@playwright/test";
import {homeworkEntry} from "../../packages/contracts/src/academics/homework";
import {schoolFixtures} from "../fixtures/school";
import {setUpCalendar} from "../fixtures/calendar";
import {schoolClock} from "../fixtures/clock";
import {fixtureApi} from "../support/api";
import {browserOptionsFor} from "../support/editor-platform";
import {localOrigin,performanceProduction} from "../support/target";

const adapter=process.env.QA_V3_HOMEWORK_DISCLOSURE_ADAPTER??"android";
const mobile=adapter!=="web";
test.use({...browserOptionsFor(adapter),reducedMotion:"no-preference",serviceWorkers:"block",isMobile:mobile,
  viewport:mobile?{width:320,height:700}:{width:1280,height:900}});

test("F15 actual Guardian Homework status tabs respond to label, full target and keyboard without writes",async({page,context,browserName})=>{
  test.setTimeout(120_000);
  expect(["ios","android","web"]).toContain(adapter);
  expect(browserName).toBe(adapter==="ios"?"webkit":"chromium");
  const school=schoolFixtures();
  try{
    await school.seed();
    const admin=await school.bearer("admin","admin"),teacher=await school.bearer("teacher","teacher");
    const guardian=await school.bearer("guardian-de","guardian");
    const {offering,ids}=await setUpCalendar(school,admin);
    const titles=["QA Auftrag A","QA Auftrag B"];
    const expected=[];
    for(const title of titles)expected.push(homeworkEntry.parse((await fixtureApi(school,"/academics/homework",{
      token:teacher,persona:"teacher",method:"POST",key:randomUUID(),status:201,body:{title,instructions:"Nur isolierte QA.",
        offeringId:offering.offeringId,issuedOn:schoolClock.day,dueOn:schoolClock.homeworkDue,lessonId:null},
    })).payload.data));
    const read=async()=>homeworkEntry.array().parse((await fixtureApi(school,`/academics/homework?limit=25&childId=${ids.ahmed}`,{
      token:guardian,persona:"guardian",
    })).payload.data);
    const snapshot=await read();
    expect(snapshot.map(row=>row.id).sort()).toEqual(expected.map(row=>row.id).sort());
    expect(new Set(snapshot.map(row=>row.subjectId)).size).toBe(1);
    await context.addCookies([{name:performanceProduction?"__Host-madrasty-session":"madrasty-session",value:guardian,url:localOrigin,
      httpOnly:true,secure:performanceProduction,sameSite:"Lax"}]);
    const writes:string[]=[];
    page.on("request",r=>{
      if(new URL(r.url()).pathname.startsWith("/api/v1/academics/homework")&&!["GET","HEAD"].includes(r.method()))writes.push(r.method());
    });
    const chromiumAX=browserName==="chromium"?await context.newCDPSession(page):null;
    const min=adapter==="android"?56:52;
    await mkdir("qa-artifacts/ui-after",{recursive:true});
    for(const locale of ["de","ar"] as const){
      const path=`/${locale}/school/more/homework?child=${ids.ahmed}`;
      const region=page.locator(".guardian-homework-tabs");
      const open=region.getByRole("button",{name:locale==="ar"?"مفتوحة":"Offen",exact:true});
      const completed=region.getByRole("button",{name:locale==="ar"?"مكتملة":"Abgeschlossen",exact:true});
      const work=titles.map(title=>page.locator(".guardian-homework-rows").getByRole("button",{name:new RegExp(title)}));
      const assertOpen=async(isOpen:boolean)=>{
        await expect(open).toHaveAttribute("aria-pressed",isOpen?"true":"false");await expect(completed).toHaveAttribute("aria-pressed",isOpen?"false":"true");
        for(const row of work){if(isOpen)await expect(row).toBeVisible();else await expect(row).toHaveCount(0);}
        if(!isOpen)await expect(page.getByText(locale==="ar"?"لا توجد واجبات مكتملة":"Keine abgeschlossenen Hausaufgaben",{exact:true})).toBeVisible();
        if(chromiumAX){
          const {root}=await chromiumAX.send("DOM.getDocument");
          const selected=await chromiumAX.send("DOM.querySelector",{nodeId:root.nodeId,selector:'.guardian-homework-tabs button[aria-pressed="true"]'});
          const {node}=await chromiumAX.send("DOM.describeNode",{nodeId:selected.nodeId});
          const {nodes}=await chromiumAX.send("Accessibility.getPartialAXTree",{backendNodeId:node.backendNodeId,fetchRelatives:false});
          const actual=nodes.find(entry=>entry.backendDOMNodeId===node.backendNodeId);expect(String(actual?.properties?.find(p=>p.name==="pressed")?.value.value)).toBe("true");
        }
      };
      for(const method of ["label","center","outer-row","keyboard"] as const){
        await page.emulateMedia({reducedMotion:method==="keyboard"?"reduce":"no-preference"});await page.goto(path);
        await expect(page.locator(".school-shell")).toHaveAttribute("data-platform",adapter);await expect(page.locator(".school-shell")).toHaveAttribute("data-persona","guardian");
        await expect(page.locator("html")).toHaveAttribute("dir",locale==="ar"?"rtl":"ltr");await expect(completed).toBeVisible();await assertOpen(true);
        await completed.scrollIntoViewIfNeeded();const bounds=await completed.boundingBox();
        expect(bounds?.width??0).toBeGreaterThanOrEqual(min);expect(bounds?.height??0).toBeGreaterThanOrEqual(min);
        const points=await completed.evaluate(el=>{
          const range=document.createRange();range.selectNodeContents(el);const text=range.getBoundingClientRect(),row=el.getBoundingClientRect();const isRtl=getComputedStyle(el).direction==="rtl";
          const point=(x:number,y:number)=>({x,y,hit:el.contains(document.elementFromPoint(x,y))});
          return {label:point(text.x+text.width/2,text.y+text.height/2),center:point(row.x+row.width/2,row.y+row.height/2),outer:point(isRtl?row.x+4:row.right-4,row.y+row.height/2)};
        });
        expect(points.label.hit&&points.center.hit&&points.outer.hit).toBe(true);
        if(method==="keyboard"){
          for(let index=0;index<36&&!await completed.evaluate(el=>document.activeElement===el);index++)await page.keyboard.press("Tab");
          await expect(completed).toBeFocused();expect(await completed.evaluate(el=>el.matches(":focus-visible"))).toBe(true);await page.keyboard.press("Enter");
        }else{
          const {x,y}=method==="label"?points.label:method==="center"?points.center:points.outer;
          if(mobile)await page.touchscreen.tap(x,y);else await page.mouse.click(x,y);
        }
        await assertOpen(false);await expect(page).toHaveURL(url=>url.searchParams.get("homeworkView")==="completed"&&url.searchParams.get("child")===ids.ahmed);
        if(method==="keyboard"){
          await expect(completed).toBeFocused();await region.screenshot({path:`qa-artifacts/ui-after/homework-disclosure-${adapter}-${locale}-collapsed.png`,animations:"disabled"});
          await page.keyboard.press("Shift+Tab");await expect(open).toBeFocused();await page.keyboard.press("Enter");await assertOpen(true);await expect(open).toBeFocused();
          await region.screenshot({path:`qa-artifacts/ui-after/homework-disclosure-${adapter}-${locale}-expanded.png`,animations:"disabled"});
        }else{await open.click();await assertOpen(true);}
        await expect(page).toHaveURL(new URL(path,localOrigin).href);expect(writes).toEqual([]);expect(await read()).toEqual(snapshot);
      }
    }
    await chromiumAX?.detach();
  }finally{await school.close();}
});

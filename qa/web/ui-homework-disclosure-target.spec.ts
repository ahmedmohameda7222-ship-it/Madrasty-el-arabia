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

test("F15 actual Guardian Homework subject row toggles through label, full row and keyboard without writes",async({page,context,browserName})=>{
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
      const subject=snapshot[0][locale==="ar"?"subjectNameAr":"subjectNameDe"];
      const region=page.locator("details.homework-subject-group");
      const summary=region.locator(":scope > summary");
      const work=titles.map(title=>region.getByRole("button",{name:new RegExp(title)}));
      const assertOpen=async(open:boolean)=>{
        await expect(region).toHaveJSProperty("open",open);
        // The Playwright Node driver and Safari may use different CLDR defaults.
        // Match the declared locale in the engine that owns the accessibility tree.
        const countLabel=await page.evaluate(({language,count})=>new Intl.NumberFormat(language).format(count),{language:locale,count:titles.length});
        await expect(summary).toHaveAccessibleName(`${subject} · ${countLabel}`);
        for(const row of work){
          if(open)await expect(row).toBeVisible();else await expect(row).toBeHidden();
        }
        // Chromium exposes native disclosure state through its real AX tree.
        // WebKit exposes a platform disclosure triangle, not a generic ARIA
        // button. Keep native details semantics and don't inject synthetic ARIA.
        if(chromiumAX){
          const {root}=await chromiumAX.send("DOM.getDocument");
          const selected=await chromiumAX.send("DOM.querySelector",{nodeId:root.nodeId,selector:"details.homework-subject-group > summary"});
          const {node}=await chromiumAX.send("DOM.describeNode",{nodeId:selected.nodeId});
          const {nodes}=await chromiumAX.send("Accessibility.getPartialAXTree",{backendNodeId:node.backendNodeId,fetchRelatives:false});
          const actual=nodes.find(entry=>entry.backendDOMNodeId===node.backendNodeId);
          expect(actual?.properties?.find(p=>p.name==="expanded")?.value.value).toBe(open);
        }
      };
      for(const method of ["label","center","outer-row","keyboard"] as const){
        await page.emulateMedia({reducedMotion:method==="keyboard"?"reduce":"no-preference"});
        await page.goto(path);
        await expect(page.locator(".school-shell")).toHaveAttribute("data-platform",adapter);
        await expect(page.locator(".school-shell")).toHaveAttribute("data-persona","guardian");
        await expect(page.locator("html")).toHaveAttribute("dir",locale==="ar"?"rtl":"ltr");
        await expect(summary).toBeVisible();
        await assertOpen(true);
        await summary.scrollIntoViewIfNeeded();
        const bounds=await summary.boundingBox();
        expect(bounds?.width??0,`${locale} effective disclosure width`).toBeGreaterThanOrEqual(min);
        expect(bounds?.height??0,`${locale} effective disclosure height`).toBeGreaterThanOrEqual(min);
        const points=await summary.evaluate(el=>{
          const text=el.querySelector("bdi")!.getBoundingClientRect(),row=el.getBoundingClientRect();
          const isRtl=getComputedStyle(el).direction==="rtl";
          const point=(x:number,y:number)=>({x,y,hit:el.contains(document.elementFromPoint(x,y))});
          return {label:point(text.x+text.width/2,text.y+text.height/2),
            center:point(row.x+row.width/2,row.y+row.height/2),
            outer:point(isRtl?row.x+8:row.right-8,row.y+row.height/2),
            span:[text.left,text.right]};
        });
        expect(points.label.hit&&points.center.hit&&points.outer.hit).toBe(true);
        expect(points.outer.x<points.span[0]||points.outer.x>points.span[1]).toBe(true);
        await region.evaluate(el=>{
          el.setAttribute("data-qa-open-changes","0");
          new MutationObserver(list=>{
            // Native activation changes boolean attribute presence; React may then
            // write the same controlled value. Count every semantic transition,
            // including transient reversals, rather than redundant writes.
            const transitions=list.reduce((count,record,index)=>{
              const next=list[index+1];
              const wasOpen=record.oldValue!==null;
              const isOpen=next?next.oldValue!==null:el.hasAttribute("open");
              return count+Number(wasOpen!==isOpen);
            },0);
            el.setAttribute("data-qa-open-changes",String(Number(el.getAttribute("data-qa-open-changes"))+transitions));
          }).observe(el,{attributes:true,attributeFilter:["open"],attributeOldValue:true});
        });
        if(method==="keyboard"){
          for(let index=0;index<36&&!await summary.evaluate(el=>document.activeElement===el);index++)await page.keyboard.press("Tab");
          await expect(summary).toBeFocused();
          expect(await summary.evaluate(el=>el.matches(":focus-visible"))).toBe(true);
          await page.keyboard.press("Enter");
        }else{
          const {x,y}=method==="label"?points.label:method==="center"?points.center:points.outer;
          if(mobile)await page.touchscreen.tap(x,y);else await page.mouse.click(x,y);
        }
        await assertOpen(false);
        await expect(region).toHaveAttribute("data-qa-open-changes","1");
        if(method==="keyboard"){
          await expect(summary).toBeFocused();
          await summary.screenshot({path:`qa-artifacts/ui-after/homework-disclosure-${adapter}-${locale}-collapsed.png`,animations:"disabled"});
          await page.keyboard.press("Enter");
          await assertOpen(true);
          await expect(summary).toBeFocused();
          await expect(region).toHaveAttribute("data-qa-open-changes","2");
          await page.keyboard.press("Enter");
          await assertOpen(false);
          await expect(region).toHaveAttribute("data-qa-open-changes","3");
          await page.keyboard.press("Enter");
          await assertOpen(true);
          await expect(summary).toBeFocused();
          await expect(region).toHaveAttribute("data-qa-open-changes","4");
          await region.screenshot({path:`qa-artifacts/ui-after/homework-disclosure-${adapter}-${locale}-expanded.png`,animations:"disabled"});
        }
        await expect(page).toHaveURL(new URL(path,localOrigin).href);
        expect(writes).toEqual([]);
        expect(await read()).toEqual(snapshot);
      }
    }
    await chromiumAX?.detach();
  }finally{await school.close();}
});

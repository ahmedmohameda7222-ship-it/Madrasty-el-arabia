import {mkdirSync} from "node:fs";
import {expect,test,type Locator} from "@playwright/test";
import {schoolFixtures} from "../fixtures/school";
import {setUpCalendar} from "../fixtures/calendar";
import {browserOptionsFor} from "../support/editor-platform";
import {localOrigin,performanceProduction} from "../support/target";

const german="Unterrichtsdokumentation";
const compoundBoundary="Unterrichts".length;

async function expectGermanLabel(locator:Locator,accessibleName:string,lineBoundary:number){
  await expect(locator).toBeVisible();
  await expect(locator).toHaveAccessibleName(accessibleName,{exact:true});
  // Test line fragments as well as character rows. WPE can give isolated
  // characters no advance; that alone is not proof of clipping. The enclosing
  // full fragment still has to paint inside the visible label.
  const layout=await locator.evaluate(element=>{
    const walker=document.createTreeWalker(element,NodeFilter.SHOW_TEXT);
    const characters:{char:string;node:Node;offset:number;top:number;left:number;right:number}[]=[];
    const range=document.createRange();
    for(let node=walker.nextNode();node;node=walker.nextNode()){
      const text=node.textContent??"";
      for(let offset=0;offset<text.length;offset++){
        const char=text[offset];
        if(/[\s\u00ad\u200b]/u.test(char))continue;
        range.setStart(node,offset);
        range.setEnd(node,offset+1);
        const box=range.getBoundingClientRect();
        characters.push({char,node,offset,top:box.top,left:box.left,right:box.right});
      }
    }
    const bounds=element.getBoundingClientRect();
    const starts=characters.flatMap((box,i)=>i===0||Math.abs(box.top-characters[i-1].top)>2?[i]:[]);
    const fragments=starts.map((start,line)=>{
      const first=characters[start],last=characters[(starts[line+1]??characters.length)-1];
      range.setStart(first.node,first.offset);
      range.setEnd(last.node,last.offset+1);
      return Array.from(range.getClientRects()).filter(rect=>rect.width>0).map(rect=>[rect.left,rect.right,rect.top,rect.bottom]);
    });
    const within=(left:number,right:number)=>left>=bounds.left-1&&right<=bounds.right+1&&left>=0&&right<=innerWidth+1;
    return {
      text:characters.map(({char})=>char).join(""),starts,fragments,
      element:[bounds.left,bounds.right,bounds.top,bounds.bottom],
      font:getComputedStyle(element).font,
      zeroAdvance:characters.flatMap((box,i)=>box.right===box.left?[i]:[]),
      outside:characters.flatMap((box,i)=>box.right>box.left&&!within(box.left,box.right)?[i]:[]),
      linesInside:fragments.map((line,i)=>line.length>0&&line.every(([l,r,t,b])=>
        within(l,r)&&t>=bounds.top-1&&b<=bounds.bottom+1&&Math.abs(t-characters[starts[i]].top)<=2)),
    };
  });
  const evidence=JSON.stringify(layout);
  expect(layout.text).toBe(accessibleName.replace(/\s/g,""));
  expect([[0],[0,lineBoundary]],`only the intended German word boundary may start a second line; ${evidence}`).toContainEqual(layout.starts);
  expect(layout.outside,`no painted German glyph may extend outside its label or viewport; ${evidence}`).toEqual([]);
  expect(layout.linesInside,`each German line must have a positive, contained paint fragment; ${evidence}`).toEqual(layout.starts.map(()=>true));
}

test("Teacher Academics phone visual polish keeps German labels whole and Arabic dark layout readable",async({browser,browserName})=>{
  test.setTimeout(120_000);
  const adapter=process.env.QA_V3_TEACHER_VISUAL_ADAPTER??(browserName==="webkit"?"ios":"android");
  expect(adapter).toBe(browserName==="webkit"?"ios":"android");
  expect(["webkit","chromium"]).toContain(browserName);
  const school=schoolFixtures();
  try{
    await school.seed();
    // Only create an isolated synthetic class/teaching offering; the actual
    // browser route is opened read-only and no real teacher data is used.
    await setUpCalendar(school,await school.bearer("admin","admin"));
    const token=await school.bearer("teacher","teacher");
    const sink="qa-artifacts/ui-after";
    mkdirSync(sink,{recursive:true});
    for(const locale of ["de","ar"] as const)for(const width of [320,390]){
      const ar=locale==="ar", theme=ar?"dark":"light";
      const context=await browser.newContext({...browserOptionsFor(adapter),baseURL:localOrigin,isMobile:true,serviceWorkers:"block",
        locale:ar?"ar-EG":"de-DE",colorScheme:theme,viewport:{width,height:width===320?700:844}});
      try{
        await context.addCookies([{name:performanceProduction?"__Host-madrasty-session":"madrasty-session",value:token,url:localOrigin,
          httpOnly:true,secure:performanceProduction,sameSite:"Lax"}]);
        const page=await context.newPage();
        await page.goto(`/${locale}/school/more/academics?legacy=1`);
        await expect(page.locator(".school-shell")).toHaveAttribute("data-platform",adapter);
        await expect(page.locator(".school-shell")).toHaveAttribute("data-persona","teacher");
        await expect(page.locator("html")).toHaveAttribute("dir",ar?"rtl":"ltr");
        await expect(page.getByRole("heading",{level:1,name:ar?"الشرح والأنشطة":"Unterricht und Aktivitäten",exact:true})).toBeVisible();
        const teaching=ar?"سجل الشرح":german;
        const segment=page.getByRole("button",{name:teaching,exact:true});
        const panelHeading=page.getByRole("heading",{level:2,name:teaching,exact:true});
        await expect(page.getByRole("combobox",{name:ar?"المادة والفصل والسنة":"Fach, Klasse und Schuljahr",exact:true})).toBeVisible({timeout:25_000});
        await expect(page.getByRole("button",{name:ar?"تسجيل شرح":"Unterricht dokumentieren",exact:true})).toHaveCount(0);
        await expect(page.getByRole("link",{name:ar?"فتح التدريس":"Unterricht öffnen",exact:true})).toBeVisible();
        await expect(segment).toHaveAttribute("aria-pressed","true");
        await expect(panelHeading).toBeVisible();
        await page.evaluate(()=>document.fonts.ready.then(()=>undefined));
        if(ar){
          const adjacent=page.getByRole("button",{name:"الأنشطة والتقييم",exact:true});
          await expect(adjacent).toBeVisible();
          const [active,next]=await Promise.all([segment.boundingBox(),adjacent.boundingBox()]);
          expect(active&&next&&active.x>next.x,"first segment is visibly arranged on the right").toBe(true);
          expect(await page.evaluate(()=>matchMedia("(prefers-color-scheme: dark)").matches)).toBe(true);
          await expect(page.locator(".school-shell")).toHaveCSS("background-color",adapter==="ios"?"rgb(0, 0, 0)":"rgb(18, 18, 18)");
          expect(await page.getByRole("main").evaluate(el=>el.scrollWidth-el.clientWidth)).toBeLessThanOrEqual(1);
        }else{
          const adjacentName="Bewertete Aktivitäten";
          const adjacent=page.getByRole("button",{name:adjacentName,exact:true});
          await expectGermanLabel(segment,german,compoundBoundary);
          await expectGermanLabel(adjacent,adjacentName,"Bewertete".length);
          await expectGermanLabel(panelHeading,german,compoundBoundary);
          for(const control of [segment,adjacent]){
            const box=await control.boundingBox();
            expect(box?.width??0).toBeGreaterThanOrEqual(adapter==="ios"?44:48);
            expect(box?.height??0).toBeGreaterThanOrEqual(adapter==="ios"?44:48);
          }
        }
        await page.screenshot({path:`${sink}/teacher-academics-${adapter}-${locale}-${theme}-${width}.png`,animations:"disabled"});
      }finally{await context.close();}
    }
  }finally{await school.close();}
});

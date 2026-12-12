import {mkdirSync} from "node:fs";
import {expect,test,type Locator} from "@playwright/test";
import {schoolFixtures} from "../fixtures/school";
import {setUpCalendar} from "../fixtures/calendar";
import {browserOptionsFor} from "../support/editor-platform";
import {localOrigin,performanceProduction} from "../support/target";

const german="Unterrichtsdokumentation";
const compoundBoundary="Unterrichts".length;

async function expectSemanticCompound(locator:Locator){
  await expect(locator).toBeVisible();
  await expect(locator).toHaveAccessibleName(german,{exact:true});
  // A soft separator may split text nodes but must not modify the accessible
  // name. Measure the actual painted characters, not the DOM break position.
  const layout=await locator.evaluate(element=>{
    const walker=document.createTreeWalker(element,NodeFilter.SHOW_TEXT);
    const rects:{char:string;top:number;left:number;right:number}[]=[];
    const range=document.createRange();
    for(let node=walker.nextNode();node;node=walker.nextNode()){
      const text=node.textContent??"";
      for(let index=0;index<text.length;index++){
        const char=text[index];
        if(/[\s\u00ad\u200b]/u.test(char))continue;
        range.setStart(node,index);
        range.setEnd(node,index+1);
        const box=range.getBoundingClientRect();
        rects.push({char,top:box.top,left:box.left,right:box.right});
      }
    }
    const bounds=element.getBoundingClientRect();
    const starts=rects.flatMap((box,i)=>i===0||Math.abs(box.top-rects[i-1].top)>2?[i]:[]);
    return {text:rects.map(({char})=>char).join(""),starts,
      inside:rects.every(box=>box.right>box.left&&box.left>=bounds.left-1&&box.right<=bounds.right+1&&box.left>=0&&box.right<=innerWidth+1)};
  });
  expect(layout.text).toBe(german);
  expect(layout.inside,"each painted compound glyph stays inside the label and viewport").toBe(true);
  expect([[0],[0,compoundBoundary]],"only the real German compound boundary may start a second line").toContainEqual(layout.starts);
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
        await page.goto(`/${locale}/school/more/academics`);
        await expect(page.locator(".school-shell")).toHaveAttribute("data-platform",adapter);
        await expect(page.locator(".school-shell")).toHaveAttribute("data-persona","teacher");
        await expect(page.locator("html")).toHaveAttribute("dir",ar?"rtl":"ltr");
        await expect(page.getByRole("heading",{level:1,name:ar?"الشرح والأنشطة":"Unterricht und Aktivitäten",exact:true})).toBeVisible();
        const teaching=ar?"سجل الشرح":german;
        const segment=page.getByRole("button",{name:teaching,exact:true});
        const panelHeading=page.getByRole("heading",{level:2,name:teaching,exact:true});
        await expect(page.getByRole("combobox",{name:ar?"المادة والفصل والسنة":"Fach, Klasse und Schuljahr",exact:true})).toBeVisible({timeout:25_000});
        await expect(page.getByRole("button",{name:ar?"تسجيل شرح":"Unterricht dokumentieren",exact:true})).toBeVisible();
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
          await expectSemanticCompound(segment);
          await expectSemanticCompound(panelHeading);
        }
        await page.screenshot({path:`${sink}/teacher-academics-${adapter}-${locale}-${theme}-${width}.png`,animations:"disabled"});
      }finally{await context.close();}
    }
  }finally{await school.close();}
});

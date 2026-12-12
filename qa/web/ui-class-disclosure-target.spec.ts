import {mkdir} from "node:fs/promises";
import {expect,test} from "@playwright/test";
import {schoolFixtures} from "../fixtures/school";
import {setUpCalendar} from "../fixtures/calendar";
import {fixtureApi} from "../support/api";
import {localOrigin,performanceProduction} from "../support/target";
import {browserOptionsFor} from "../support/editor-platform";

const adapter=process.env.QA_V3_CLASS_DISCLOSURE_ADAPTER??"android";
const mobile=adapter!=="web";
test.use({...browserOptionsFor(adapter),serviceWorkers:"block",isMobile:mobile,
  viewport:mobile?{width:320,height:700}:{width:1280,height:900}});

test("UI-T02-03 authorized existing Class disclosure has an effective full row and expands once",async({page,context,browserName})=>{
  test.setTimeout(110_000);
  expect(["ios","android","web"]).toContain(adapter);
  expect(browserName).toBe(adapter==="ios"?"webkit":"chromium");
  const school=schoolFixtures();
  try{
    await school.seed();
    const token=await school.bearer("admin","admin"),auth={token,persona:"admin" as const};
    const {year,apple}=await setUpCalendar(school,token);
    const read=async()=>((await fixtureApi(school,`/school/classes?yearId=${year.id}&limit=100`,auth)).payload.data as {id:string}[])
      .find(row=>row.id===apple.id);
    const before=await read();
    expect(before).toBeTruthy();
    await context.addCookies([{name:performanceProduction?"__Host-madrasty-session":"madrasty-session",value:token,url:localOrigin,
      httpOnly:true,secure:performanceProduction,sameSite:"Lax"}]);
    const writes:string[]=[];
    page.on("request",r=>{
      if(new URL(r.url()).pathname.startsWith("/api/v1/school/classes")&&!["GET","HEAD"].includes(r.method()))writes.push(r.method());
    });
    const path=`/de/school/more/classes?year=${year.id}&class=${apple.id}`;
    const summary=page.locator("summary[data-class-disclosure=settings]");
    const panel=page.locator("details.class-settings-toggle").filter({has:summary});
    const editor=panel.getByRole("textbox",{name:"Name auf Deutsch",exact:true});
    const min=adapter==="android"?56:52;
    await mkdir("qa-artifacts/ui-after",{recursive:true});
    for(const method of ["label","center","keyboard"] as const){
      await page.goto(path);
      await expect(page.locator(".school-shell")).toHaveAttribute("data-platform",adapter);
      await expect(page.locator(".school-shell")).toHaveAttribute("data-persona","admin");
      await expect(summary).toHaveAccessibleName("Klassendaten bearbeiten");
      await expect(summary).toBeVisible();
      await expect(editor).toHaveCount(0);
      await expect(panel).toHaveJSProperty("open",false);
      await summary.scrollIntoViewIfNeeded();
      const bounds=await summary.boundingBox();
      expect(bounds?.width??0).toBeGreaterThanOrEqual(min);
      expect(bounds?.height??0).toBeGreaterThanOrEqual(min);
      const points=await summary.evaluate(el=>{
        const text=Array.from(el.childNodes).find(n=>n.nodeType===Node.TEXT_NODE&&n.textContent?.trim());
        if(!text)throw Error("Existing Class disclosure label is not rendered");
        const range=document.createRange();
        range.selectNodeContents(text);
        const label=range.getBoundingClientRect(),row=el.getBoundingClientRect();
        const point=(rect:DOMRect)=>({x:rect.x+rect.width/2,y:rect.y+rect.height/2});
        const isHit=({x,y}:{x:number;y:number})=>el.contains(document.elementFromPoint(x,y));
        return {label:point(label),center:point(row),labelHit:isHit(point(label)),centerHit:isHit(point(row)),
          distinct:Math.abs(point(label).x-point(row).x)>4};
      });
      expect(points).toMatchObject({labelHit:true,centerHit:true,distinct:true});
      await panel.evaluate(el=>{
        el.setAttribute("data-qa-open-changes","0");
        new MutationObserver(list=>{
          const count=Number(el.getAttribute("data-qa-open-changes"))+list.length;
          el.setAttribute("data-qa-open-changes",String(count));
        }).observe(el,{attributes:true,attributeFilter:["open"]});
      });
      if(method==="keyboard"){
        for(let i=0;i<36&&!await summary.evaluate(el=>el===document.activeElement);i++)await page.keyboard.press("Tab");
        await expect(summary).toBeFocused();
        await page.keyboard.press("Enter");
      }else{
        const {x,y}=points[method];
        if(mobile)await page.touchscreen.tap(x,y);
        else await page.mouse.click(x,y);
      }
      await expect(panel).toHaveJSProperty("open",true);
      await expect(panel).toHaveAttribute("data-qa-open-changes","1");
      await expect(editor).toBeVisible();
      await expect(page).toHaveURL(new URL(path,localOrigin).href);
      if(method==="keyboard")await summary.screenshot({
        path:`qa-artifacts/ui-after/class-disclosure-target-${adapter}.png`,animations:"disabled",
      });
      expect(writes).toEqual([]);
      expect(await read()).toEqual(before);
    }
  }finally{await school.close();}
});

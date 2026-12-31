import {expect,test} from "@playwright/test";
import {schoolFixtures} from "../fixtures/school";
import {setUpCalendar} from "../fixtures/calendar";
import {w27HomeworkOrder} from "../fixtures/w27-homework-order";
import {localOrigin,performanceProduction} from "../support/target";

test("W27 signed Guardian homework shows due-prioritized unassessed items and genuine zero/history, child scoped",async({browser})=>{
  test.setTimeout(150_000);
  const school=schoolFixtures();
  try{
    await school.seed();const admin=await school.bearer("admin","admin");
    const {family,read,signed,sibling,acceptance:a}=await w27HomeworkOrder(school,await setUpCalendar(school,admin));
    const context=await browser.newContext({baseURL:localOrigin,viewport:{width:390,height:820},serviceWorkers:"block"});
    try{
      await context.addCookies([{name:performanceProduction?"__Host-madrasty-session":"madrasty-session",value:family.token,url:localOrigin,httpOnly:true,secure:performanceProduction,sameSite:"Lax"}]);
      const page=await context.newPage();const writes:string[]=[];
      page.on("request",r=>{if(new URL(r.url()).pathname.startsWith("/api/v1/academics/homework")&&!['GET','HEAD','OPTIONS'].includes(r.method()))writes.push(r.method())});
      const check=async(child:string,order:typeof a.ordered,marked:boolean)=>{
        await page.goto(`/de/school/more/homework?child=${child}`);
        const group=page.locator("details.homework-subject-group");await expect(group).toHaveCount(marked?4:2);
        await expect(page.getByText("Abgabestatus nicht erfasst. Angezeigt werden die geladenen Hausaufgaben.",{exact:true})).toBeVisible();
        const current=page.locator('[data-homework-phase="unassessed"]');const history=page.locator('[data-homework-phase="assessed"]');
        await expect(current.getByRole("heading",{name:"Hausaufgaben ohne Punktzahl",exact:true})).toBeVisible();
        await expect(current.locator("button.group-row")).toHaveCount(marked?2:4);
        if(marked){
          await expect(history.getByRole("heading",{name:"Bewertete Hausaufgaben · Verlauf",exact:true})).toBeVisible();
          await expect(history.locator("button.group-row")).toHaveCount(2);
        }else await expect(history).toHaveCount(0);
        const rows=group.locator("button.group-row");await expect(rows).toHaveCount(4);
        await expect.poll(()=>rows.evaluateAll(nodes=>nodes.map(node=>node.id))).toEqual(order.map(w=>`homework-row-${w.id}`));
        for(const [index,work] of order.entries()){
          const row=rows.nth(index);await expect(row).toContainText(work.title);
          const score=marked?work.score:null;
          await expect(row.locator(".reference-homework-score")).toHaveText(score===null?"Unbewertet":`${new Intl.NumberFormat("de").format(score)} / 20`);
          if(score===null)await expect(row).toContainText(work.dueOn===a.day?"Heute fällig":"Bevorstehender Abgabetermin");
          else await expect(row).not.toContainText("Bevorstehender Abgabetermin");
        }
      };
      await check(a.childId,a.ordered,true);await page.screenshot({path:test.info().outputPath("w27-ordered.png"),fullPage:true});
      await check(a.siblingId,a.siblingOrdered,false);await page.screenshot({path:test.info().outputPath("w27-sibling-unassessed.png"),fullPage:true});
      expect(writes).toEqual([]);expect(await read(a.childId)).toEqual(signed);expect(await read(a.siblingId)).toEqual(sibling);
    }finally{await context.close()}
  }finally{await school.close()}
});

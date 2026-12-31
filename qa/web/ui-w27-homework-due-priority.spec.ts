import {randomUUID} from "node:crypto";
import {fixtureApi} from "../support/api";
import {homeworkGradeRow} from "../../packages/contracts/src/academics/gradebook";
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
        const group=page.locator("details.homework-subject-group");await expect(group).toHaveCount(marked?4:3);
        await expect(page.getByText("Angezeigt werden die geladenen Hausaufgaben.",{exact:true})).toHaveCount(0);
        await expect(page.getByLabel("Fach",{exact:true})).toBeVisible();
        const current=page.locator('[data-homework-phase="today"], [data-homework-phase="upcoming"]');const history=page.locator('[data-homework-phase="assessed"]');
        await expect(current.getByRole("heading",{name:"Heute fällig",exact:true})).toBeVisible();
        if(!marked)await expect(current.getByRole("heading",{name:"Kommende Aufgaben",exact:true})).toBeVisible();
        await expect(current.locator("button.group-row")).toHaveCount(marked?1:4);
        if(marked){
          const received=page.locator('[data-homework-phase="received"]');
          await expect(received.getByRole("heading",{name:"Abgegeben · Bewertung ausstehend",exact:true})).toBeVisible();
          await expect(received.locator("button.group-row")).toHaveCount(1);
          await expect(received.locator("button.group-row")).toHaveAttribute("id",`homework-row-${a.receivedId}`);
          await expect(current.locator(`#homework-row-${a.notReceivedId}`)).toContainText("Nicht abgegeben");
          await expect(history.getByRole("heading",{name:"Bewertete Hausaufgaben · Verlauf",exact:true})).toBeVisible();
          await expect(history.locator("button.group-row")).toHaveCount(2);
        }else {await expect(history).toHaveCount(0);await expect(page.locator('[data-homework-phase="received"]')).toHaveCount(0);}
        const rows=group.locator("button.group-row");await expect(rows).toHaveCount(4);
        await expect.poll(()=>rows.evaluateAll(nodes=>nodes.map(node=>node.id))).toEqual(order.map(w=>`homework-row-${w.id}`));
        for(const [index,work] of order.entries()){
          const row=rows.nth(index);await expect(row).toContainText(work.title);
          const score=marked?work.score:null;
          await expect(row).toContainText(marked&&work.id===a.receivedId?"Abgegeben":marked&&work.id===a.notReceivedId?"Nicht abgegeben":"Abgabestatus nicht erfasst");
          await expect(row.locator(".reference-homework-score")).toHaveText(score===null?"Unbewertet":`${new Intl.NumberFormat("de").format(score)} / 20`);
          if(score===null)await expect(row).toContainText(work.dueOn===a.day?"Heute fällig":"Bevorstehender Abgabetermin");
          else await expect(row).not.toContainText("Bevorstehender Abgabetermin");
        }
        const filter=page.getByLabel("Fach",{exact:true});const value=await filter.locator("option").nth(1).getAttribute("value");
        await filter.selectOption(value!);await expect(rows).toHaveCount(2);await filter.selectOption("");await expect(rows).toHaveCount(4);
      };
      await check(a.childId,a.ordered,true);await page.screenshot({path:test.info().outputPath("w27-ordered.png"),fullPage:true});
      await check(a.siblingId,a.siblingOrdered,false);await page.screenshot({path:test.info().outputPath("w27-sibling-unassessed.png"),fullPage:true});
      expect(writes).toEqual([]);expect(await read(a.childId)).toEqual(signed);expect(await read(a.siblingId)).toEqual(sibling);
    }finally{await context.close()}
    // Distinct signed teacher browser proves the missing state is explicitly editable,
    // a successful receipt updates exact full counts, and the sibling stays unknown.
    const teacher={token:await school.bearer("teacher","teacher"),persona:"teacher" as const};
    const grading=`/academics/homework/${a.notReceivedId}/grades`;
    const roster=async()=>homeworkGradeRow.array().parse((await fixtureApi(school,grading,teacher)).payload.data);
    const baseline=await roster(),target=baseline.find(r=>r.studentId===a.childId)!;
    const targetSibling=baseline.find(r=>r.studentId===a.siblingId)!;
    expect(target.submission).toEqual({state:"not_received",revision:1});
    expect(targetSibling.submission).toEqual({state:"unknown",revision:0});
    const teacherContext=await browser.newContext({baseURL:localOrigin,viewport:{width:390,height:820},serviceWorkers:"block"});
    try{
      const prefix=performanceProduction?"__Host-madrasty-":"madrasty-";
      const cookie={url:localOrigin,secure:performanceProduction,sameSite:"Lax" as const};
      await teacherContext.addCookies([{...cookie,name:prefix+"session",value:teacher.token,httpOnly:true},
        {...cookie,name:prefix+"csrf",value:randomUUID().replaceAll("-","").repeat(2)},
        {...cookie,name:"madrasty-ui-locale",value:"de"}]);
      const page=await teacherContext.newPage();
      await page.goto(`/de/school/more/grading?work=${a.notReceivedId}`);
      const owner=page.locator(".teacher-gradebook ul.group-list > li").filter({has:page.getByText(target.studentNumber,{exact:true})});
      const siblingRow=page.locator(".teacher-gradebook ul.group-list > li").filter({has:page.getByText(targetSibling.studentNumber,{exact:true})});
      await expect(owner).toContainText("Nicht abgegeben");
      await expect(siblingRow).toContainText("Nicht erfasst");
      await expect(owner.getByRole("button",{name:"Abgabe erfassen",exact:true})).toBeHidden();
      await owner.getByText("Abgabestatus ändern",{exact:true}).click();
      const action=owner.getByRole("button",{name:"Abgabe erfassen",exact:true});
      await expect(action).toBeEnabled();
      const receipt=page.waitForResponse(r=>r.url().includes(`/submission/${a.childId}`)&&r.request().method()==="PATCH");
      await action.click();
      expect((await receipt).status()).toBe(200);
      await expect(owner).toContainText("Abgabestatus: Abgegeben");
      await expect(owner.getByRole("button",{name:"Abgabe erfassen",exact:true})).toBeDisabled();
      if(await owner.locator("details.grade-submission-actions").getAttribute("open")!==null)await owner.getByText("Abgabestatus ändern",{exact:true}).click();
      await expect(owner.getByRole("button",{name:"Nichtabgabe erfassen",exact:true})).toBeHidden();
      const grade=owner.locator(`[id="grade-individual-${a.childId}"]`);
      await expect(grade).toHaveAccessibleName(`Einzelbewertung · ${target.studentName}`);
      await expect(grade).toHaveText("Bewerten");
      await expect(grade).toBeEnabled();
      await expect.poll(async()=> (await roster()).find(r=>r.studentId===a.childId)?.submission).toEqual({state:"received",revision:2});
      expect((await roster()).find(r=>r.studentId===a.siblingId)).toEqual(targetSibling);
      expect((await read(a.childId)).find(r=>r.id===a.notReceivedId)?.submission?.state).toBe("received");
      expect(await read(a.siblingId)).toEqual(sibling);
      for(const width of [320,390]){await page.setViewportSize({width,height:820});await owner.scrollIntoViewIfNeeded();
        expect(await grade.evaluate(el=>el.clientHeight<=62&&el.scrollWidth<=el.clientWidth)).toBe(true);
        await page.screenshot({path:test.info().outputPath(`w10-submission-de-${width}.png`),animations:"disabled"});}
      await teacherContext.addCookies([{...cookie,name:"madrasty-ui-locale",value:"ar"}]);
      await page.goto(`/ar/school/more/grading?work=${a.notReceivedId}`);
      await expect(grade).toHaveText("تقييم");
      await expect(owner.getByRole("button",{name:"تسجيل عدم التسليم",exact:true})).toBeHidden();
      for(const width of [320,390]){await page.setViewportSize({width,height:820});await owner.scrollIntoViewIfNeeded();
        expect(await grade.evaluate(el=>el.clientHeight<=62&&el.scrollWidth<=el.clientWidth)).toBe(true);
        await page.screenshot({path:test.info().outputPath(`w10-submission-ar-${width}.png`),animations:"disabled"});}
    }finally{await teacherContext.close()}
  }finally{await school.close()}
});

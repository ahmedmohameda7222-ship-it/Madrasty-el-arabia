import {randomUUID} from "node:crypto";
import {fixtureApi} from "../support/api";
import {homeworkGradeRow} from "../../packages/contracts/src/academics/gradebook";
import {expect,test} from "@playwright/test";
import {schoolFixtures} from "../fixtures/school";
import {setUpCalendar} from "../fixtures/calendar";
import {w27HomeworkOrder} from "../fixtures/w27-homework-order";
import {localOrigin,performanceProduction} from "../support/target";

test("W27 signed Guardian homework partitions receipt status, genuine zero, pagination and correction without child leakage",async({browser})=>{
  test.setTimeout(180_000);
  const school=schoolFixtures();
  try{
    await school.seed();const admin=await school.bearer("admin","admin");
    const {family,read,signed,sibling,acceptance:a}=await w27HomeworkOrder(school,await setUpCalendar(school,admin));
    const context=await browser.newContext({baseURL:localOrigin,viewport:{width:390,height:820},serviceWorkers:"block"});
    try{
      await context.addCookies([{name:performanceProduction?"__Host-madrasty-session":"madrasty-session",value:family.token,url:localOrigin,httpOnly:true,secure:performanceProduction,sameSite:"Lax"}]);
      const page=await context.newPage();const writes:string[]=[];
      page.on("request",r=>{if(new URL(r.url()).pathname.startsWith("/api/v1/academics/homework")&&!['GET','HEAD','OPTIONS'].includes(r.method()))writes.push(r.method())});
      const check=async(child:string,authorized:typeof signed)=>{
        await page.goto(`/de/school/more/homework?child=${child}`);
        const tabs=page.locator(".guardian-homework-tabs"),open=tabs.getByRole("button",{name:"Offen",exact:true}),completed=tabs.getByRole("button",{name:"Abgeschlossen",exact:true});
        const rows=page.locator(".guardian-homework-rows button.group-row");
        const verify=async(view:"open"|"completed")=>{
          const expected=authorized.filter(row=>(row.submission?.state==="received")===(view==="completed"))
            .sort((a,b)=>(view==="open"?a.dueOn.localeCompare(b.dueOn):b.dueOn.localeCompare(a.dueOn))||a.id.localeCompare(b.id));
          await expect(view==="open"?open:completed).toHaveAttribute("aria-pressed","true");
          await expect(view==="open"?completed:open).toHaveAttribute("aria-pressed","false");
          await expect(rows).toHaveCount(expected.length);
          if(!expected.length)await expect(page.getByText(view==="open"?"Keine offenen Hausaufgaben":"Keine abgeschlossenen Hausaufgaben",{exact:true})).toBeVisible();
          await expect.poll(()=>rows.evaluateAll(nodes=>nodes.map(node=>node.id))).toEqual(expected.map(w=>`homework-row-${w.id}`));
          for(const [index,work] of expected.entries()){
            const row=rows.nth(index);await expect(row).toContainText(work.title);
            await expect(row).toContainText(view==="completed"&&work.score!==null?"Bewertet":work.submission?.state==="received"?"Abgegeben":work.submission?.state==="not_received"?"Nicht abgegeben":"Abgabestatus nicht erfasst");
            const score=row.locator(".reference-homework-score");
            if(work.score!==null)await expect(score).toHaveText(`${new Intl.NumberFormat("de").format(work.score)} / 20`);else await expect(score).toHaveCount(0);
            if(view==="open"&&work.dueOn===a.day)await expect(row).toContainText("Heute fällig");
          }
          if(expected.length){
            const first=rows.first(),id=await first.getAttribute("id");await first.click();
            await expect(page.locator("[data-homework-detail]")).toBeVisible();
            await expect(page.locator("[data-homework-detail]")).toContainText(expected[0].title);
            await page.locator('button[data-academic-back="homework"]:visible').click();
            await expect(page.locator(`#${id}`)).toBeVisible();await expect(view==="open"?open:completed).toHaveAttribute("aria-pressed","true");
          }
        };
        await expect(open).toHaveAttribute("aria-pressed","true");await expect(page.getByLabel("Fach",{exact:true})).toBeVisible();
        await verify("open");const filter=page.getByLabel("Fach",{exact:true});const value=await filter.locator("option").nth(1).getAttribute("value");
        await filter.selectOption(value!);await expect(rows).toHaveCount(authorized.filter(row=>row.submission?.state!=="received"&&row.subjectId===value).length);await filter.selectOption("");
        await completed.click();await verify("completed");
        await page.screenshot({path:test.info().outputPath(child===a.childId?"w27-completed.png":"w27-sibling-completed-empty.png"),fullPage:true});
        await open.click();await verify("open");
      };
      await check(a.childId,signed);await page.screenshot({path:test.info().outputPath("w27-ordered.png"),fullPage:true});
      await check(a.siblingId,sibling);await page.screenshot({path:test.info().outputPath("w27-sibling-unassessed.png"),fullPage:true});
      // Actual signed first page of size one: an absent view is incomplete,
      // never a definitive zero. The normal cursor fetch then completes it.
      let heldPage=false;
      await context.route(url=>url.pathname==="/api/v1/academics/homework"&&url.searchParams.get("childId")===a.childId&&!url.searchParams.has("cursor"),async route=>{
        const actual=new URL(route.request().url());actual.searchParams.set("limit","1");
        const response=await route.fetch({url:actual.href});expect(response.status()).toBe(200);
        const payload=await response.json();expect(payload.data).toHaveLength(1);expect(payload.meta?.nextCursor).toBeTruthy();heldPage=true;await route.fulfill({response});
      });
      await page.goto(`/de/school/more/homework?child=${a.childId}`);const tabs=page.locator(".guardian-homework-tabs"),rows=page.locator(".guardian-homework-rows button.group-row");
      await expect.poll(()=>heldPage).toBe(true);await expect(page.getByLabel("Fach",{exact:true})).toBeVisible();
      if(await rows.count())await tabs.getByRole("button",{name:"Abgeschlossen",exact:true}).click();
      await expect(page.getByText("Weitere Aufgaben laden, um die Liste vollständig zu prüfen.",{exact:true})).toBeVisible();
      await expect(page.getByText(/Keine (offenen|abgeschlossenen) Hausaufgaben/)).toHaveCount(0);
      await page.getByRole("button",{name:"Weitere anzeigen",exact:true}).click();await expect(rows).toHaveCount(2);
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
    // Parent readback after the actual teacher receipt and after a corrected
    // non-receipt: no UI-derived completion or guardian write.
    const follow=await browser.newContext({baseURL:localOrigin,viewport:{width:390,height:820},serviceWorkers:"block"});
    try{
      await follow.addCookies([{name:performanceProduction?"__Host-madrasty-session":"madrasty-session",value:family.token,url:localOrigin,httpOnly:true,secure:performanceProduction,sameSite:"Lax"}]);
      const page=await follow.newPage(),path=`/de/school/more/homework?child=${a.childId}`;
      const tabs=page.locator(".guardian-homework-tabs"),row=page.locator(`#homework-row-${a.notReceivedId}`),open=tabs.getByRole("button",{name:"Offen",exact:true}),completed=tabs.getByRole("button",{name:"Abgeschlossen",exact:true});
      const writes:string[]=[];page.on("request",r=>{if(new URL(r.url()).pathname.startsWith("/api/v1/academics/homework")&&!['GET','HEAD','OPTIONS'].includes(r.method()))writes.push(r.method())});
      await page.goto(path);await expect(page.locator(".guardian-homework-rows button.group-row")).toHaveCount(1);await expect(row).toHaveCount(0);
      await completed.click();await expect(row).toContainText("Abgegeben");
      const correction=(await fixtureApi(school,`/academics/homework/${a.notReceivedId}/submission/${a.childId}`,{...teacher,method:"PATCH",key:randomUUID(),body:{state:"not_received",revision:2},status:200})).payload.data;
      expect(correction.state).toBe("not_received");expect(correction.revision).toBe(3);
      await page.reload();await expect(page.locator(".guardian-homework-rows button.group-row")).toHaveCount(2);await expect(row).toHaveCount(0);
      await open.click();await expect(row).toContainText("Nicht abgegeben");expect(writes).toEqual([]);expect(await read(a.siblingId)).toEqual(sibling);
    }finally{await follow.close()}
  }finally{await school.close()}
});

import {createHash,randomUUID} from "node:crypto";
import {mkdir,writeFile} from "node:fs/promises";
import {expect,test,type Request} from "@playwright/test";
import {attendanceChanges,attendanceEditInput,attendanceSheetSchema} from "../../packages/contracts/src/attendance/sheets";
import {setUpCalendar} from "../fixtures/calendar";
import {schoolClock} from "../fixtures/clock";
import {schoolFixtures} from "../fixtures/school";
import {fixtureApi} from "../support/api";
import {browserOptionsFor} from "../support/editor-platform";
import {localOrigin,performanceProduction} from "../support/target";

const adapter=process.env.QA_V3_ATTENDANCE_RETRY_ADAPTER??"android";
test.use({...browserOptionsFor(adapter),serviceWorkers:"block"});
function barrier(){
  let release!:()=>void;
  const wait=new Promise<void>(resolve=>{release=resolve;});
  return {wait,release};
}

test("UI-T05-03 actual Attendance Save retains the staged row after a recoverable rejection and verifies one authoritative retry",async({page,context,browserName})=>{
  test.setTimeout(150_000);
  expect(browserName).toBe(adapter==="ios"?"webkit":"chromium");
  const school=schoolFixtures(),rejectFirst=barrier(),deliverRetry=barrier();
  try{
    await school.seed();
    const admin=await school.bearer("admin","admin"),teacher=await school.bearer("teacher","teacher");
    const {apple,ids}=await setUpCalendar(school,admin);
    const day=schoolClock.nextMonth+"-23";
    const path=`/attendance/classes/${apple.id}/days/${day}`;
    const actor={token:teacher,persona:"teacher"} as const;
    const opened=attendanceSheetSchema.parse((await fixtureApi(school,path+"/open",{
      ...actor,method:"POST",key:randomUUID(),
    })).payload.data);
    expect(opened.id).toBeTruthy();
    expect(opened.state).toBe("open");
    expect(opened.canMark).toBe(true);
    const target=opened.rows.find(row=>row.studentId===ids.omar);
    const sibling=opened.rows.find(row=>row.studentId===ids.ahmed);
    expect(target?.status).toBeNull();
    expect(sibling?.status).toBeNull();
    expect(target?.locked).toBe(false);
    const row=target!;
    const edits={edits:[{rowId:row.id,revision:row.revision,status:"present"}]};
    const endpoint=`/api/v1/attendance/sheets/${opened.id}/rows`;
    const attempts:{body:unknown;key:string|undefined}[]=[];
    const providerStatuses:number[]=[];
    let extraWrites=0,explicitRetry=false;
    const matches=(request:Request)=>{
      const url=new URL(request.url());
      return url.origin===localOrigin&&url.pathname===endpoint&&request.method()==="PATCH";
    };
    page.on("request",request=>{
      const url=new URL(request.url());
      if(url.origin===localOrigin&&url.pathname.startsWith("/api/v1/attendance/")&&request.method()!=="GET"&&!matches(request))
        extraWrites++;
    });
    await page.route(url=>url.origin===localOrigin&&url.pathname===endpoint,async route=>{
      const request=route.request();
      if(!matches(request))return route.continue();
      attempts.push({body:request.postDataJSON(),key:request.headers()["idempotency-key"]});
      if(attempts.length===1){
        // A known no-commit v1 response at the test boundary, not a local
        // synthetic success. Transport-uncertain requests use the product's
        // separate automatic sync path and are intentionally not substituted.
        await rejectFirst.wait;
        const requestId=randomUUID();
        return route.fulfill({status:429,json:{error:{code:"throttled",messageKey:"error.throttled",requestId}},
          headers:{"x-request-id":requestId,"cache-control":"private, no-store"}});
      }
      if(attempts.length!==2||!explicitRetry)return route.abort("failed");
      const response=await route.fetch({maxRedirects:0,maxRetries:0});
      providerStatuses.push(response.status());
      await deliverRetry.wait;
      return route.fulfill({response});
    });
    await context.addCookies([
      {name:performanceProduction?"__Host-madrasty-session":"madrasty-session",value:teacher,url:localOrigin,
        httpOnly:true,secure:performanceProduction,sameSite:"Lax"},
      {name:performanceProduction?"__Host-madrasty-csrf":"madrasty-csrf",value:randomUUID().replaceAll("-","")+randomUUID().replaceAll("-",""),url:localOrigin,
        secure:performanceProduction,sameSite:"Lax"},
    ]);
    const read=async()=>attendanceSheetSchema.parse((await fixtureApi(school,path,actor)).payload.data);
    async function unchanged(){
      const actual=await read();
      expect(actual.id).toBe(opened.id);
      expect(actual.state).toBe("open");
      expect(actual.rows).toEqual(opened.rows);
    }
    await page.goto(`/de/school/attendance?date=${day}&class=${apple.id}`);
    const shell=page.locator(".school-shell"),sheet=page.locator(".teacher-attendance-sheet");
    await expect(shell).toHaveAttribute("data-platform",adapter);
    await expect(shell).toHaveAttribute("data-persona","teacher");
    const mark=sheet.getByRole("combobox",{name:row.displayName,exact:true});
    const save=sheet.getByRole("button",{name:"Entwurf speichern",exact:true});
    const notice=sheet.getByRole("alert").filter({hasText:/^Warten Sie kurz und versuchen Sie es erneut\.$/});
    const saved=sheet.getByRole("status").filter({hasText:/^Gespeichert$/});
    const activate=async(control:ReturnType<typeof page.getByRole>)=>{
      if(adapter==="web")await control.click();else await control.tap();
    };
    await mkdir("qa-artifacts/ui-after",{recursive:true});
    const shots:{path:string;sha256:string}[]=[];
    const capture=async (phase:string)=>{
      const path=`qa-artifacts/ui-after/attendance-save-retry-${adapter}-${phase}.png`;
      const png=await sheet.screenshot({path,animations:"disabled",timeout:8000});
      shots.push({path,sha256:createHash("sha256").update(png).digest("hex")});
    };
    async function tapWhileDisabled(){
      await expect(save).toBeDisabled();
      await expect(save).toHaveAttribute("aria-busy","true");
      await save.scrollIntoViewIfNeeded();
      expect(await save.evaluate(el=>{
        const {x,y,width,height}=el.getBoundingClientRect();
        return el.contains(document.elementFromPoint(x+width/2,y+height/2));
      })).toBe(true);
      const {x,y,width,height}=(await save.boundingBox())!;
      if(adapter==="web")await page.mouse.click(x+width/2,y+height/2);
      else await page.touchscreen.tap(x+width/2,y+height/2);
    }
    const assertAttempt=(n:number)=>{
      const attempt=attempts[n];
      expect(attempt.key).toMatch(/^[a-f0-9-]{36}$/);
      expect(attendanceEditInput.parse(attempt.body)).toEqual(edits);
    };
    await expect(mark).toBeEnabled();
    await expect(mark).toHaveValue("");
    await mark.selectOption("present");
    await mark.blur();
    await expect(mark).toHaveValue("present");
    await expect(save).toBeEnabled();
    expect(attempts).toHaveLength(0);
    await unchanged();

    await activate(save);
    await expect.poll(()=>attempts.length).toBe(1);
    assertAttempt(0);
    await tapWhileDisabled();
    await expect(mark).toHaveValue("present");
    await expect(saved).toHaveCount(0);
    expect(providerStatuses).toEqual([]);
    await unchanged();
    await capture("held");
    expect(attempts).toHaveLength(1);

    const rejected=page.waitForResponse(response=>matches(response.request())&&response.status()===429);
    rejectFirst.release();
    await rejected;
    await expect(notice).toBeVisible();
    await expect(save).toBeEnabled();
    await expect(mark).toHaveValue("present");
    await expect(saved).toHaveCount(0);
    await unchanged();
    await capture("rejected");
    expect(attempts).toHaveLength(1);
    expect(providerStatuses).toEqual([]);

    const verified=page.waitForResponse(response=>matches(response.request())&&response.status()===200);
    explicitRetry=true;
    await activate(save);
    await expect.poll(()=>providerStatuses).toEqual([200]);
    assertAttempt(1);
    // A definite 4xx clears the old attempt identity, unlike an ambiguous
    // dropped response. The actual row, revision and pending value are unchanged.
    expect(attempts[1].key).not.toBe(attempts[0].key);
    await expect(mark).toHaveValue("present");
    await expect(saved).toHaveCount(0);
    await tapWhileDisabled();
    const committed=await read();
    expect(committed.state).toBe("open");
    expect(committed.rows).toEqual(opened.rows.map(entry=>entry.id===row.id
      ?{...entry,status:"present",revision:entry.revision+1}:entry));
    expect(attempts).toHaveLength(2);
    deliverRetry.release();
    const changes=attendanceChanges.parse((await (await verified).json()).data);
    expect(changes.applied).toEqual(committed.rows.filter(entry=>entry.id===row.id));
    expect(changes.conflicts).toEqual([]);
    expect(changes.skippedLocked).toEqual([]);
    await expect(saved).toBeVisible();
    await expect(notice).toHaveCount(0);
    await expect(mark).toHaveValue("present");
    await expect(save).toBeDisabled();
    await capture("saved");
    expect((await read()).rows).toEqual(committed.rows);
    expect(attempts).toHaveLength(2);
    expect(providerStatuses).toEqual([200]);
    expect(extraWrites).toBe(0);
    await mkdir("qa-artifacts/ui-manifests",{recursive:true});
    await writeFile("qa-artifacts/ui-manifests/attendance-save-retry-"+adapter+".json",JSON.stringify({
      caseId:"UI-T05-03",owner:"WF-013",mode:"opened-attendance-row-save",candidate:process.env.GITHUB_SHA??null,fixture:school.run,adapter,
      browserRejectionStatus:429,expectedRetryIdentity:"new-key-for-definite-429-identical-row-revision-value",
      attempts:attempts.length,changedExactlyOneRow:true,stagedValueRetained:true,providerStatuses,extraWrites,
      signedCommitBeforeUiDelivery:true,shots,
    }));
  }finally{
    rejectFirst.release();
    deliverRetry.release();
    await school.close();
  }
});

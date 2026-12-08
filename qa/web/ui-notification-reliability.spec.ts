import {randomUUID} from "node:crypto";
import {mkdirSync,writeFileSync} from "node:fs";
import {expect,test} from "@playwright/test";
import {schoolFixtures} from "../fixtures/school";
import {setUpCalendar} from "../fixtures/calendar";
import {fixtureApi} from "../support/api";
import {localOrigin,performanceProduction} from "../support/target";

for(const locale of ["ar","de"] as const){
  test("visible notification inbox refreshes from a real newly projected message "+locale,async({page,context},testInfo)=>{
    test.setTimeout(120000);
    const school=schoolFixtures();
    try{
      await school.seed();
      const admin=await school.bearer("admin","admin");
      await setUpCalendar(school,admin);
      const principal=locale==="ar"?"guardian-ar":"guardian-de";
      const guardian=await school.bearer(principal,"guardian"),teacher=await school.bearer("teacher","teacher");
      const directory=(await fixtureApi(school,"/directory",{token:guardian})).payload.data;
      const target=directory.find((c:{displayName:string})=>c.displayName==="يوسف عبد الرحمن محمود").target;
      const thread=(await fixtureApi(school,"/threads",{token:guardian,persona:"guardian",method:"POST",key:randomUUID(),body:{target}})).payload.data.threadId;
      await context.addCookies([
        {name:performanceProduction?"__Host-madrasty-session":"madrasty-session",value:guardian,url:localOrigin,httpOnly:true,secure:performanceProduction,sameSite:"Lax"},
        {name:performanceProduction?"__Host-madrasty-csrf":"madrasty-csrf",value:randomUUID().replaceAll("-","")+randomUUID().replaceAll("-",""),url:localOrigin,secure:performanceProduction,sameSite:"Lax"},
      ]);
      await page.setViewportSize({width:393,height:844});
      await page.bringToFront();
      const loaded=page.waitForResponse(response=>new URL(response.url()).pathname==="/api/v1/notifications"&&response.ok());
      await page.goto("/"+locale+"/school/more/notifications");
      await loaded;
      if(performanceProduction)expect(await page.evaluate(()=>window.isSecureContext&&location.protocol==="https:")).toBe(true);
      await expect(page.locator(".comms-notifications")).toBeVisible();
      const previous=new Set((await school.notificationSourceEvidence(principal,thread)).notices.map(n=>n.id));
      const id=randomUUID();
      await fixtureApi(school,"/threads/"+thread+"/messages",{token:teacher,persona:"teacher",method:"POST",key:id,status:201,
        body:{clientMessageId:id,body:"Synthetic notification refresh "+id}});
      const secret=process.env.SCHOOL_WORKER_SECRET;
      expect(secret).toBeTruthy();
      let fresh:string|undefined;
      for(let i=0;i<24;i++){
        const evidence=await school.notificationSourceEvidence(principal,thread);
        fresh=evidence.notices.find(n=>n.template==="human_message"&&!previous.has(n.id))?.id;
        if(fresh)break;
        await fixtureApi(school,"/internal/dispatch",{method:"POST",token:secret});
      }
      expect(fresh,"real committed message must project a notice").toBeTruthy();
      // The service-worker's opaque wake signal is simulated, not the delivery
      // provider or API. The list still reads the real scoped database.
      await page.evaluate(()=>window.dispatchEvent(new Event("madrasty-notices-changed")));
      const link=page.locator('.comms-notifications a[href*="notice='+fresh+'"]');
      await expect(link).toBeVisible({timeout:5000});
      mkdirSync("qa-artifacts/notification-reliability",{recursive:true});
      const artifactPrefix=performanceProduction?"production-"+testInfo.project.name+"-":"";
      for(const width of [320,393,430]){
        await page.setViewportSize({width,height:844});
        await page.emulateMedia({colorScheme:width===393?"dark":"light",reducedMotion:"reduce"});
        await expect(link).toBeVisible();
        expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);
        await page.screenshot({path:"qa-artifacts/notification-reliability/"+artifactPrefix+locale+"-"+width+".png",animations:"disabled"});
      }
      // Observe real network lifecycle without logging credentials or bodies.
      const threadPath="/api/v1/threads/"+thread;
      const started=Date.now();
      const relevant=(url:string)=>new URL(url).pathname===threadPath;
      const stages:{stage:string;method:string;phase:string;ms:number;status?:number}[]=[];
      const stage=(url:string)=>{
        const path=new URL(url).pathname;
        if(path==="/api/v1/notifications/"+fresh)return "notice";
        if(path===threadPath)return "thread";
        if(path===threadPath+"/messages")return "messages";
      };
      page.on("request",request=>{
        const name=stage(request.url());
        if(name)stages.push({stage:name,method:request.method(),phase:"start",ms:Date.now()-started});
      });
      page.on("response",response=>{
        const name=stage(response.url());
        if(name)stages.push({stage:name,method:response.request().method(),phase:"response",ms:Date.now()-started,status:response.status()});
      });
      page.on("request",request=>{if(relevant(request.url()))console.info("notification-thread GET started",locale,Date.now()-started);});
      page.on("response",response=>{if(relevant(response.url()))console.info("notification-thread GET status",locale,response.status(),Date.now()-started);});
      page.on("requestfailed",request=>{if(relevant(request.url()))console.info("notification-thread GET failed",locale,request.failure()?.errorText,Date.now()-started);});
      // URL commitment does not imply the authenticated thread read has finished.
      // Bound the real request separately; the fresh-inbox and render assertions remain.
      const [threadRead]=await Promise.all([
        page.waitForResponse(response=>relevant(response.url())&&response.request().method()==="GET",{timeout:20000}),
        link.click(),
      ]);
      expect(threadRead.status(),"authorized destination GET must succeed").toBe(200);
      await expect.poll(()=>new URL(page.url()).searchParams.get("thread"),{timeout:20000}).toBe(thread);
      await expect(page.locator(".comms-message-area")).toBeVisible({timeout:5000});
      await expect(page.locator(".comms-message-area").getByText("Synthetic notification refresh "+id,{exact:true})).toBeVisible({timeout:10000});
      const readyMs=Date.now()-started;
      console.info("notification-to-message ready ms",locale,readyMs);
      // Preserve actual end-to-end cold navigation evidence in each engine.
      // No dev prewarming and no mock of the authenticated destination.
      writeFileSync("qa-artifacts/notification-reliability/"+artifactPrefix+locale+"-timing.json",JSON.stringify({
        locale,browser:testInfo.project.name,mode:performanceProduction?"production":"development",tapToContentMs:readyMs,stages
      },null,2));
      if(performanceProduction)expect(readyMs,"production-build tap-to-content diagnostic budget").toBeLessThanOrEqual(5000);
      const detail=(await fixtureApi(school,"/notifications/"+fresh,{token:guardian})).payload.data;
      expect(detail.state).toBe("open");
      const notices=(await fixtureApi(school,"/notifications?limit=100",{token:guardian})).payload.data;
      expect(notices.find((row:{id:string})=>row.id===fresh)?.readAt).toBeTruthy();
    }finally{await school.close();}
  });
}

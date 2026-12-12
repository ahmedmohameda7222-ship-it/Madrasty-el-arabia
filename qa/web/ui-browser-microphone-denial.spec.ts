import {randomUUID} from "node:crypto";
import {mkdir,writeFile} from "node:fs/promises";
import {expect,test} from "@playwright/test";
import {schoolFixtures} from "../fixtures/school";
import {setUpCalendar} from "../fixtures/calendar";
import {fixtureApi} from "../support/api";
import {browserOptionsFor} from "../support/editor-platform";
import {localOrigin,performanceProduction} from "../support/target";

const adapter=process.env.QA_V3_MIC_PERMISSION_ADAPTER??"android";
const origin=new URL(localOrigin).origin;
const labels={
  de:{mic:"Sprachnachricht aufnehmen",alert:"Erlaube den Zugriff auf das Mikrofon in den Geräte- oder Browsereinstellungen.",
    send:"Senden",attachments:"Anhang hinzufügen",photo:"Foto auswählen",close:"Schließen"},
  ar:{mic:"تسجيل رسالة صوتية",alert:"اسمح بالميكروفون في إعدادات جهازك أو المتصفح.",
    send:"إرسال",attachments:"إضافة مرفق",photo:"اختيار صورة",close:"إغلاق"},
} as const;

// A separate same-origin capability page runs the genuine browser API from a
// trusted tap. It never substitutes navigator.mediaDevices, getUserMedia,
// AudioContext, permissions, or the real signed application document.
const probePath="/__isolated-native-qa-mic-permission";
const probeHtml=`<!doctype html><meta charset="utf-8"><button>Probe</button><script>
document.querySelector("button").onclick=async event=>{
  document.documentElement.dataset.trusted=String(event.isTrusted);
  try{
    const audio=await navigator.mediaDevices.getUserMedia({audio:{channelCount:1},video:false});
    audio.getTracks().forEach(track=>track.stop());
    document.documentElement.dataset.result="unexpected-grant";
  }catch(error){document.documentElement.dataset.result=error instanceof DOMException?error.name:"not-native-dom-exception";}
};
</script>`;

test("UI-T11-09 actual browser microphone denial preserves the authorized composer and localized fallback",async({browser,browserName})=>{
  test.setTimeout(150_000);
  expect(browserName).toBe(adapter==="ios"?"webkit":"chromium");
  const school=schoolFixtures();
  try{
    await school.seed();
    await setUpCalendar(school,await school.bearer("admin","admin"));
    const guardian=await school.bearer("guardian-ar","guardian");
    const api={token:guardian,persona:"guardian"} as const;
    const contacts=(await fixtureApi(school,"/directory",api)).payload.data;
    const target=contacts.find((item:{displayName:string})=>item.displayName==="يوسف عبد الرحمن محمود")?.target;
    expect(target).toBeTruthy();
    const thread=(await fixtureApi(school,"/threads",{...api,method:"POST",key:randomUUID(),body:{target},status:[200,201]})).payload.data.threadId;
    const messagePath="/threads/"+thread+"/messages";
    const original="QA staged authorized transcript";
    const messageId=randomUUID();
    await fixtureApi(school,messagePath,{...api,method:"POST",key:messageId,body:{clientMessageId:messageId,body:original},status:201});
    const read=async()=> (await fixtureApi(school,messagePath+"?limit=30",api)).payload.data;
    const baseline=await read();
    expect(baseline).toHaveLength(1);
    expect(baseline[0].body).toBe(original);
    await mkdir("qa-artifacts/ui-after",{recursive:true});
    const observations=[];
    for(const locale of ["de","ar"] as const){
      const ctx=await browser.newContext({...browserOptionsFor(adapter),baseURL:origin,serviceWorkers:"block"});
      let release=()=>{};
      const hold=new Promise<void>(resolve=>{release=resolve;});
      try{
        const page=await ctx.newPage();
        if(browserName==="chromium"){
          const cdp=await ctx.newCDPSession(page);
          const {targetInfo}=await cdp.send("Target.getTargetInfo");
          expect(targetInfo.browserContextId,"isolated Chromium context is required").toBeTruthy();
          const control=await browser.newBrowserCDPSession();
          try{
            await control.send("Browser.setPermission",{permission:{name:"microphone"},setting:"denied",origin,
              browserContextId:targetInfo.browserContextId});
          }finally{await control.detach();await cdp.detach();}
        }
        let writes=0,obtained=false,forwarded=0;
        let nominated=false,released=false,heldCompanions=0,resumedCompanions=0;
        await ctx.route(()=>true,async route=>{
          const request=route.request(),u=new URL(request.url());
          if(u.origin===origin&&u.pathname===probePath){
            await route.fulfill({status:200,contentType:"text/html; charset=utf-8",body:probeHtml});return;
          }
          if(!["GET","HEAD","OPTIONS"].includes(request.method())&&
            ((u.origin===origin&&u.pathname.startsWith("/api/v1/"))||u.pathname.startsWith("/storage/v1/"))){
            writes++;await route.abort("failed");return;
          }
          if(u.origin===origin&&u.pathname==="/api/v1"+messagePath&&request.method()==="GET"){
            if(!nominated){
              // Claim the one evidence response before any async provider read.
              // A concurrently arriving real GET must not replace the witness
              // or show the protected transcript before we release it.
              nominated=true;
              const response=await route.fetch({maxRedirects:0});
              expect(response.status()).toBe(200);
              const messages=(await response.json()).data;
              expect(messages.filter((item:{body:string})=>item.body===original)).toHaveLength(1);
              obtained=true;
              await hold;
              await route.fulfill({response});
              forwarded++;
              return;
            }
            if(!released){
              heldCompanions++;
              await hold;
              await route.continue();
              resumedCompanions++;
              return;
            }
          }
          await route.continue();
        });
        const probe=await ctx.newPage();
        await probe.goto(origin+probePath);
        const environment=await probe.evaluate(async()=>({
          secure:isSecureContext,
          native:typeof navigator.mediaDevices?.getUserMedia==="function"&&
            Function.prototype.toString.call(navigator.mediaDevices.getUserMedia).includes("[native code]"),
          permission:await navigator.permissions.query({name:"microphone" as PermissionName}).then(value=>value.state,()=>null),
        }));
        expect(environment.secure&&environment.native).toBe(true);
        if(browserName==="chromium")expect(environment.permission).toBe("denied");
        const nativeProbe=probe.getByRole("button",{name:"Probe",exact:true});
        if(adapter==="web")await nativeProbe.click();else await nativeProbe.tap();
        await expect(probe.locator("html"),"A true denial is required; grant, prompt timeout or missing capture device are not accepted")
          .toHaveAttribute("data-result",/^(?:NotAllowedError|SecurityError)$/,{timeout:7000});
        await expect(probe.locator("html")).toHaveAttribute("data-trusted","true");
        const denial=await probe.locator("html").getAttribute("data-result");
        if(browserName==="chromium")expect(denial).toBe("NotAllowedError");
        await probe.close();

        await ctx.addCookies([{name:performanceProduction?"__Host-madrasty-session":"madrasty-session",value:guardian,url:origin,
          httpOnly:true,secure:performanceProduction,sameSite:"Lax"},{name:"madrasty-ui-locale",value:locale,url:origin}]);
        await page.goto("/"+locale+"/school/messages?thread="+thread,{waitUntil:"domcontentloaded"});
        const shell=page.locator(".school-shell"),composer=page.locator(".comms-composer");
        await expect(shell).toHaveAttribute("data-platform",adapter);
        await expect(shell).toHaveAttribute("data-persona","guardian");
        await expect(shell).toHaveAttribute("data-view","thread");
        await expect.poll(()=>obtained).toBe(true);
        await expect(page.getByText(original,{exact:true})).toHaveCount(0);
        expect(forwarded).toBe(0);
        expect(resumedCompanions).toBe(0);
        released=true;
        release();
        await expect.poll(()=>forwarded).toBe(1);
        await expect.poll(()=>resumedCompanions).toBe(heldCompanions);
        await expect(page.getByText(original,{exact:true})).toBeVisible();

        const localeCopy=labels[locale],mic=composer.getByRole("button",{name:localeCopy.mic,exact:true});
        const activate=async(control:typeof mic)=>adapter==="web"?await control.click():await control.tap();
        const capture=async(stage:string)=>await page.screenshot({path:"qa-artifacts/ui-after/browser-mic-denied-"+adapter+"-"+locale+"-"+stage+".png",animations:"disabled"});
        await expect(mic).toBeEnabled();
        await activate(mic);
        await expect(composer.getByRole("alert")).toHaveText(localeCopy.alert);
        await expect(mic).toBeEnabled();
        await expect(composer.locator(".comms-recording-panel, audio")).toHaveCount(0);
        await expect(page).toHaveURL(url=>url.searchParams.get("thread")===thread);
        await capture("denied");

        const input=composer.locator("textarea");
        await input.fill("QA unsent text fallback");
        await expect(composer.getByRole("button",{name:localeCopy.send,exact:true})).toBeEnabled();
        await activate(composer.getByRole("button",{name:localeCopy.attachments,exact:true}));
        const sheet=composer.locator(".comms-attachment-sheet");
        await expect(sheet.getByRole("button",{name:localeCopy.photo,exact:true})).toBeVisible();
        await activate(sheet.getByRole("button",{name:localeCopy.close,exact:true}));
        await expect(sheet).toBeHidden();
        await expect(input).toHaveValue("QA unsent text fallback");
        await expect(composer.getByRole("button",{name:localeCopy.send,exact:true})).toBeEnabled();
        await capture("text-fallback");
        expect(writes).toBe(0);
        expect(await read()).toEqual(baseline);
        observations.push({locale,engine:browserName,denial,control:browserName==="chromium"?"context-origin-deny":"unmodified-headless-engine",
          heldRead:true,forwarded,heldCompanions,resumedCompanions,writes,nativeApi:true,trustedProbeTap:true,
          textAndPhotoFallback:true,physicalDevice:false});
      }finally{release();await ctx.close();}
    }
    await mkdir("qa-artifacts/ui-manifests",{recursive:true});
    await writeFile("qa-artifacts/ui-manifests/browser-mic-denied-"+adapter+".json",JSON.stringify({
      caseId:"UI-T11-09",profile:adapter,observations,
    }));
  }finally{await school.close();}
});

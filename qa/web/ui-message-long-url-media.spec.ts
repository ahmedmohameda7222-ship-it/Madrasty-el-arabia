import {randomUUID} from "node:crypto";
import {writeFile} from "node:fs/promises";
import {expect,test,type Locator} from "@playwright/test";
import {threadDetail} from "../../packages/contracts/src/comms/threads";
import {chatMessage} from "../../packages/contracts/src/comms/messages";
import {mediaUploadGrant,mediaUploadState} from "../../packages/contracts/src/comms/chatMedia";
import {setUpCalendar} from "../fixtures/calendar";
import {schoolFixtures} from "../fixtures/school";
import {fixtureApi} from "../support/api";
import {browserOptionsFor} from "../support/editor-platform";
import {localOrigin,performanceProduction} from "../support/target";

const adapter=process.env.QA_V3_MESSAGE_LONG_URL_MEDIA_ADAPTER??"android";
// A deliberately non-credential, non-resolving URL as plain message content.
// The separate real signed photo capability is never put into message text or browser state.
const literal="https://example.invalid/"+("qa9f".repeat(26))+"end";
const storage="https://127.0.0.1:55425";
const labels={
  de:{copy:"Text kopieren",copied:"Kopiert",gallery:"Geteilte Medien",photo:"Foto öffnen",viewer:"Foto",close:"Schließen"},
  ar:{copy:"نسخ النص",copied:"تم النسخ",gallery:"الصور والرسائل الصوتية",photo:"افتح الصورة",viewer:"صورة",close:"إغلاق"},
} as const;

test("UI-T12-11 signed chat preserves a long literal URL and private photo aspect across actual message and gallery owners",async({browser,browserName},info)=>{
  test.setTimeout(155_000);
  expect(browserName).toBe(adapter==="ios"?"webkit":"chromium");
  if(!process.env.NODE_EXTRA_CA_CERTS||process.env.NODE_TLS_REJECT_UNAUTHORIZED==="0")throw Error("Trusted isolated Web media runner required");
  const school=schoolFixtures();
  try{
    await school.seed();
    await setUpCalendar(school,await school.bearer("admin","admin"));
    const sender={token:await school.bearer("guardian-de","guardian"),persona:"guardian" as const};
    const directory=(await fixtureApi(school,"/directory",sender)).payload.data;
    const target=directory.find((entry:{displayName:string})=>entry.displayName==="يوسف عبد الرحمن محمود")?.target;
    expect(target).toBeTruthy();
    const write=async(path:string,body:unknown,status:number|number[]=201,key=randomUUID())=>
      (await fixtureApi(school,path,{...sender,method:"POST",key,body,status})).payload.data;
    const id=(await write("/threads",{target},[200,201])).threadId,thread="/threads/"+id;
    const jpeg=Buffer.from("/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAYEBAUEBAYFBQUGBgYHCQ4JCQgICRINDQoOFRIWFhUSFBQXGiEcFxgfGRQUHScdHyIjJSUlFhwpLCgkKyEkJST/2wBDAQYGBgkICREJCREkGBQYJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCT/wAARCAAMABADASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAb/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFQEBAQAAAAAAAAAAAAAAAAAABgf/xAAUEQEAAAAAAAAAAAAAAAAAAAAA/9oADAMBAAIRAxEAPwCWAP0/f//Z","base64"); // Same inert 16×12 synthetic JPEG used in private-media API acceptance.
    const grant=mediaUploadGrant.parse(await write(thread+"/uploads",{mediaKind:"photo",mime:"image/jpeg",bytes:jpeg.length}));
    const signed=new URL(grant.url);
    if(signed.origin!==storage||signed.username||signed.password||signed.hash||!signed.searchParams.get("token")||
      signed.pathname!=="/storage/v1/object/upload/sign/madrasty-chat-photo-staging/"+grant.uploadId+".jpeg"){
      throw Error("Real photo grant not confined to the synthetic private fixture bucket");
    }
    const uploaded=await fetch(signed,{method:"PUT",body:new Uint8Array(jpeg),headers:{"content-type":"image/jpeg"},
      redirect:"error",signal:AbortSignal.timeout(20_000)}).catch(()=>{throw Error("Synthetic private photo setup transfer failed");});
    expect(uploaded.ok).toBe(true);
    await uploaded.body?.cancel();
    expect(mediaUploadState.parse(await write(thread+"/uploads/"+grant.uploadId,{action:"finalize"},200,grant.uploadId)))
      .toEqual({state:"ready",mediaId:grant.uploadId});
    async function send(input:{body?:string;attachmentIds?:string[]}){
      const key=randomUUID();
      return chatMessage.parse(await write(thread+"/messages",{clientMessageId:key,...input},201,key));
    }
    const text=await send({body:literal});
    const photo=await send({attachmentIds:[grant.uploadId]});
    const ownThread=async()=>threadDetail.parse((await fixtureApi(school,thread,sender)).payload.data);
    const beforeThread=await ownThread();
    if(beforeThread.readThroughSeq!==beforeThread.lastSequence)await fixtureApi(school,thread+"/state",{
      ...sender,method:"PATCH",body:{readThroughSeq:beforeThread.lastSequence},
    });
    expect((await ownThread()).readThroughSeq).toBe(beforeThread.lastSequence);
    const read=async()=>chatMessage.array().parse((await fixtureApi(school,thread+"/messages?limit=30&timeline=true",sender)).payload.data);
    const baseline=await read();
    const storedText=baseline.find(message=>message.id===text.id);
    const storedPhoto=baseline.find(message=>message.id===photo.id);
    expect(storedText?.body===literal,"same authorized complete synthetic URL").toBe(true);
    expect(photo.attachments).toHaveLength(1);
    const attachment=photo.attachments[0]!;
    expect(attachment.id===grant.uploadId&&attachment.kind==="photo"&&attachment.contentType==="image/jpeg"&&attachment.bytes>0,
      "approved finalized attachment metadata").toBe(true);
    // Finalize deliberately re-encodes photo uploads; the upload size is not
    // the stored image size. Verify the same exact finalized metadata later read.
    expect(storedPhoto?.attachments).toEqual(photo.attachments);
    const observations=[];
    for(const locale of ["de","ar"] as const){
      const ui=labels[locale],ctx=await browser.newContext({...browserOptionsFor(adapter),baseURL:localOrigin,
        ignoreHTTPSErrors:performanceProduction,viewport:{width:320,height:844},serviceWorkers:"block"});
      let writes=0,unexpectedOrigin=0;
      try{
        await ctx.addCookies([{name:performanceProduction?"__Host-madrasty-session":"madrasty-session",value:sender.token,
          url:localOrigin,httpOnly:true,secure:performanceProduction,sameSite:"Lax"},{name:"madrasty-ui-locale",value:locale,url:localOrigin}]);
        await ctx.route(u=>u.origin!==localOrigin&&["https:","http:"].includes(u.protocol),async route=>{unexpectedOrigin++;await route.abort();});
        await ctx.route(u=>u.origin===localOrigin&&u.pathname.startsWith("/api/v1/"),async route=>{
          if(["GET","HEAD","OPTIONS"].includes(route.request().method()))return route.continue();
          writes++;await route.abort();
        });
        // Only the OS clipboard boundary is substituted. The real authorized
        // message, focus, menu and copy action execute; retain a boolean, never a URL.
        await ctx.addInitScript(expected=>{
          Object.defineProperty(navigator,"clipboard",{configurable:true,value:{writeText:async(value:string)=>{
            Reflect.set(window,"__qaFullMessageCopy",value===expected);
          }}});
        },literal);
        const page=await ctx.newPage(),path="/"+locale+"/school/messages?thread="+id;
        await page.goto(path,{waitUntil:"domcontentloaded"});
        await expect(page.locator("html")).toHaveAttribute("dir",locale==="ar"?"rtl":"ltr");
        await expect(page.locator(".school-shell")).toHaveAttribute("data-platform",adapter);
        await expect(page.locator(".school-shell")).toHaveAttribute("data-persona","guardian");
        const message=page.locator('[id="message-'+text.id+'"] .comms-gesture-message');
        const textBubble=page.locator('[id="message-'+text.id+'"]');
        const mediaBubble=page.locator('[id="message-'+photo.id+'"]');
        const image=mediaBubble.locator("img");
        const ready=async(img:Locator)=>{
          await img.scrollIntoViewIfNeeded();
          await expect.poll(()=>img.evaluate(node=>{const el=node as HTMLImageElement;return el.complete&&el.naturalWidth===16&&el.naturalHeight===12;})).toBe(true);
          const m=await img.evaluate(node=>{
            const b=node.getBoundingClientRect(),owner=node.closest(".comms-message,[role=dialog],dialog")!.getBoundingClientRect();
            const style=getComputedStyle(node),n=node as HTMLImageElement;
            return {aspect:Math.abs(b.width/b.height-n.naturalWidth/n.naturalHeight),fit:style.objectFit,
              contained:b.width>0&&b.height>0&&b.left>=owner.left-1&&b.right<=owner.right+1&&b.left>=-1&&b.right<=innerWidth+1,
              protectedSource:new URL(n.src).origin===location.origin&&!new URL(n.src).search};
          });
          expect(m.aspect).toBeLessThan(.02);expect(m.fit).toBe("contain");
          expect(m.contained&&m.protectedSource).toBe(true);
          return m;
        };
        await expect(message).toHaveText(literal);
        const widths=adapter==="web"?[320,1280]:[320];
        for(const width of widths)for(const scale of (width===320?[100,200]:[100])){
          await page.setViewportSize({width,height:844});
          await page.evaluate(value=>{document.documentElement.style.fontSize=value+"%";},scale);
          await message.scrollIntoViewIfNeeded();
          const rendered=await message.evaluate(node=>{
            const b=node.getBoundingClientRect(),bubble=node.closest(".comms-message")!.getBoundingClientRect(),
              timeline=node.closest(".comms-timeline")!.getBoundingClientRect(),r=document.createRange();
            r.selectNodeContents(node);const rects=Array.from(r.getClientRects()).filter(rect=>rect.width>0&&rect.height>0);
            const root=document.documentElement;
            const envelope={
              left:Math.min(...rects.map(rect=>rect.left)),right:Math.max(...rects.map(rect=>rect.right)),
              top:Math.min(...rects.map(rect=>rect.top)),bottom:Math.max(...rects.map(rect=>rect.bottom)),
            };
            const textBox={left:b.left,right:b.right,top:b.top,bottom:b.bottom};
            const scroller=node.closest(".comms-message-area")!;
            const style=getComputedStyle(node);
            return {lines:new Set(rects.map(rect=>Math.round(rect.top))).size,
              configured:getComputedStyle(node.closest(".comms-message")!).maxInlineSize,
              width:bubble.width,available:timeline.width,root:parseFloat(getComputedStyle(root).fontSize),
              visible:rects.length>1&&rects.every(rect=>rect.left>=Math.max(0,b.left)-1&&rect.right<=Math.min(innerWidth,b.right)+1&&rect.top>=b.top-1&&rect.bottom<=b.bottom+1),
              noOverflow:root.scrollWidth<=innerWidth+1,
              envelope,textBox,innerWidth,pageScroll:root.scrollWidth,
              timelineScroll:scroller.scrollWidth,timelineClient:scroller.clientWidth,
              direction:style.direction,align:style.textAlign,font:style.fontSize,lineHeight:style.lineHeight};
          });
          expect(rendered.root).toBe(scale===100?16:32);
          expect(rendered.lines).toBeGreaterThan(1);
          expect(rendered.width).toBeLessThanOrEqual(Math.min(.84*rendered.available,480)+1);
          expect(rendered.configured).toMatch(/84%.*480px|480px.*84%/);
          if(!rendered.visible||!rendered.noOverflow){
            await textBubble.screenshot({path:info.outputPath("message-long-url-diagnostic-"+adapter+"-"+locale+"-"+width+"-"+scale+".png"),animations:"disabled"});
          }
          if(locale==="ar")expect.soft(parseFloat(rendered.lineHeight)/parseFloat(rendered.font),
            locale+" "+width+"/"+scale+" Arabic-locale readable message line-height").toBeGreaterThanOrEqual(1.5);
          expect.soft(rendered.visible,locale+" "+width+"/"+scale+" actual URL text bounds "+JSON.stringify(rendered)).toBe(true);
          expect.soft(rendered.noOverflow,locale+" "+width+"/"+scale+" document overflow "+JSON.stringify(rendered)).toBe(true);
          expect(await message.locator("a").count()).toBe(0);
          const media=await ready(image);
          const photoWidth=await mediaBubble.evaluate(el=>({width:el.getBoundingClientRect().width,available:el.closest(".comms-timeline")!.getBoundingClientRect().width,
            configured:getComputedStyle(el).maxInlineSize}));
          expect(photoWidth.width).toBeLessThanOrEqual(Math.min(.84*photoWidth.available,360)+1);
          expect(photoWidth.configured).toMatch(/84%.*360px|360px.*84%/);
          if(width===320&&scale===200){
            await textBubble.screenshot({path:info.outputPath("message-long-url-"+adapter+"-"+locale+".png"),animations:"disabled"});
            await image.screenshot({path:info.outputPath("message-private-photo-"+adapter+"-"+locale+".png"),animations:"disabled"});
          }
          observations.push({locale,width,scale,rendered,media,photoWidth});
        }
        await page.setViewportSize({width:320,height:844});
        await page.evaluate(()=>{document.documentElement.style.fontSize="100%";});
        const action=textBubble.locator("summary.comms-message-menu-trigger");
        const activate=(l:Locator)=>adapter==="web"?l.click():l.tap();
        await activate(action);
        const copy=textBubble.getByRole("button",{name:ui.copy,exact:true});
        await expect(copy).toBeVisible();
        await activate(copy);
        expect(await page.evaluate(()=>Reflect.get(window,"__qaFullMessageCopy"))).toBe(true);
        await expect(textBubble.getByRole("status")).toHaveText(ui.copied);
        await page.keyboard.press("Escape");
        await expect(action).toHaveAttribute("aria-expanded","false");
        await expect(action).toBeFocused();
        await activate(page.locator(".comms-thread-options-trigger"));
        const galleryOpener=page.getByRole("button",{name:ui.gallery,exact:true});
        await activate(galleryOpener);
        const gallery=page.getByRole("dialog",{name:ui.gallery,exact:true});
        const tile=gallery.getByRole("button",{name:ui.photo,exact:true});
        await activate(tile);
        const viewer=page.getByRole("dialog",{name:ui.viewer,exact:true});
        await ready(viewer.locator("img"));
        await activate(viewer.getByRole("button",{name:ui.close,exact:true}));
        await expect(viewer).toBeHidden();
        await expect(tile).toBeFocused();
        await activate(gallery.getByRole("button",{name:ui.close,exact:true}));
        await expect(gallery).toBeHidden();
        await expect(galleryOpener).toBeFocused();
        expect(new URL(page.url()).searchParams.get("thread")).toBe(id);
        expect(writes).toBe(0);expect(unexpectedOrigin).toBe(0);
        expect(await read()).toEqual(baseline);
      }finally{await ctx.close();}
    }
    await writeFile(info.outputPath("message-long-url-media-"+adapter+".json"),JSON.stringify({
      caseId:"UI-T12-11",trace:"P1-37",owners:["WF-018","WF-024"],profile:adapter,observations,
    }));
  }finally{await school.close();}
});

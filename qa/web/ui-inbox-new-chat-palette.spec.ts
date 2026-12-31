import {mkdir} from "node:fs/promises";
import {expect,test,type Locator} from "@playwright/test";
import {schoolFixtures} from "../fixtures/school";
import {provisionPopulatedInboxEntry} from "../fixtures/populated-inbox-entry";
import {fixtureApi} from "../support/api";
import {browserOptionsFor} from "../support/editor-platform";
import {localOrigin,performanceProduction} from "../support/target";

const adapter=process.env.QA_V3_INBOX_PALETTE_ADAPTER??"android";
test.use({...browserOptionsFor(adapter),reducedMotion:"no-preference",isMobile:adapter==="android",serviceWorkers:"block"});

async function paint(action:Locator){
  return action.evaluate(el=>{
    type Rgba=[number,number,number,number];
    const rgba=(value:string):Rgba=>{
      const match=value.match(/^rgba?\(\s*([\d.]+)[, ]+([\d.]+)[, ]+([\d.]+)(?:[, /]+([\d.]+))?\s*\)$/);
      if(!match)throw Error("Unsupported rendered color: "+value);
      return [Number(match[1]),Number(match[2]),Number(match[3]),match[4]===undefined?1:Number(match[4])];
    };
    const over=([r,g,b,a]:Rgba,[x,y,z]:Rgba):Rgba=>[r*a+x*(1-a),g*a+y*(1-a),b*a+z*(1-a),1];
    const lum=(input:Rgba)=>input.slice(0,3).map(v=>v/255).map(v=>v<=0.04045?v/12.92:((v+0.055)/1.055)**2.4)
      .reduce((sum,v,i)=>sum+v*[.2126,.7152,.0722][i],0);
    const contrast=(a:Rgba,b:Rgba)=>(Math.max(lum(a),lum(b))+.05)/(Math.min(lum(a),lum(b))+.05);
    const layers:Rgba[]=[];
    for(let node=el.parentElement;node;node=node.parentElement){
      const style=getComputedStyle(node);
      if(style.opacity!=="1"||style.backgroundImage!=="none")throw Error("New Chat backdrop needs explicit raster sampling");
      const layer=rgba(style.backgroundColor);
      layers.unshift(layer);
      if(layer[3]===1)break;
    }
    const adjacent=layers.reduce<Rgba>((base,layer)=>over(layer,base),[255,255,255,1]);
    const style=getComputedStyle(el);
    if(style.opacity!=="1"||style.backgroundImage!=="none")throw Error("New Chat control needs explicit raster sampling");
    const control=over(rgba(style.backgroundColor),adjacent);
    const svg=el.querySelector("svg"),path=svg?.querySelector("path");
    if(!svg||!path)throw Error("New Chat must use its actual visible SVG path");
    const graphic=getComputedStyle(path),svgStyle=getComputedStyle(svg);
    const pigment=rgba(graphic.stroke);
    pigment[3]*=Number(graphic.strokeOpacity)*Number(graphic.opacity)*Number(svgStyle.opacity);
    if(pigment[3]===0||Number.parseFloat(graphic.strokeWidth)<=0)throw Error("No New Chat SVG stroke is visible");
    const glyph=over(pigment,control),focused=el.matches(":focus-visible");
    const focusPixel=focused?over(rgba(style.outlineColor),adjacent):null;
    return {glyph:glyph.slice(0,3),control:control.slice(0,3),adjacent:adjacent.slice(0,3),
      ratio:contrast(glyph,control),focusRatio:focusPixel?contrast(focusPixel,adjacent):null,
      focusWidth:focused?Number.parseFloat(style.outlineWidth):0,focusStyle:style.outlineStyle,
      focusOffset:focused?Number.parseFloat(style.outlineOffset):0,edge:style.boxShadow,active:el.matches(":active,[data-touch-pressed=true]")};
  });
}

test("UI-T01-01 signed Inbox retains scope through Appearance and paints New Chat with sufficient contrast",async({page,context,browserName})=>{
  test.setTimeout(110_000);
  expect(browserName).toBe("chromium");
  expect(["android","web"]).toContain(adapter);
  const school=schoolFixtures();
  try{
    await school.seed();
    const token=await provisionPopulatedInboxEntry(school),auth={token,persona:"guardian" as const};
    const prefix=performanceProduction?"__Host-":"";
    const cookie={url:localOrigin,secure:performanceProduction,sameSite:"Lax" as const};
    await context.addCookies([
      {...cookie,name:prefix+"madrasty-session",value:token,httpOnly:true},
      {...cookie,name:prefix+"madrasty-csrf",value:"a".repeat(64)},
    ]);
    const claims=async()=>(await fixtureApi(school,"/auth/session",{token})).payload.data;
    const preferences=async()=>(await fixtureApi(school,"/account/preferences?locale=de",auth)).payload.data;
    const original=await claims(),originalPrefs=await preferences();
    const inbox="/de/school/messages",shell=page.locator(".school-shell");
    await page.goto(inbox);
    const action=page.getByRole("link",{name:"Neue Nachricht",exact:true});
    const header=page.locator(".school-header");
    await mkdir("qa-artifacts/ui-after",{recursive:true});
    for(const theme of ["light","dark"] as const){
      await expect(action).toBeVisible();
      await header.getByRole("button",{name:"Profil",exact:true}).click();
      await header.getByRole("dialog",{name:"Profil",exact:true}).getByRole("link",{name:"App-Einstellungen",exact:true}).click();
      await expect(page).toHaveURL(/\/de\/account\/preferences\?returnTo=/);
      expect(new URL(page.url()).searchParams.get("returnTo")).toBe(inbox);
      const selector=page.getByRole("combobox",{name:"Darstellung",exact:true});
      await expect(selector).toBeEnabled();
      if(await selector.inputValue()!==theme){
        await selector.selectOption(theme);
        const [response]=await Promise.all([
          page.waitForResponse(r=>new URL(r.url()).pathname==="/api/v1/account/preferences"&&r.request().method()==="PATCH"),
          page.getByRole("button",{name:"Einstellungen speichern",exact:true}).click(),
        ]);
        expect(response.status()).toBe(200);
        await expect(page.getByRole("status").filter({hasText:"Gespeichert"})).toBeVisible();
        await expect(shell).toHaveAttribute("data-theme",theme);
      }
      expect(await preferences()).toMatchObject({theme,uiLocale:originalPrefs.uiLocale,correspondenceLocale:originalPrefs.correspondenceLocale});
      await page.locator(".school-header .more-back-link:visible, .school-content .more-back-link:visible").first().click();
      await expect(page).toHaveURL(new URL(inbox,localOrigin).href);
      await expect(shell).toHaveAttribute("data-platform",adapter);
      await expect(shell).toHaveAttribute("data-persona","guardian");
      await expect(shell).toHaveAttribute("data-theme",theme);
      await expect(page.locator("html")).toHaveAttribute("data-theme",theme);
      expect(await claims()).toMatchObject({accountId:original.accountId,sessionId:original.sessionId,activePersona:"guardian"});
      await expect(action).toHaveAttribute("href","/de/directory");
      await expect(action).toBeVisible();
      if(theme==="dark")await expect.poll(async()=>await paint(action)).toMatchObject({glyph:[7,56,46],control:[139,222,192]});
      const colors=await paint(action);
      if(theme==="dark")expect(colors).toMatchObject({glyph:[7,56,46],control:[139,222,192]});
      expect(colors.ratio,`${adapter} ${theme} New Chat SVG contrast: ${JSON.stringify(colors)}`).toBeGreaterThanOrEqual(3);
      await page.locator(".comms-hub-heading").screenshot({
        path:`qa-artifacts/ui-after/inbox-new-chat-${adapter}-${theme}-rest.png`,animations:"disabled",
      });

      for(let index=0;index<30&&!await action.evaluate(el=>el===document.activeElement&&el.matches(":focus-visible"));index++){
        await page.keyboard.press("Tab");
      }
      await expect(action).toBeFocused();
      const focus=await paint(action);
      expect(focus.ratio).toBeGreaterThanOrEqual(3);
      expect(focus.focusStyle).not.toBe("none");
      expect(focus.focusWidth).toBeGreaterThanOrEqual(2);
      expect(focus.focusOffset,"disjoint outline compared against its actual outer backdrop").toBeGreaterThan(0);
      expect(focus.focusRatio??0,`${adapter} ${theme} New Chat focus contrast: ${JSON.stringify(focus)}`).toBeGreaterThanOrEqual(3);
      await page.locator(".comms-hub-heading").screenshot({
        path:`qa-artifacts/ui-after/inbox-new-chat-${adapter}-${theme}-focus.png`,animations:"disabled",
      });

      // The link has no disabled state. Sample only its genuine :active state
      // (trusted touch for WA, actual mouse button for WD), and cancel before navigation.
      const box=await action.boundingBox();
      expect(box).toBeTruthy();
      const x=Math.floor(box!.x+box!.width/2),y=Math.floor(box!.y+box!.height/2);
      const cdp=adapter==="android"?await context.newCDPSession(page):null;
      await action.evaluate(target=>{
        target.removeAttribute("data-qa-trusted-press");
        target.addEventListener("pointerdown",event=>{
          const pointer=event as PointerEvent;
          if(pointer.isTrusted&&pointer.isPrimary)target.setAttribute("data-qa-trusted-press",pointer.pointerType);
        },{once:true});
      });
      try{
        if(cdp)await cdp.send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[{x,y,id:1}]});
        else{await page.mouse.move(x,y);await page.mouse.down();}
        await expect.poll(async()=> (await paint(action)).active).toBe(true);
        await expect(action).toHaveAttribute("data-qa-trusted-press",cdp?"touch":"mouse");
        const pressed=await paint(action);
        expect(pressed.edge,"Visible press feedback, independent of focus").toContain("inset");
        await page.locator(".comms-hub-heading").screenshot({
          path:`qa-artifacts/ui-after/inbox-new-chat-${adapter}-${theme}-pressed.png`,animations:"disabled",
        });
        expect.soft(pressed.ratio,`${adapter} ${theme} pressed New Chat SVG contrast: ${JSON.stringify(pressed)}`).toBeGreaterThanOrEqual(3);
      }finally{
        if(cdp){await cdp.send("Input.dispatchTouchEvent",{type:"touchCancel",touchPoints:[]});await cdp.detach();}
        else{await page.mouse.move(1,1);await page.mouse.up();}
      }
      await expect.poll(async()=> (await paint(action)).active).toBe(false);
      await expect(page).toHaveURL(new URL(inbox,localOrigin).href);
    }
  }finally{await school.close();}
});

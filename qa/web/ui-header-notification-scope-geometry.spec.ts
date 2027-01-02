import {mkdir,writeFile} from "node:fs/promises";
import {expect,test} from "@playwright/test";
import {noticeCount} from "../../packages/contracts/src/comms/notifications";
import {headerNoticeCountFixture} from "../fixtures/header-notice-count";
import {schoolFixtures} from "../fixtures/school";
import {fixtureApi} from "../support/api";
import {browserOptionsFor} from "../support/editor-platform";
import {localOrigin,performanceProduction} from "../support/target";

const adapter=process.env.QA_V3_HEADER_NOTICE_SCOPE_ADAPTER??"android";
const text={
  de:{title:"Benachrichtigungen",unread:"Ungelesen",profile:"Profil",scope:"Kind auswählen"},
  ar:{title:"الإشعارات",unread:"غير المقروءة",profile:"الملف الشخصي",scope:"اختر الطفل"},
} as const;

test("UI-T01-08 actual Guardian long scope and one exact header notification share compact Home without overlap",async({browser,browserName})=>{
  test.setTimeout(120_000);
  expect(browserName).toBe(adapter==="ios"?"webkit":"chromium");
  const school=schoolFixtures();
  try{
    const fixture=await headerNoticeCountFixture(school,"guardian-ar");
    await fixture.advance(1);
    const ids=await school.references();
    const read=async()=> (await fixtureApi(school,"/me/children?limit=100",fixture.viewer)).payload.data as
      {id:string;displayName:string}[];
    const children=await read();
    const mainChild=children.find(item=>item.id===ids.ahmed),other=children.find(item=>item.id===ids.omar);
    expect(children).toHaveLength(2);
    expect(mainChild).toBeTruthy();expect(other).toBeTruthy();
    expect([...mainChild!.displayName].length).toBeGreaterThanOrEqual(90);
    const observations=[];
    await mkdir("qa-artifacts/ui-after",{recursive:true});
    for(const locale of ["de","ar"] as const){
      const ctx=await browser.newContext({...browserOptionsFor(adapter),baseURL:localOrigin,viewport:{width:320,height:844},serviceWorkers:"block"});
      let writes=0;
      try{
        await ctx.addCookies([{name:performanceProduction?"__Host-madrasty-session":"madrasty-session",value:fixture.viewer.token,
          url:localOrigin,httpOnly:true,secure:performanceProduction,sameSite:"Lax"},{name:"madrasty-ui-locale",value:locale,url:localOrigin}]);
        await ctx.route(u=>u.origin===localOrigin&&u.pathname.startsWith("/api/v1/"),async route=>{
          if(["GET","HEAD","OPTIONS"].includes(route.request().method()))return route.continue();
          writes++; await route.abort();
        });
        const page=await ctx.newPage(),t=text[locale];
        const authRead=page.waitForResponse(r=>new URL(r.url()).pathname==="/api/v1/notifications/count"&&r.request().method()==="GET");
        await page.goto("/"+locale+"/school/home",{waitUntil:"domcontentloaded"});
        const response=await authRead;
        expect(response.status()).toBe(200);
        expect(response.request().headers()["x-school-persona"]).toBe("guardian");
        expect(noticeCount.parse((await response.json()).data).unread).toBe(1);
        const shell=page.locator(".school-shell"),hero=page.locator(".role-hero[data-persona=guardian]"),header=shell.locator(":scope > .school-header");
        await expect(shell).toHaveAttribute("data-platform",adapter);
        await expect(shell).toHaveAttribute("data-persona","guardian");
        await expect(page.locator("html")).toHaveAttribute("dir",locale==="ar"?"rtl":"ltr");
        const one=await page.evaluate(l=>new Intl.NumberFormat(l).format(1),locale);
        const bellName=t.title+" · "+t.unread+" "+one;
        const bell=header.getByRole("link",{name:bellName,exact:true});
        await expect(bell.locator(".notice-count")).toHaveText(one);
        await expect(header.getByRole("button",{name:t.profile,exact:true})).toBeVisible();
        const trigger=hero.locator(".guardian-child-trigger");
        const activate=(locator:typeof trigger)=>adapter==="web"?locator.click():locator.tap();
        const select=async(name:string)=>{
          await activate(trigger);
          const choice=hero.getByRole("group",{name:t.scope,exact:true}).getByRole("button",{name,exact:true});
          await expect(choice).toBeVisible();
          await activate(choice);
          await expect(trigger).toHaveAccessibleName(t.scope+": "+name);
          await expect(trigger).toHaveAttribute("aria-expanded","false");
        };
        // Go through the real alternate authorized option before selecting
        // the long name. No root recreation, arbitrary scope ID or mock.
        await select(other!.displayName);
        await expect(bell).toBeVisible();
        await select(mainChild!.displayName);
        await expect(trigger.locator("bdi")).toHaveText(mainChild!.displayName);
        await expect(hero.locator(":scope > div > h2")).toContainText(mainChild!.displayName);
        await expect(bell).toBeVisible();
        // Wait for the real selected font so fallback transient geometry does
        // not masquerade as committed clipping.
        await page.evaluate(()=>document.fonts.ready.then(()=>undefined));
        const geometry=await trigger.evaluate((el)=>{
          const shell=el.closest(".school-shell"),header=shell?.querySelector(":scope > .school-header"),hero=el.closest(".role-hero");
          const actions=header?.querySelector(".header-actions");
          const bell=actions?.querySelector(".notice-link"),badge=bell?.querySelector(".notice-count"),account=actions?.querySelector(".account-profile-action");
          const bodyName=el.querySelector("bdi"),kinder=shell?.querySelector('.school-nav a[href*="/school/children"]'),headline=el.closest("h2");
          if(!header||!hero||!actions||!bell||!badge||!account||!bodyName||!kinder||!headline)throw Error("actual Home scope/header neighbors not mounted");
          const visible=(item:Element)=>item.getBoundingClientRect().width>0;
          const all=Array.from(actions.querySelectorAll(":scope > :is(a,button)")).filter(visible);
          const box=(item:Element)=>item.getBoundingClientRect();
          const within=(a:DOMRect,b:DOMRect)=>a.left>=b.left-1&&a.right<=b.right+1&&a.top>=b.top-1&&a.bottom<=b.bottom+1;
          const separate=(a:DOMRect,b:DOMRect)=>Math.min(a.right,b.right)-Math.max(a.left,b.left)<=1||Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top)<=1;
          const title=box(el),headerBox=box(header),bellBox=box(bell),badgeBox=box(badge),accountBox=box(account),kinderBox=box(kinder);
          const range=document.createRange();range.selectNodeContents(bodyName);
          const ink=Array.from(range.getClientRects()).filter(rect=>rect.width>0&&rect.height>0);
          const color=(node:Element,key:"color"|"backgroundColor")=>{
            const value=getComputedStyle(node)[key];
            const parts=value.match(/\d+(?:\.\d+)?/g)?.map(Number);
            return parts?.length===3?[...parts,1]:parts??[];
          };
          const text=color(bodyName,"color");
          let background:number[]=[];
          for(let node:Element|null=bodyName;node;node=node.parentElement){
            const candidate=color(node,"backgroundColor");
            if(candidate[3]===1){background=candidate;break;}
          }
          function light(channels:number[]){
            return channels.slice(0,3).map(n=>n/255).map(n=>n<=.04045?n/12.92:((n+.055)/1.055)**2.4)
              .reduce((sum,n,i)=>sum+n*[.2126,.7152,.0722][i]!,0);
          }
          const levels=[light(text),light(background)].sort((a,b)=>a-b);
          const heroBox=box(hero),textBox=box(bodyName),glyph=getComputedStyle(bodyName);
          const bounds=(r:DOMRect)=>[r.left,r.top,r.right,r.bottom].map(n=>Number(n.toFixed(3)));
          const protrusion=(r:DOMRect,outer:DOMRect)=>[
            outer.left-r.left,r.right-outer.right,outer.top-r.top,r.bottom-outer.bottom,
          ].map(n=>Number(Math.max(0,n).toFixed(3)));
          // Range rectangles are font line boxes, not directly ink bounds. Keep
          // the existing strict assertion so this run determines which exact
          // axis or scroll metric failed before changing any product behavior.
          const outOfTrigger=ink.map(r=>protrusion(r,title));
          const outOfHero=ink.map(r=>protrusion(r,heroBox));
          const clipOwners=[];
          for(let node:Element|null=bodyName;node&&clipOwners.length<6;node=node.parentElement){
            const style=getComputedStyle(node);
            if(style.overflowX!=="visible"||style.overflowY!=="visible"||style.clipPath!=="none")
              clipOwners.push({kind:node.tagName,overflow:[style.overflowX,style.overflowY],clipPath:style.clipPath!=="none",bounds:bounds(box(node))});
            if(node===shell)break;
          }
          return {
            actions:all.length,bellFirst:all[0]===bell&&all[1]===account,scopeBelowHeader:title.top>=headerBox.bottom-1,
            scopeInHeading:within(title,box(headline)),
            fullNameFits:ink.length>=2&&ink.every(k=>within(k,title)&&within(k,heroBox))&&bodyName.scrollWidth<=bodyName.clientWidth+1,
            nameFitDiagnostic:{
              trigger:bounds(title),caption:bounds(textBox),hero:bounds(heroBox),outOfTrigger,outOfHero,clipOwners,
              scrollWidth:bodyName.scrollWidth,clientWidth:bodyName.clientWidth,
              scrollHeight:bodyName.scrollHeight,clientHeight:bodyName.clientHeight,
              fontSize:glyph.fontSize,lineHeight:glyph.lineHeight,loaded:document.fonts.status,
            },
            noOverlap:[bellBox,badgeBox,accountBox,kinderBox].every(k=>separate(title,k)),
            noDuplicateCta:!hero.querySelector(".hero-action"),
            bellInside:within(badgeBox,bellBox)&&separate(badgeBox,accountBox),
            contrast:(text[3]===1&&background[3]===1)?(levels[1]!+.05)/(levels[0]!+.05):null,
            rootOverflow:document.documentElement.scrollWidth-window.innerWidth,
            lines:new Set(ink.map(k=>Math.round(k.top))).size,
          };
        });
        const detail=locale+" "+JSON.stringify(geometry);
        expect.soft(geometry.actions,detail).toBe(2);
        expect.soft(geometry.bellFirst,detail).toBe(true);
        expect.soft(geometry.scopeBelowHeader,detail).toBe(true);
        expect.soft(geometry.scopeInHeading,detail).toBe(true);
        expect.soft(geometry.fullNameFits,detail).toBe(true);
        expect.soft(geometry.noOverlap,detail).toBe(true);
        expect.soft(geometry.noDuplicateCta,detail).toBe(true);
        expect.soft(geometry.bellInside,detail).toBe(true);
        expect.soft(geometry.contrast??0,detail).toBeGreaterThanOrEqual(4.5);
        expect.soft(geometry.rootOverflow,detail).toBeLessThanOrEqual(1);
        const h=await header.boundingBox(),s=await hero.boundingBox();
        expect(h&&s).toBeTruthy();
        expect(Math.max(h!.y+h!.height,s!.y+s!.height)).toBeLessThanOrEqual(844);
        await page.screenshot({path:"qa-artifacts/ui-after/header-notice-scope-"+adapter+"-"+locale+".png",
          clip:{x:0,y:0,width:320,height:Math.ceil(Math.max(h!.y+h!.height,s!.y+s!.height))},animations:"disabled"});
        expect(writes).toBe(0);
        expect(await fixture.unread()).toBe(1);
        expect(await read()).toEqual(children);
        observations.push({locale,geometry,writes,bellUnread:1,scopeCount:2});
      }finally{await ctx.close();}
    }
    await mkdir("qa-artifacts/ui-manifests",{recursive:true});
    await writeFile("qa-artifacts/ui-manifests/header-notice-scope-"+adapter+".json",JSON.stringify({
      caseId:"UI-T01-08",trace:"R14",owner:"WU-013-current-guardian-home-scope",profile:adapter,width:320,observations,
    }));
  }finally{await school.close();}
});

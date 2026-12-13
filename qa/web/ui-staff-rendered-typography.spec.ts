import {randomUUID} from "node:crypto";
import {mkdir,writeFile} from "node:fs/promises";
import {expect,test,type Locator} from "@playwright/test";
import {staffSchema} from "../../packages/contracts/src/school/assignments";
import {schoolFixtures} from "../fixtures/school";
import {fixtureApi} from "../support/api";
import {browserOptionsFor} from "../support/editor-platform";
import {localOrigin,performanceProduction} from "../support/target";

const adapter=process.env.QA_V3_STAFF_TYPOGRAPHY_ADAPTER??"android";
const fixtures={
  de:{principal:"teacher",displayName:"Mitarbeiter Schulplan Familienrat Team",compound:"Schulplan",
    edit:"Angaben bearbeiten",cancel:"Abbrechen",save:"Änderungen speichern",name:"Name",mail:"E-Mail-Adresse"},
  ar:{principal:"teacher-other",displayName:"مُعَلِّمُ اللُّغَةِ العَرَبِيَّةِ وَالتَّخْطِيطِ المَدْرَسِيِّ",compound:"",
    edit:"تعديل البيانات",cancel:"إلغاء",save:"حفظ التعديلات",name:"الاسم",mail:"البريد الإلكتروني"},
} as const;

async function rendered(locator:Locator,token:string,clipSelector:string){
  return locator.evaluate((el,{token,clipSelector})=>{
    const clip=el.closest(clipSelector);
    if(!clip||!el.firstChild||el.firstChild.nodeType!==Node.TEXT_NODE)throw Error("actual mounted text leaf and box required");
    const content=el.firstChild.textContent??"", css=getComputedStyle(el),b=clip.getBoundingClientRect();
    const min=(x:number,y:number)=>Math.min(x,y), max=(x:number,y:number)=>Math.max(x,y);
    const from=token?content.indexOf(token):0, to=from+(token||content).length;
    if(from<0||!content.trim())throw Error("expected literal text leaf for range measurement");
    const lineKeys=(rects:DOMRect[])=>Array.from(new Set(rects.map(r=>Math.round(r.top))));
    const range=document.createRange(),cells:DOMRect[]=[],tokenCells:DOMRect[]=[];
    const measure=(start:number,end:number)=>{
      range.setStart(el.firstChild!,start);range.setEnd(el.firstChild!,end);
      return Array.from(range.getClientRects()).filter(rect=>rect.width>0&&rect.height>0);
    };
    const arabicName=clipSelector==="strong" && el.closest("[lang]")?.getAttribute("lang")==="ar" && /[\p{Script=Arabic}]/u.test(content);
    const words=arabicName?Array.from(content.matchAll(/\S+/gu)):[];
    const shapedWords=new Set<number>();
    for (const {segment,index} of new Intl.Segmenter(undefined,{granularity:"grapheme"}).segment(content)){
      if(!segment.trim())continue;
      let pieces=measure(index,index+segment.length);
      if(!pieces.length&&arabicName){
        // WPE can give zero standalone advance to a codepoint in a joined Run.
        // Require the containing actual Arabic word to paint within bounds.
        const word=words.find(entry=>index>=entry.index!&&index<entry.index!+entry[0].length);
        if(word){pieces=measure(word.index!,word.index!+word[0].length);shapedWords.add(word.index!);}
      }
      if(!pieces.length)throw Error("A real text segment or its Arabic shaping run was not rendered");
      cells.push(...pieces);
      if(index>=from&&index<to)tokenCells.push(...pieces);
    }
    const wordPieces=words.flatMap(word=>{
      const pieces=measure(word.index!,word.index!+word[0].length);
      if(!pieces.length)throw Error("An actual Arabic word was not rendered");
      return pieces;
    });
    const canvas=document.createElement("canvas").getContext("2d");
    if(!canvas)throw Error("No sRGB width measurement");
    canvas.font=css.fontWeight+" "+css.fontSize+" "+css.fontFamily;
    canvas.direction=css.direction==="rtl"?"rtl":"ltr";
    const measured=canvas.measureText(token||content),clipCss=getComputedStyle(clip);
    const horizontalInset=["paddingLeft","paddingRight","borderLeftWidth","borderRightWidth"]
      .reduce((sum,key)=>sum+(parseFloat(clipCss[key as keyof CSSStyleDeclaration] as string)||0),0);
    return {
      font:parseFloat(css.fontSize),line:parseFloat(css.lineHeight),fontFamily:css.fontFamily,
      arabicFontLoaded:Array.from(document.fonts).some(face=>face.family.includes("IBM Plex Sans Arabic")&&face.status==="loaded"),
      rootFont:parseFloat(getComputedStyle(document.documentElement).fontSize),
      lines:lineKeys(cells).length,tokenLines:lineKeys(tokenCells).length,cells:cells.length,shapedWords:shapedWords.size,
      unbrokenWidth:measured.width,available:b.width-horizontalInset,
      explicitMarks:(content.match(/\p{M}/gu)??[]).length,inkAscent:measured.actualBoundingBoxAscent,inkDescent:measured.actualBoundingBoxDescent,
      fits:cells.length>0&&[...cells,...wordPieces].every(r=>r.left>=max(0,b.left)-1&&r.right<=min(innerWidth,b.right)+1&&r.top>=b.top-1&&r.bottom<=b.bottom+1),
      noGlobalOverflow:document.documentElement.scrollWidth<=innerWidth+1,
    };
  },{token,clipSelector});
}

test("UI-T12-11 signed Staff form keeps natural compound and Arabic marks while a real unbroken identifier reflows",async({browser,browserName})=>{
  test.setTimeout(135_000);
  expect(browserName).toBe(adapter==="ios"?"webkit":"chromium");
  const school=schoolFixtures();
  try{
    await school.seed();
    const admin={token:await school.bearer("admin","admin"),persona:"admin" as const};
    const ids=await school.references();
    const roster=staffSchema.array().parse((await fixtureApi(school,"/school/staff?limit=50",admin)).payload.data);
    const observations=[];
    await mkdir("qa-artifacts/ui-after",{recursive:true});
    for(const locale of ["de","ar"] as const){
      const f=fixtures[locale],existing=roster.find(person=>person.accountId===ids[f.principal]);
      expect(existing).toBeTruthy();
      const email="staff"+locale+"qa".repeat(26)+"@madrasty.invalid";
      const path="/school/staff/"+existing!.id;
      const read=async()=>staffSchema.parse((await fixtureApi(school,path,admin)).payload.data);
      const seed=await read();
      const baseline=staffSchema.parse((await fixtureApi(school,path,{...admin,method:"PATCH",key:randomUUID(),body:{
        revision:seed.revision,displayName:f.displayName,role:seed.role,titleAr:seed.titleAr,titleDe:seed.titleDe,activeFrom:seed.activeFrom,
        activeUntil:seed.activeUntil,workEmail:email,workPhone:seed.workPhone,accountId:seed.accountId,
      }})).payload.data);
      expect(baseline.displayName).toBe(f.displayName);
      expect(baseline.workEmail).toBe(email);
      const ctx=await browser.newContext({...browserOptionsFor(adapter),baseURL:localOrigin,serviceWorkers:"block",viewport:{width:320,height:844}});
      let writes=0;
      try{
        await ctx.addCookies([{name:performanceProduction?"__Host-madrasty-session":"madrasty-session",value:admin.token,
          url:localOrigin,httpOnly:true,secure:performanceProduction,sameSite:"Lax"},{name:"madrasty-ui-locale",value:locale,url:localOrigin}]);
        await ctx.route(u=>u.origin===localOrigin&&u.pathname.startsWith("/api/v1/"),async route=>{
          if(["GET","HEAD","OPTIONS"].includes(route.request().method()))return route.continue();
          writes++;await route.abort();
        });
        const page=await ctx.newPage();
        await page.goto("/"+locale+"/school/more/assignments",{waitUntil:"domcontentloaded"});
        await expect(page.locator("html")).toHaveAttribute("dir",locale==="ar"?"rtl":"ltr");
        await expect(page.locator(".school-shell")).toHaveAttribute("data-platform",adapter);
        await expect(page.locator(".school-shell")).toHaveAttribute("data-persona","admin");
        const listName=page.locator("bdi").filter({hasText:new RegExp("^"+f.displayName+"$")});
        const entry=page.locator("li button").filter({has:listName});
        await expect(entry).toHaveCount(1);
        const activate=(l:Locator)=>adapter==="web"?l.click():l.tap();
        await activate(entry);
        await expect(entry).toHaveAttribute("aria-pressed","true");
        const aside=page.locator("#school-content aside").filter({has:page.getByRole("button",{name:f.edit,exact:true})});
        const name=aside.locator("strong bdi").filter({hasText:f.displayName});
        const field=aside.locator("p bdi").filter({hasText:email});
        await expect(name).toHaveText(f.displayName);
        await expect(field).toHaveText(email);
        for(const scale of [100,200] as const){
          await page.evaluate(value=>{document.documentElement.style.fontSize=value+"%";},scale);
          await page.evaluate(()=>document.fonts.ready.then(()=>undefined));
          await aside.screenshot({path:"qa-artifacts/ui-after/staff-rendered-type-"+adapter+"-"+locale+"-"+scale+".png",animations:"disabled"});
          const title=await rendered(name,f.compound,"strong");
          const identifier=await rendered(field,"","p");
          const detail=locale+" "+scale+"% "+JSON.stringify({title,identifier});
          expect.soft(title.rootFont,detail).toBe(scale===100?16:32);
          expect.soft(title.fits&&title.noGlobalOverflow,detail).toBe(true);
          expect.soft(identifier.fits&&identifier.noGlobalOverflow,detail).toBe(true);
          expect.soft(identifier.unbrokenWidth,detail).toBeGreaterThan(identifier.available);
          expect.soft(identifier.tokenLines,detail).toBeGreaterThan(1);
          const multiplier=scale/100;
          expect.soft(identifier.font,detail).toBeGreaterThanOrEqual(12*multiplier);
          expect.soft(identifier.line,detail).toBeGreaterThanOrEqual(16*multiplier);
          if(locale==="de"){
            // This authored ordinary compound fits by itself at this scale;
            // it must wrap with its word, not split at arbitrary letters.
            expect.soft(title.unbrokenWidth,detail).toBeLessThan(title.available);
            expect.soft(title.tokenLines,detail).toBe(1);
          }else{
            expect.soft(title.explicitMarks,detail).toBeGreaterThan(12);
            expect.soft(title.line/title.font,detail).toBeGreaterThanOrEqual(1.5);
            expect.soft(identifier.line/identifier.font,detail).toBeGreaterThanOrEqual(1.5);
            expect.soft(title.fontFamily,detail).toContain("IBM Plex Sans Arabic");
            expect.soft(title.arabicFontLoaded,detail).toBe(true);
            expect.soft(title.inkAscent+title.inkDescent,detail).toBeGreaterThan(0);
          }
          observations.push({locale,scale,title,identifier});
        }
        // Real editor is reached, but never save either work account detail.
        await activate(aside.getByRole("button",{name:f.edit,exact:true}));
        const form=page.locator("#school-content form").filter({has:page.getByRole("textbox",{name:f.mail,exact:true})});
        await expect(form.locator("input[name=name]")).toHaveValue(f.displayName);
        await expect(form.locator("input[name=email]")).toHaveValue(email);
        await expect(form.getByRole("button",{name:f.save,exact:true})).toBeVisible();
        const layout=await form.evaluate(el=>{
          const rect=el.getBoundingClientRect();
          return Array.from(el.querySelectorAll("label,input,button")).map(node=>{
            const b=node.getBoundingClientRect(),css=getComputedStyle(node);
            return {kind:node.tagName,field:node.getAttribute("name")??node.getAttribute("type")??"",
              left:b.left,right:b.right,width:b.width,elementScrollWidth:node.scrollWidth,formLeft:rect.left,formRight:rect.right,
              viewport:innerWidth,minInlineSize:css.minInlineSize,boxSizing:css.boxSizing,whiteSpace:css.whiteSpace,
              fits:b.width>0&&b.left>=rect.left-1&&b.right<=rect.right+1&&b.left>=-1&&b.right<=innerWidth+1};
          }).filter(control=>!control.fits);
        });
        expect.soft(layout,locale+" 200% staff form controls are contained "+JSON.stringify(layout)).toEqual([]);
        await activate(form.getByRole("button",{name:f.cancel,exact:true}));
        await expect(form).toHaveCount(0);
        expect(writes).toBe(0);
        expect(await read()).toEqual(baseline);
      }finally{await ctx.close();}
    }
    await mkdir("qa-artifacts/ui-manifests",{recursive:true});
    await writeFile("qa-artifacts/ui-manifests/staff-rendered-type-"+adapter+".json",JSON.stringify({
      caseId:"UI-T12-11",owner:"WF-076",profile:adapter,width:320,fixture:"signed-synthetic-staff-display-and-work-reference",observations,
    }));
  }finally{await school.close();}
});

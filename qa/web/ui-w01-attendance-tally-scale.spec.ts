import {randomUUID} from "node:crypto";
import {mkdirSync,writeFileSync} from "node:fs";
import {expect,test} from "@playwright/test";
import {attendanceSheetSchema} from "../../packages/contracts/src/attendance/sheets";
import {createW01AttendanceRoster} from "../fixtures/w01-attendance-roster";
import {schoolFixtures} from "../fixtures/school";
import {fixtureApi} from "../support/api";
import {localOrigin,performanceProduction} from "../support/target";
import {browserOptionsFor,editorPlatform} from "../support/editor-platform";

test.use({...browserOptionsFor(editorPlatform),serviceWorkers:"block"});

test("U13: signed approved attendance tally keeps whole words at standard text size and wraps safely at 200 percent",async({page,context,browserName})=>{
 test.setTimeout(180_000);
 const school=schoolFixtures();
 try{
  await school.seed();
  const {actor,classroom,day,path,sheet,late,absent}=await createW01AttendanceRoster(school);
  await fixtureApi(school,`/attendance/sheets/${sheet.id}/rows`,{...actor,method:"PATCH",key:randomUUID(),body:{edits:[{rowId:late.id,revision:late.revision,status:"late"},{rowId:absent.id,revision:absent.revision,status:"absent_unexcused"}]}});
  const read=async()=>attendanceSheetSchema.parse((await fixtureApi(school,path,actor)).payload.data);
  const chosen=await read();
  await fixtureApi(school,`/attendance/sheets/${sheet.id}/mark-present`,{...actor,method:"POST",key:randomUUID(),body:{rows:chosen.rows.filter(row=>row.status===null).map(row=>({rowId:row.id,revision:row.revision}))}});
  const ready=await read();
  await fixtureApi(school,`/attendance/sheets/${sheet.id}/approve`,{...actor,method:"POST",key:randomUUID(),body:{approvalRevision:ready.approvalRevision,expectedRows:ready.rows.map(row=>({rowId:row.id,revision:row.revision}))}});
  const final=await read();expect(final.state).toBe("approved");expect(final.counts).toEqual({unmarked:0,present:28,late:1,absent_unexcused:1,absent_excused:0});
  await context.addCookies([{name:performanceProduction?"__Host-madrasty-session":"madrasty-session",value:actor.token,url:localOrigin,httpOnly:true,secure:performanceProduction,sameSite:"Lax"}]);
  mkdirSync("qa-artifacts/w01-tally-scale",{recursive:true});
  const observations=[];
  for(const locale of ["de","ar"] as const){
   await context.addCookies([{name:"madrasty-ui-locale",value:locale,url:localOrigin}]);
   await page.goto(`/${locale}/school/attendance?date=${day}&class=${classroom.id}`);
   const tally=page.getByRole("list",{name:locale==="de"?"Anwesenheitsliste":"كشف الحضور",exact:true});
   await expect(tally.locator("li")).toHaveCount(5,{timeout:30_000});
   await expect(page.getByRole("heading",{name:locale==="de"?"Liste bestätigt":"تم اعتماد الكشف",exact:true})).toBeVisible({timeout:25_000});
   for(const width of [320,390])for(const scale of [100,200]){
    await page.setViewportSize({width,height:844});
    await page.evaluate(scale=>{document.documentElement.style.fontSize=scale+"%";},scale);
    await page.evaluate(async()=>{await document.fonts.ready;await new Promise<void>(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve())));});
    const measurement=await tally.evaluate(el=>{
     const rows=Array.from(el.querySelectorAll<HTMLLIElement>(":scope > li"));
     const out=rows.map(li=>{
      const label=li.querySelector("span")!,number=li.querySelector("bdi")!,node=label.firstChild!;
      const l=label.getBoundingClientRect(),n=number.getBoundingClientRect(),outer=li.getBoundingClientRect();
      const range=document.createRange();const words=[];
      const content=node.textContent??"";
      for(const match of content.matchAll(/\S+/gu)){
       range.setStart(node,match.index!);range.setEnd(node,match.index!+match[0].length);
       const rects=Array.from(range.getClientRects()).filter(rect=>rect.width>0&&rect.height>0);
       const lines=new Set(rects.map(rect=>Math.round(rect.top)));
       const inside=rects.every(rect=>rect.left>=outer.left-1&&rect.right<=outer.right+1&&rect.top>=outer.top-1&&rect.bottom<=outer.bottom+1);
       words.push({word:match[0],lines:lines.size,inside});
      }
      const overlap=l.left<n.right-1&&l.right>n.left+1&&l.top<n.bottom-1&&l.bottom>n.top+1;
      return {text:content,count:number.textContent,labelWidth:l.width,words,overlap,rowOverflow:li.scrollWidth-li.clientWidth,
       numberInside:n.left>=outer.left-1&&n.right<=outer.right+1&&n.top>=outer.top-1&&n.bottom<=outer.bottom+1};
     });
     const main=el.closest("main")!;
     const mainBounds=main.getBoundingClientRect();
     const overflowNodes=Array.from(main.querySelectorAll<HTMLElement>("*")).flatMap(node=>{
      const bounds=node.getBoundingClientRect(),style=getComputedStyle(node);
      if(!bounds.width||!bounds.height||style.position==="absolute"||style.position==="fixed")return [];
      const excess=Math.max(mainBounds.left-bounds.left,bounds.right-mainBounds.right,node.scrollWidth-node.clientWidth);
      return excess>1?[{name:node.tagName+"."+String(node.className),text:node.childElementCount===0?node.textContent?.slice(0,60):undefined,excess,width:bounds.width,scrollWidth:node.scrollWidth,clientWidth:node.clientWidth,minInlineSize:style.minInlineSize,overflowWrap:style.overflowWrap}]:[];
     }).sort((a,b)=>b.excess-a.excess).slice(0,10);
     return {rows:out,tallyOverflow:el.scrollWidth-el.clientWidth,pageOverflow:main.scrollWidth-main.clientWidth,rootFont:getComputedStyle(document.documentElement).fontSize,overflowNodes};
    });
    const observation={locale,width,scale,...measurement};observations.push(observation);
    const picture=`qa-artifacts/w01-tally-scale/${browserName}-${locale}-${width}-${scale}.png`;
    await tally.screenshot({path:picture,animations:"disabled"});
    if(measurement.pageOverflow>1)await page.screenshot({path:picture.replace(".png","-page-overflow.png"),animations:"disabled"});
    expect.soft(measurement.tallyOverflow,JSON.stringify(observation)).toBeLessThanOrEqual(1);
    expect.soft(measurement.pageOverflow,JSON.stringify(observation)).toBeLessThanOrEqual(1);
    for(const row of measurement.rows){
     expect.soft(row.overlap,JSON.stringify({locale,width,scale,row})).toBe(false);
     expect.soft(row.numberInside).toBe(true);expect.soft(row.rowOverflow).toBeLessThanOrEqual(1);
     for(const word of row.words){expect.soft(word.inside).toBe(true);if(scale===100)expect.soft(word.lines,JSON.stringify({locale,width,word})).toBe(1);}
    }
    expect(measurement.rows.map(row=>row.count)).toEqual(await page.evaluate(locale=>[0,28,1,1,0].map(n=>new Intl.NumberFormat(locale).format(n)),locale));
   }
  }
  writeFileSync(`qa-artifacts/w01-tally-scale/${browserName}-geometry.json`,JSON.stringify(observations,null,2));
 }finally{await school.close();}
});

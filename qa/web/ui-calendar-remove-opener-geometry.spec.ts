import {randomUUID} from "node:crypto";
import {mkdir,writeFile} from "node:fs/promises";
import {expect,test} from "@playwright/test";
import {setUpCalendar} from "../fixtures/calendar";
import {schoolClock} from "../fixtures/clock";
import {schoolFixtures} from "../fixtures/school";
import {fixtureApi} from "../support/api";
import {browserOptionsFor} from "../support/editor-platform";
import {localOrigin,performanceProduction} from "../support/target";

const adapter=process.env.QA_V3_CALENDAR_REMOVE_OPENER_ADAPTER??"android";
const labels={
  de:{upcoming:"Nächste Ausnahmen",remove:"Ausnahme entfernen",save:"Änderung speichern",title:"Ausnahme wirklich entfernen?",cancel:"Abbrechen",close:"Schließen"},
  ar:{upcoming:"الاستثناءات القادمة",remove:"إزالة الاستثناء",save:"حفظ التغيير",title:"هل تريد إلغاء الاستثناء؟",cancel:"إلغاء",close:"إغلاق"},
} as const;

test("UI-T02-11 signed Calendar day Remove opener and Save keep independent effective targets and D01 labels",async({browser,browserName})=>{
  test.setTimeout(150_000);
  expect(browserName).toBe(adapter==="ios"?"webkit":"chromium");
  const school=schoolFixtures();
  try{
    await school.seed();
    const admin=await school.bearer("admin","admin");
    const {year}=await setUpCalendar(school,admin);
    const date=schoolClock.holiday;
    const collection="/school/years/"+year.id+"/days";
    const principal={token:admin,persona:"admin"} as const;
    const reason="QA Calendar exception";
    const created=(await fixtureApi(school,collection+"/"+date,{...principal,key:randomUUID(),method:"PUT",body:{
      teaching:false,reason,revision:0,classId:null,
    }})).payload.data;
    const read=async()=> (await fixtureApi(school,collection,principal)).payload.data;
    const baseline=await read();
    expect(baseline.filter((entry:{id:string})=>entry.id===created.id)).toHaveLength(1);
    const png="qa-artifacts/ui-after";
    await mkdir(png,{recursive:true});
    const observations=[];
    for(const locale of ["de","ar"] as const){
      const ctx=await browser.newContext({...browserOptionsFor(adapter),viewport:{width:320,height:844},baseURL:localOrigin,serviceWorkers:"block"});
      try{
        await ctx.addCookies([
          {name:performanceProduction?"__Host-madrasty-session":"madrasty-session",value:admin,url:localOrigin,httpOnly:true,secure:performanceProduction,sameSite:"Lax"},
          {name:performanceProduction?"__Host-madrasty-csrf":"madrasty-csrf",value:randomUUID().replaceAll("-","")+randomUUID().replaceAll("-",""),url:localOrigin,secure:performanceProduction,sameSite:"Lax"},
          {name:"madrasty-ui-locale",value:locale,url:localOrigin},
        ]);
        let writes=0;
        let phase="initial";
        const attempted:{phase:string;method:string;dayCommand:boolean}[]=[];
        await ctx.route(url=>url.origin===localOrigin&&url.pathname.startsWith("/api/v1/school/"),async route=>{
          if(["GET","HEAD","OPTIONS"].includes(route.request().method()))return route.continue();
          writes++;
          attempted.push({phase,method:route.request().method(),
            dayCommand:new URL(route.request().url()).pathname===("/api/v1"+collection+"/"+date)});
          await route.abort("failed");
        });
        const page=await ctx.newPage(), t=labels[locale];
        await page.goto("/"+locale+"/school/more/calendar");
        await expect(page.locator(".school-shell")).toHaveAttribute("data-platform",adapter);
        await expect(page.locator(".school-shell")).toHaveAttribute("data-persona","admin");
        await expect(page.locator("html")).toHaveAttribute("dir",locale==="ar"?"rtl":"ltr");
        const activate=async(control:ReturnType<typeof page.getByRole>)=>adapter==="web"?await control.click():await control.tap();
        const upcoming=page.locator("section").filter({has:page.getByRole("heading",{name:t.upcoming,exact:true})});
        await activate(upcoming.getByRole("button",{name:new RegExp(reason)}));
        const opener=page.locator("form").getByRole("button",{name:t.remove,exact:true});
        const save=page.locator("form").getByRole("button",{name:t.save,exact:true});
        await expect(opener).toBeVisible();
        await expect(save).toBeDisabled();
        await page.locator("#calendar-day-reason").fill(reason+" QA locally edited");
        await expect(save).toBeEnabled();
        const dialog=page.getByRole("dialog",{name:t.title,exact:true});
        const geometry=async()=>opener.evaluate((remove,name)=>{
          const neighbour=remove.previousElementSibling;
          // NativeButton renders a live status node immediately after its submit control.
          const save=neighbour?.matches(".native-button-status[role=status]")?neighbour.previousElementSibling:neighbour;
          if(!(save instanceof HTMLButtonElement)||save.type!=="submit"||save.textContent?.trim()!==name)throw Error("Expected exact adjacent Save");
          function control(el:Element){
            const r=el.getBoundingClientRect(),css=getComputedStyle(el), ink:DOMRect[]=[];
            const tree=document.createTreeWalker(el,NodeFilter.SHOW_TEXT,{acceptNode(node){
              return node.textContent?.trim()&&!node.parentElement?.closest("svg,[aria-hidden=true]")?NodeFilter.FILTER_ACCEPT:NodeFilter.FILTER_REJECT;
            }});
            while(tree.nextNode()){
              const range=document.createRange();range.selectNodeContents(tree.currentNode);
              ink.push(...Array.from(range.getClientRects()).filter(rect=>rect.width>0&&rect.height>0));
            }
            const points=[[r.x+2,r.y+r.height/2],[r.right-2,r.y+r.height/2],[r.x+r.width/2,r.y+2],[r.x+r.width/2,r.bottom-2]];
            return {x:r.x,y:r.y,right:r.right,bottom:r.bottom,width:r.width,height:r.height,points,
              hits:points.map(([x,y])=>el.contains(document.elementFromPoint(x,y))),
              font:Number.parseFloat(css.fontSize),line:Number.parseFloat(css.lineHeight),color:css.color,border:css.borderTopColor,
              inkContained:ink.length>0&&ink.every(k=>k.left>=r.left-1&&k.right<=r.right+1&&k.top>=r.top-1&&k.bottom<=r.bottom+1),
            };
          }
          const a=control(remove),b=control(save),x=a.x+a.width/2,y=(a.y+b.bottom)/2;
          const between=document.elementFromPoint(x,y);
          const root=getComputedStyle(document.documentElement);
          const canvas=document.createElement("canvas").getContext("2d");
          if(!canvas)throw Error("No sRGB canvas color serializer");
          const color=(value:string)=>{canvas.fillStyle="#010203";canvas.fillStyle=value;return canvas.fillStyle;};
          const token=getComputedStyle(remove).getPropertyValue("--error").trim();
          const destructiveToken=!!token&&color(token)===color(a.color)&&color(token)===color(a.border);
          return {remove:a,save:b,gap:a.y-b.bottom,gapPoint:[x,y],gapIsNeutral:!!between&&!between.closest("button,a,input"),rootFont:Number.parseFloat(root.fontSize),destructiveToken};
        },t.save);
        for(const scale of [100,200] as const){
          // Text-only scaling, preserving real 320 CSS px even on desktop.
          await page.evaluate(value=>{document.documentElement.style.fontSize=value+"%";},scale);
          await page.evaluate(()=>document.fonts.ready.then(()=>undefined));
          await opener.evaluate(el=>el.scrollIntoView({block:"center",inline:"nearest",behavior:"instant"}));
          const measured=await geometry();
          const {remove:a,save:b,gap,gapPoint,gapIsNeutral,rootFont}=measured;
          const minimum=adapter==="android"?48:44,ratio=scale/100;
          const [font,line]=adapter==="android"?[14,20]:[17,23];
          const detail=locale+" "+scale+"% "+JSON.stringify(measured);
          expect.soft(rootFont,detail).toBe(16*ratio);
          for(const [role,button] of [["Remove",a],["Save",b]] as const){
            expect.soft(button.width,role+" "+detail).toBeGreaterThanOrEqual(minimum);
            expect.soft(button.height,role+" "+detail).toBeGreaterThanOrEqual(minimum);
            expect.soft(button.hits,role+" "+detail).toEqual([true,true,true,true]);
            expect.soft(button.inkContained,role+" "+detail).toBe(true);
            expect.soft(Math.abs(button.font-font*ratio),role+" "+detail).toBeLessThanOrEqual(.1);
            expect.soft(Math.abs(button.line-line*ratio),role+" "+detail).toBeLessThanOrEqual(.1);
          }
          expect.soft(gap,detail).toBeGreaterThanOrEqual(12);
          expect.soft(gapIsNeutral,detail).toBe(true);
          expect.soft(measured.destructiveToken,detail).toBe(true);
          expect.soft(a.color,detail).not.toBe(b.color);
          expect.soft(a.border,detail).not.toBe(b.border);
          const interact=async([x,y]:number[])=>adapter==="web"?page.mouse.click(x,y):page.touchscreen.tap(x,y);
          if(gapIsNeutral){
            phase="neutral-gap-"+scale;
            await interact(gapPoint);
            await expect(dialog,"Neutral gap must not open Remove: "+detail).toHaveCount(0);
          }
          await opener.screenshot({path:png+"/calendar-remove-opener-"+adapter+"-"+locale+"-"+scale+".png",animations:"disabled"});
          await save.screenshot({path:png+"/calendar-remove-save-"+adapter+"-"+locale+"-"+scale+".png",animations:"disabled"});
          await opener.evaluate(el=>el.scrollIntoView({block:"center",inline:"nearest",behavior:"instant"}));
          const edge=await geometry();
          // Use the physical edge facing Save, not the label/center.
          expect(edge.remove.hits[2],detail).toBe(true);
          phase="remove-edge-"+scale;
          await interact(edge.remove.points[2]);
          await expect(dialog).toBeVisible();
          await expect(dialog.getByText(reason,{exact:false})).toBeVisible();
          phase="cancel-dialog-"+scale;
          await activate(dialog.getByRole("button",{name:t.cancel,exact:true}));
          await expect(dialog).toHaveCount(0);
          await expect(opener).toBeFocused();
          expect(writes,"No school mutation attempts: "+JSON.stringify(attempted)).toBe(0);
          observations.push({locale,scale,...measured,nearEdgeActivatedRemove:true,cancelWrites:0});
        }
        expect(await read()).toEqual(baseline);
      }finally{await ctx.close();}
    }
    await mkdir("qa-artifacts/ui-manifests",{recursive:true});
    await writeFile("qa-artifacts/ui-manifests/calendar-remove-opener-"+adapter+".json",JSON.stringify({
      caseId:"UI-T02-11",fixture:"authorized-admin-schoolwide-synthetic-holiday-exception",profile:adapter,width:320,observations,
    }));
  }finally{await school.close();}
});

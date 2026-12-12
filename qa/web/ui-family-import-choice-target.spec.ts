import {createHash,randomUUID} from "node:crypto";
import {mkdir,writeFile} from "node:fs/promises";
import {expect,test} from "@playwright/test";
import {importPreviewSchema} from "../../packages/contracts/src/school/imports";
import {schoolFixtures} from "../fixtures/school";
import {fixtureApi} from "../support/api";
import {browserOptionsFor} from "../support/editor-platform";
import {localOrigin,performanceProduction} from "../support/target";

const adapter=process.env.QA_V3_IMPORT_CHOICE_TARGET_ADAPTER??"web";
const base="/school/family-imports";
test.use({...browserOptionsFor(adapter),serviceWorkers:"block"});
for(const lang of [
  {locale:"de",name:"Ich habe die Verknüpfungen geprüft.",commit:"Zeilen übernehmen",step:"Schritt 3 / 4 · Zeilen prüfen"},
  {locale:"ar",name:"راجعت روابط الطلاب وأولياء الأمور.",commit:"اعتماد الصفوف",step:null},
] as const){
test(`UI-T02-05 signed Import row label and actual glyph each toggle the unsubmitted consent once (${lang.locale})`,async({page,context,browserName})=>{
  test.setTimeout(75_000);
  expect(browserName).toBe(adapter==="ios"?"webkit":"chromium");
  const school=schoolFixtures();
  try{
    await school.seed();
    const token=await school.bearer("admin","admin"),auth={token,persona:"admin" as const};
    const key=randomUUID();
    const csv=["familyKey,familyName,childKey,childName,guardianKey,guardianName,email,communicationLocale,payerCandidate",
      [key,"QA Choice Family",key+"-child","QA Choice Pupil",key+"-guardian","QA Choice Guardian",key+"@madrasty.invalid",lang.locale,"yes"].join(",")].join("\n");
    const upload=await fixtureApi(school,base,{...auth,method:"POST",key:key+".upload",status:201,
      body:{fileName:"qa-import-choice.csv",mime:"text/csv",bytesBase64:Buffer.from(csv,"utf8").toString("base64")}});
    const id=upload.payload.data.id as string;
    expect(id).toMatch(/^[a-f0-9-]{36}$/);
    const job=base+"/"+id;
    const saved=importPreviewSchema.parse((await fixtureApi(school,job+"/mapping",{...auth,method:"PUT",key:key+".mapping",status:200,
      body:{revision:upload.payload.data.revision,delimiter:",",columnMap:{familyKey:1,familyName:2,childKey:3,childName:4,
        guardianKey:5,guardianName:6,email:7,communicationLocale:8,payerCandidate:9}}})).payload.data);
    expect(saved.counts).toEqual({new:1,existing:0,duplicate:0,conflict:0,revoked:0,skipped:0});
    const readStatus=async()=>(await fixtureApi(school,job+"/status",auth)).payload.data;
    const before=await readStatus();
    expect(before).toMatchObject({id,state:"review",revision:saved.revision});
    await fixtureApi(school,job+"/receipt",{...auth,status:409});
    const prefix=performanceProduction?"__Host-":"";
    const origin={url:localOrigin,secure:performanceProduction,sameSite:"Lax" as const};
    await context.addCookies([
      {...origin,name:prefix+"madrasty-session",value:token,httpOnly:true},
      {...origin,name:prefix+"madrasty-csrf",value:randomUUID().replaceAll("-","")+randomUUID().replaceAll("-","")},
      {...origin,name:"madrasty-ui-locale",value:lang.locale},
    ]);
    const writes:string[]=[];
    await context.route(url=>url.origin===localOrigin&&url.pathname.startsWith("/api/v1/school/"),async route=>{
      const req=route.request();
      if(["GET","HEAD","OPTIONS"].includes(req.method()))return await route.continue();
      writes.push(req.method()+" "+new URL(req.url()).pathname);
      await route.abort();
    });
    const path=`/${lang.locale}/school/students/import?job=${id}`;
    expect((await page.goto(path))?.status()).toBe(200);
    await expect(page.locator(".school-shell")).toHaveAttribute("data-platform",adapter);
    await expect(page.locator(".school-shell")).toHaveAttribute("data-persona","admin");
    await expect(page.locator("html")).toHaveAttribute("dir",lang.locale==="ar"?"rtl":"ltr");
    const workspace=page.locator(".family-import");
    if(lang.step)await expect(workspace.locator(".family-step-caption")).toHaveText(lang.step);
    await expect(workspace.getByText("QA Choice Guardian",{exact:true})).toBeVisible();
    const row=workspace.locator("label.native-choice-row.family-import-confirm");
    const checkbox=row.getByRole("checkbox",{name:lang.name,exact:true});
    const commit=workspace.getByRole("button",{name:lang.commit,exact:true});
    await expect(checkbox).toBeVisible();
    await expect(checkbox).toBeEnabled();
    await expect(checkbox).not.toBeChecked();
    await expect(commit).toBeDisabled();
    await checkbox.evaluate(element=>{
      const input=element as HTMLInputElement;
      const events:{type:string;trusted:boolean;checked:boolean}[]=[];
      for(const type of ["input","change"])input.addEventListener(type,event=>
        events.push({type,trusted:event.isTrusted,checked:input.checked}));
      Reflect.set(input,"__qaChoiceEvents",events);
    });
    const trace=()=>checkbox.evaluate(element=>Reflect.get(element,"__qaChoiceEvents"));
    const measure=()=>row.evaluate(element=>{
      const label=element as HTMLLabelElement;
      const span=label.querySelector("span");
      const input=label.control;
      if(!input||!span||input.type!=="checkbox")throw Error("Missing actual Import label/checkbox owner");
      const rect=(node:Element)=>{
        const {left,right,top,bottom,width,height}=node.getBoundingClientRect();
        return {left,right,top,bottom,width,height};
      };
      const a=rect(label),b=rect(input),t=rect(span),rtl=getComputedStyle(label).direction==="rtl";
      const labelPoint={x:rtl?t.left+Math.min(4,t.width/4):t.right-Math.min(4,t.width/4),y:t.top+t.height/2};
      const glyph={x:b.left+b.width/2,y:b.top+b.height/2};
      const nearLabel=document.elementFromPoint(labelPoint.x,labelPoint.y);
      return {row:a,input:b,rtl,labelPoint,glyph,labelHit:nearLabel===span&&input!==nearLabel,
        glyphHit:document.elementFromPoint(glyph.x,glyph.y)===input};
    });
    const tap=async(p:{x:number;y:number})=>adapter==="web"?await page.mouse.click(p.x,p.y):await page.touchscreen.tap(p.x,p.y);
    const screenshots:{path:string;sha256:string}[]=[];
    const capture=async(tag:string)=>{
      const path=`qa-artifacts/ui-after/import-choice-target-${adapter}-${lang.locale}-${tag}.png`;
      await mkdir("qa-artifacts/ui-after",{recursive:true});
      const b=await row.screenshot({path,animations:"disabled",timeout:8000});
      screenshots.push({path,sha256:createHash("sha256").update(b).digest("hex")});
    };
    await row.scrollIntoViewIfNeeded();
    const first=await measure();
    expect(first.row.height).toBeGreaterThanOrEqual(48);
    expect(first.input.width).toBeGreaterThanOrEqual(20);
    expect(first.input.height).toBeGreaterThanOrEqual(20);
    expect(first.rtl).toBe(lang.locale==="ar");
    expect(first.labelHit).toBe(true);
    expect(Math.abs(first.labelPoint.x-first.glyph.x)).toBeGreaterThan(30);
    await tap(first.labelPoint);
    await expect(checkbox).toBeChecked();
    await expect(commit).toBeEnabled();
    const on=[{type:"input",trusted:true,checked:true},{type:"change",trusted:true,checked:true}];
    expect(await trace()).toEqual(on);
    await capture("label-checked");
    await row.scrollIntoViewIfNeeded();
    const second=await measure();
    expect(second.glyphHit).toBe(true);
    await tap(second.glyph);
    await expect(checkbox).not.toBeChecked();
    await expect(commit).toBeDisabled();
    await capture("glyph-unchecked");
    const events=await trace();
    expect(events).toEqual([...on,{type:"input",trusted:true,checked:false},{type:"change",trusted:true,checked:false}]);
    expect(writes).toEqual([]);
    await expect(page).toHaveURL(new URL(path,localOrigin).href);
    expect(await readStatus()).toEqual(before);
    expect(importPreviewSchema.parse((await fixtureApi(school,job+"/preview",auth)).payload.data)).toEqual(saved);
    await fixtureApi(school,job+"/receipt",{...auth,status:409});
    await mkdir("qa-artifacts/ui-manifests",{recursive:true});
    await writeFile(`qa-artifacts/ui-manifests/import-choice-target-${adapter}-${lang.locale}.json`,JSON.stringify({
      candidate:process.env.GITHUB_SHA??null,caseId:"UI-T02-05",owner:"WF-068",fixture:school.run,
      adapter,locale:lang.locale,first,second,events,noWrites:true,unchangedSignedReview:true,screenshots,
    }));
  }finally{await school.close();}
});
}

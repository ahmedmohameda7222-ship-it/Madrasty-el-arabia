import {randomUUID} from "node:crypto";
import {readFile} from "node:fs/promises";
import {expect,test} from "@playwright/test";
import {importInspectionSchema,importPreviewSchema} from "../../packages/contracts/src/school/imports";
import {schoolFixtures} from "../fixtures/school";
import {fixtureApi} from "../support/api";
import {localOrigin,performanceProduction} from "../support/target";

const base="/school/family-imports",api="/api/v1"+base;
test("W13 actual invalid import downloads exactly row and fixed diagnostic codes without data or server changes",async({page,context})=>{
  test.setTimeout(120_000);
  const school=schoolFixtures();
  try{
    await school.seed();
    const token=await school.bearer("office","admin"),auth={token,persona:"admin" as const};
    const marker=randomUUID(),fileName="qa-diagnostics-"+marker+".csv";
    const guardianName="QA Private Guardian "+marker,guardianKey="qa-guardian-"+marker,email=marker+"@madrasty.invalid";
    const formula="=987654321";
    const csv=["childKey,childName,guardianKey,guardianName,email,communicationLocale",[formula,"",guardianKey,guardianName,email,"de"].join(",")].join("\n");
    const familySearch=await fixtureApi(school,"/school/families?limit=100&query="+encodeURIComponent(marker),auth);
    expect(familySearch.payload.data).toEqual([]);
    await context.addCookies([
      {name:performanceProduction?"__Host-madrasty-session":"madrasty-session",value:token,url:localOrigin,httpOnly:true,secure:performanceProduction,sameSite:"Lax"},
      {name:performanceProduction?"__Host-madrasty-csrf":"madrasty-csrf",value:"a".repeat(64),url:localOrigin,secure:performanceProduction,sameSite:"Lax"},
    ]);
    const writes:string[]=[];
    page.on("request",request=>{
      const url=new URL(request.url());
      if(url.origin===localOrigin&&!["GET","HEAD","OPTIONS"].includes(request.method())&&url.pathname.startsWith("/api/v1/school/"))
        writes.push(request.method()+" "+url.pathname);
    });
    const responseFor=(method:string,path:string)=>page.waitForResponse(response=>new URL(response.url()).pathname===path&&response.request().method()===method);
    await page.goto("/de/school/students/import");
    const workspace=page.locator(".family-import"),file=workspace.locator('input[type="file"]');
    await expect(file).toBeEnabled();
    await file.setInputFiles({name:fileName,mimeType:"text/csv",buffer:Buffer.from(csv)});
    const uploaded=responseFor("POST",api);
    await workspace.getByRole("button",{name:"Datei hochladen",exact:true}).click();
    const upload=await uploaded;
    expect(upload.status()).toBe(201);
    const job=(await upload.json()).data.id as string,path=base+"/"+job;
    expect(job).toMatch(/^[a-f0-9-]{36}$/);
    await expect(page).toHaveURL(url=>url.pathname==="/de/school/students/import"&&url.searchParams.get("job")===job);
    const inspection=importInspectionSchema.parse((await fixtureApi(school,path,auth)).payload.data);
    expect(inspection.sampleRows?.length).toBe(1);
    expect(inspection.sampleRows?.[0].rowNo).toBe(2);
    expect(inspection.sampleRows?.[0].cells.find(cell=>cell.index===1)).toMatchObject({kind:"formula",value:null});
    await workspace.getByText("Erste fünf Datenzeilen",{exact:true}).click();
    await expect(workspace.getByText(formula,{exact:true})).toHaveCount(0);
    const mapping={childKey:1,childName:2,guardianKey:3,guardianName:4,email:5,communicationLocale:6};
    for(const [field,index] of Object.entries(mapping))await workspace.locator("#import-column-"+field).selectOption(String(index));
    const mapped=responseFor("PUT",api+"/"+job+"/mapping");
    await workspace.getByRole("button",{name:"Vorschau anzeigen",exact:true}).click();
    const reply=await mapped;
    expect(reply.status()).toBe(200);
    expect(reply.request().postDataJSON().columnMap).toEqual(mapping);
    const preview=importPreviewSchema.parse((await reply.json()).data);
    expect(preview.rows).toHaveLength(1);
    expect(preview.rows[0]).toMatchObject({rowNo:2,reason:"formula",column:"childKey",display:null,diagnostics:[
      {reason:"formula",column:"childKey"},{reason:"invalid_value",column:"childName"},
    ]});
    await expect(workspace.getByRole("heading",{name:"Zeilen prüfen",exact:true})).toBeVisible();
    await expect(workspace.getByRole("button",{name:"Zeilen übernehmen",exact:true})).toBeDisabled();
    const persisted=importPreviewSchema.parse((await fixtureApi(school,path+"/preview",auth)).payload.data);
    expect(persisted).toEqual(preview);
    const versionBefore=importInspectionSchema.parse((await fixtureApi(school,path,auth)).payload.data);
    expect(versionBefore).toMatchObject({id:job,state:"review",revision:preview.revision});
    await fixtureApi(school,path+"/receipt",{...auth,status:409});
    const download=page.waitForEvent("download");
    await workspace.getByRole("button",{name:"Fehlerbericht herunterladen",exact:true}).click();
    const result=await download;
    expect(result.suggestedFilename()).toBe("import-diagnostics.csv");
    expect(await result.failure()).toBe(null);
    const exportedPath=await result.path();
    if(!exportedPath)throw Error("Browser did not persist the genuine download");
    const bytes=await readFile(exportedPath);
    expect(bytes.toString("utf8")).toBe("Row,Reason,Field\r\n2,formula,childKey\r\n2,invalid_value,childName");
    for(const privateValue of [formula,guardianName,guardianKey,email,marker])expect(bytes.toString("utf8")).not.toContain(privateValue);
    expect(writes).toEqual(["POST "+api,"PUT "+api+"/"+job+"/mapping"]);
    expect(importPreviewSchema.parse((await fixtureApi(school,path+"/preview",auth)).payload.data)).toEqual(persisted);
    expect(importInspectionSchema.parse((await fixtureApi(school,path,auth)).payload.data)).toEqual(versionBefore);
    await fixtureApi(school,path+"/receipt",{...auth,status:409});
    expect((await fixtureApi(school,"/school/families?limit=100&query="+encodeURIComponent(marker),auth)).payload.data).toEqual([]);
    const unrelated=await school.bearer("admin","admin");
    await fixtureApi(school,path,{token:unrelated,persona:"admin",status:404});
  }finally{await school.close();}
});

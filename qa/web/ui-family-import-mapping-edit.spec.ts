import {createHash,randomUUID} from "node:crypto";
import {mkdir,writeFile} from "node:fs/promises";
import {holdFinalResponse,repeatPhysicalFinalAction} from "../support/held-final-action";
import {importReceiptSchema} from "../../packages/contracts/src/school/imports";
import {expect,test} from "@playwright/test";
import {schoolFixtures} from "../fixtures/school";
import {fixtureApi} from "../support/api";
import {browserOptionsFor} from "../support/editor-platform";
import {localOrigin,performanceProduction} from "../support/target";

const heldFinal=process.env.QA_V3_FINANCE_CONFIRMED_DELIVERY_HELD==="1";
const adapter=process.env.QA_V3_IMPORT_MAPPING_EDIT_ADAPTER??"android";
const base="/school/family-imports",api="/api/v1"+base;
test.use({...browserOptionsFor(adapter),serviceWorkers:"block"});
test("UI-T06-06 signed Web Import edits saved mapping and resumes its exact revised review",async({page,context,browserName})=>{
  test.setTimeout(120_000);
  expect(browserName).toBe(adapter==="ios"?"webkit":"chromium");
  const school=schoolFixtures();
  const delivery=holdFinalResponse();
  let commitAttempts=0,commitKey="";
  let heldReceipt:ReturnType<typeof importReceiptSchema.parse>|undefined;
  try{
    await school.seed();
    const token=await school.bearer("admin","admin"), auth={token,persona:"admin" as const};
    const id=randomUUID(),fileName="family-edit.csv";
    const csv="familyKey,familyName,childKey,childName,guardianKey,guardianName,email,communicationLocale,guardianNameAlternate\n"+
      [id,"QA Family",id+"-c","QA Child",id+"-g","QA Original Parent",id+"@madrasty.invalid","de","QA Revised Parent"].join(",");
    await context.addCookies([
      {name:performanceProduction?"__Host-madrasty-session":"madrasty-session",value:token,url:localOrigin,
        httpOnly:true,secure:performanceProduction,sameSite:"Lax"},
      {name:performanceProduction?"__Host-madrasty-csrf":"madrasty-csrf",value:"a".repeat(64),url:localOrigin,
        secure:performanceProduction,sameSite:"Lax"},
      {name:"madrasty-ui-locale",value:"de",url:localOrigin},
    ]);
    const writes:string[]=[];
    page.on("request",r=>{
      const u=new URL(r.url());
      if(u.origin===localOrigin&&!["GET","HEAD","OPTIONS"].includes(r.method())&&
        (u.pathname.startsWith(api)||u.pathname.startsWith("/api/v1/school/families")||u.pathname.startsWith("/api/v1/school/invitations")))
        writes.push(r.method()+" "+u.pathname);
    });
    const responseFor=(method:string,path:string)=>page.waitForResponse(r=>{
      const u=new URL(r.url());
      return u.origin===localOrigin&&u.pathname===path&&r.request().method()===method;
    });
    const workspace=page.locator(".family-import");
    const route="/de/school/students/import";
    const step=async(n:number,title:string)=>{
      const heading=workspace.locator('h2[tabindex="-1"]');
      await expect(heading).toHaveCount(1);
      await expect(heading).toBeVisible();
      await expect(heading).toHaveText(title);
      await expect(workspace.locator(".family-step-caption")).toHaveText("Schritt "+n+" / 4 · "+title);
    };
    await page.goto(route,{waitUntil:"domcontentloaded"});
    await expect(page.locator(".school-shell")).toHaveAttribute("data-platform",adapter);
    await expect(page.locator(".school-shell")).toHaveAttribute("data-persona","admin");
    const file=workspace.locator('input[type="file"]');
    await expect(file).toBeEnabled();
    await file.setInputFiles({name:fileName,mimeType:"text/csv",buffer:Buffer.from(csv)});
    await expect(workspace.locator(".family-file-name")).toHaveText(fileName);
    const uploaded=responseFor("POST",api);
    await workspace.getByRole("button",{name:"Datei hochladen",exact:true}).click();
    const upload=await uploaded;
    expect(upload.status()).toBe(201);
    const job=(await upload.json()).data.id as string;
    expect(job).toMatch(/^[a-f0-9-]{36}$/);
    const jobUrl=(url:URL)=>url.pathname===route&&url.searchParams.get("job")===job;
    await expect(page).toHaveURL(jobUrl);
    const map=workspace.getByRole("combobox",{name:"Name der Sorgeberechtigten",exact:true});
    const bringReview=async(column:string)=>{
      await expect(map).toHaveValue(column);
      const pending=responseFor("PUT",api+"/"+job+"/mapping");
      await workspace.getByRole("button",{name:"Vorschau anzeigen",exact:true}).click();
      const reply=await pending;
      expect(reply.status()).toBe(200);
      const body=reply.request().postDataJSON();
      expect(body.columnMap).toMatchObject({guardianName:Number(column),email:7,childName:4,communicationLocale:8});
      const data=(await reply.json()).data;
      expect(data.id).toBe(job);
      expect(data.counts).toEqual({new:1,existing:0,duplicate:0,conflict:0,revoked:0,skipped:0});
      await step(3,"Zeilen prüfen");
      return {data,revision:body.revision};
    };
    await step(2,"Spalten zuordnen");
    const original=await bringReview("6");
    await expect(workspace.getByText("QA Original Parent",{exact:true})).toBeVisible();
    const confirmation=workspace.getByRole("checkbox",{name:"Ich habe die Verknüpfungen geprüft.",exact:true});
    await confirmation.check();
    await expect(workspace.getByRole("button",{name:"Zeilen übernehmen",exact:true})).toBeEnabled();
    const edit=workspace.getByRole("button",{name:"Zuordnung bearbeiten",exact:true});
    const discard=page.getByRole("dialog",{name:"Nicht gespeicherte Änderungen verwerfen?",exact:true});
    await edit.click();
    await expect(discard).toBeVisible();
    const keep=discard.getByRole("button",{name:"Weiter bearbeiten",exact:true});
    await expect(keep).toBeFocused();
    await keep.click();
    await expect(discard).toBeHidden();
    await step(3,"Zeilen prüfen");
    await expect(confirmation).toBeChecked();
    await expect(workspace.getByRole("button",{name:"Zeilen übernehmen",exact:true})).toBeEnabled();
    await edit.click();
    await expect(discard).toBeVisible();
    await discard.getByRole("button",{name:"Änderungen verwerfen",exact:true}).click();
    await expect(discard).toBeHidden();
    await step(2,"Spalten zuordnen");
    await expect(map).toHaveValue("6");
    await map.selectOption("9");
    await expect(workspace.getByRole("combobox",{name:"Schülername",exact:true})).toHaveValue("4");
    const revised=await bringReview("9");
    expect(revised.revision).toBe(original.data.revision);
    expect(revised.data.revision).toBeGreaterThan(original.data.revision);
    await expect(confirmation).not.toBeChecked();
    await expect(workspace.getByRole("button",{name:"Zeilen übernehmen",exact:true})).toBeDisabled();
    await expect(workspace.getByText("QA Revised Parent",{exact:true})).toBeVisible();
    await expect(workspace.getByText("QA Original Parent",{exact:true})).toHaveCount(0);
    const status=await fixtureApi(school,base+"/"+job,auth);
    expect(status.payload.data).toMatchObject({id:job,state:"review",savedColumnMap:{guardianName:9,email:7,childName:4}});
    const preview=await fixtureApi(school,base+"/"+job+"/preview",auth);
    expect(preview.payload.data).toEqual(revised.data);
    await fixtureApi(school,base+"/"+job+"/receipt",{...auth,status:409});
    const restored=responseFor("GET",api+"/"+job+"/preview");
    await page.reload({waitUntil:"domcontentloaded"});
    expect((await restored).status()).toBe(200);
    await expect(page).toHaveURL(jobUrl);
    await step(3,"Zeilen prüfen");
    await expect(workspace.getByText("QA Revised Parent",{exact:true})).toBeVisible();
    await expect(confirmation).not.toBeChecked();
    await expect(workspace.getByRole("button",{name:"Zeilen übernehmen",exact:true})).toBeDisabled();
    await edit.click();
    await step(2,"Spalten zuordnen");
    await expect(map).toHaveValue("9");
    expect(writes).toEqual(["POST "+api,"PUT "+api+"/"+job+"/mapping","PUT "+api+"/"+job+"/mapping"]);
    await mkdir("qa-artifacts/ui-after",{recursive:true});
    await mkdir("qa-artifacts/ui-manifests",{recursive:true});

    const prefix="qa-artifacts/ui-after/family-import-mapping-edit-"+adapter;
    const screenshots:{path:string;sha256:string}[]=[];
    const capture=async(tag:string,locator:typeof map)=>{
      const png=await locator.screenshot({animations:"disabled",timeout:8000});
      const path=prefix+tag+".png";
      await writeFile(path,png);
      screenshots.push({path,sha256:createHash("sha256").update(png).digest("hex")});
    };
    await capture("",map);
    const finalReview=await bringReview("9");
    expect(finalReview.revision).toBe(revised.data.revision);
    await expect(workspace.getByText("QA Revised Parent",{exact:true})).toBeVisible();
    await expect(workspace.getByText("QA Original Parent",{exact:true})).toHaveCount(0);
    await expect(confirmation).not.toBeChecked();
    const commit=workspace.getByRole("button",{name:"Zeilen übernehmen",exact:true});
    await expect(commit).toBeDisabled();
    await expect(page).toHaveURL(jobUrl);
    const beforeCommit=["POST "+api,...Array.from({length:3},()=>"PUT "+api+"/"+job+"/mapping")];
    expect(writes).toEqual(beforeCommit);
    await fixtureApi(school,base+"/"+job+"/receipt",{...auth,status:409});
    await capture("-review",workspace.locator(":scope > section.auth-card").filter({has:page.getByRole("heading",{name:"Zeilen prüfen",exact:true,level:2})}));
    await confirmation.check();
    await expect(commit).toBeEnabled();
    const commitPath=api+"/"+job+"/commit";
    if(heldFinal)await context.route(u=>u.origin===localOrigin&&u.pathname===commitPath&&!u.search,async route=>{
      const req=route.request();
      if(req.method()!=="POST")return route.continue();
      commitAttempts++;
      const body=req.postDataJSON(), key=req.headers()["idempotency-key"];
      if(commitAttempts!==1||!key||body?.reviewedRevision!==finalReview.data.revision||Object.keys(body).length!==1)return route.abort();
      commitKey=key;
      const upstream=await route.fetch({timeout:15_000,maxRetries:0});
      if(upstream.status()===200)heldReceipt=importReceiptSchema.parse((await upstream.json()).data);
      await delivery.wait;
      return route.fulfill({response:upstream});
    });
    const committing=responseFor("POST",commitPath);
    await commit.click();
    if(heldFinal){
      await expect.poll(()=>heldReceipt?.id).toBe(job);
      await step(3,"Zeilen prüfen");
      await expect(confirmation).toBeChecked();
      await expect(commit).toBeDisabled();
      await expect(workspace.locator(".family-import-pending")).toContainText(/.+/);
      await expect(workspace.locator(".family-import-receipt")).toHaveCount(0);
      await expect(page).toHaveURL(jobUrl);
      await repeatPhysicalFinalAction(page,commit,adapter);
      const provider=await fixtureApi(school,base+"/"+job+"/receipt",auth);
      expect(provider.payload.data).toEqual(heldReceipt);
      expect(heldReceipt).toMatchObject({id:job,revision:finalReview.data.revision+1,rowsCommitted:1,linksCreated:1,eligibleGuardians:1});
      expect(commitAttempts).toBe(1);
      expect(writes).toEqual([...beforeCommit,"POST "+commitPath]);
      await step(3,"Zeilen prüfen");
      await expect(workspace.locator(".family-import-receipt")).toHaveCount(0);
      await capture("-held-commit",workspace.locator(".family-import-pending"));
      delivery.release();
    }
    const committed=await committing;
    expect(committed.status()).toBe(200);
    expect(committed.request().postDataJSON()).toEqual({reviewedRevision:finalReview.data.revision});
    expect(committed.request().headers()["idempotency-key"]).toBeTruthy();
    const receipt=(await committed.json()).data;
    if(heldFinal){
      expect(committed.request().headers()["idempotency-key"]).toBe(commitKey);
      expect(receipt).toEqual(heldReceipt);
    }
    expect(receipt).toMatchObject({id:job,rowsCommitted:1,linksCreated:1,eligibleGuardians:1});
    expect(receipt.revision).toBe(finalReview.data.revision+1);
    const checkReceipt=async()=>{
      await step(4,"Importergebnis");
      await expect(page).toHaveURL(jobUrl);
      await expect(workspace.locator(".family-import-receipt dd")).toHaveText(["1","1","1"]);
    };
    await checkReceipt();
    const committedStatus=await fixtureApi(school,base+"/"+job+"/status",auth);
    expect(committedStatus.payload.data).toMatchObject({id:job,state:"committed"});
    const readback=await fixtureApi(school,base+"/"+job+"/receipt",auth);
    expect(readback.payload.data).toEqual(receipt);
    const reloading=responseFor("GET",api+"/"+job+"/receipt");
    await page.reload({waitUntil:"domcontentloaded"});
    expect((await reloading).status()).toBe(200);
    await checkReceipt();
    await capture("-receipt",workspace.locator(".family-import-receipt"));
    expect(writes).toEqual([...beforeCommit,"POST "+api+"/"+job+"/commit"]);
    await writeFile("qa-artifacts/ui-manifests/family-import-mapping-edit-"+adapter+".json",JSON.stringify({
      caseId:"UI-T06-06",owner:"WF-068",adapter,fixture:"signed-isolated-revised-guardian-mapping",
      stages:[2,3,2,3,3,2,3,4,4],total:4,priorColumn:6,revisedColumn:9,uploads:1,mappingWrites:3,
      preConfirmCommitWrites:0,commitWrites:1,commitStatus:200,revisionAdvanced:true,restoredReview:true,
      exactReviewedRevision:true,receiptCounts:[1,1,1],signedReceiptReadback:true,reloadedReceipt:true,
      otherObservedSchoolWrites:0,screenshots,
      ...(heldFinal?{heldFinal200:true,repeatedPhysicalHitOneAttempt:true,confirmedOnly:true}:{}),
    }));
  }finally{delivery.release();await school.close();}
});

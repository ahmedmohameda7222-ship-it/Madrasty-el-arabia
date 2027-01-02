import {execFileSync} from "node:child_process";
import {createHash,randomUUID} from "node:crypto";
import {mkdir,writeFile} from "node:fs/promises";
import {expect,test} from "@playwright/test";
import {bankChangeReceipt,bankProposal,bankStepUpProof,bankUpdate,schoolBank} from "../../packages/contracts/src/finance/bank";
import {schoolFixtures} from "../fixtures/school";
import {fixtureApi} from "../support/api";
import {fixtureEmail,localOrigin} from "../support/target";

const baseline="1821d9f47fffa7729badf8465ed875225d442163";
const phase=process.env.QA_V3_CREDENTIAL_PHASE;
const comparisonCandidate=process.env.QA_V3_CREDENTIAL_CANDIDATE??"";
const evidencePrefix="credential-bank-comparison-"+phase;
const base="/finance/bank",api="/api/v1"+base;
test.use({viewport:{width:1280,height:900},serviceWorkers:"block",trace:"off",video:"off",screenshot:"off"});
test("UI-T06-09 signed desktop comparison uses only password login and one reviewed Bank change",async({page,browserName})=>{
  test.setTimeout(90_000);
  test.skip(!phase,"Run only through the pinned credential comparison workflow");
  expect(browserName).toBe("chromium");
  expect(phase==="baseline"||phase==="candidate").toBe(true);
  expect(comparisonCandidate).toMatch(/^[a-f0-9]{40}$/);
  expect(comparisonCandidate).not.toBe(baseline);
  const servedFrom=execFileSync("git",["rev-parse","HEAD"],{encoding:"utf8"}).trim();
  expect(servedFrom).toBe(phase==="baseline"?baseline:comparisonCandidate);
  expect(new URL(localOrigin).hostname).toBe("127.0.0.1");
  const activate=async(control:ReturnType<typeof page.getByRole>)=>control.click();
  const school=schoolFixtures();
  try{
    await school.seed();
    const admin=await school.bearer("admin","admin"),auth={token:admin,persona:"admin" as const};
    const guardian=await school.bearer("guardian-ar","guardian"),denied={token:guardian,persona:"guardian" as const};
    const read=async()=>schoolBank.parse((await fixtureApi(school,base,auth)).payload.data);
    const initial=await read();
    expect(initial.active).toBeNull();
    const seed={beneficiary:"QA Isolated Treasury Original",iban:"DE89370400440532013000",revision:initial.revision};
    const oldProof=(await fixtureApi(school,base+"/step-up",{...auth,method:"POST",status:201,
      body:{...seed,currentPassword:school.password}})).payload.data;
    const created=bankChangeReceipt.parse((await fixtureApi(school,base,{...auth,method:"PUT",key:randomUUID(),status:200,
      body:{...seed,stepUpProof:oldProof.stepUpProof}})).payload.data);
    const before=await read(),old=before.active;
    if(!old)throw Error("Expected one isolated original current bank revision");
    expect(before.revision).toBe(initial.revision+1);
    expect(old.versionId).toBe(created.versionId);
    expect(old.beneficiary).toBe(seed.beneficiary);
    const proposed={beneficiary:"QA Isolated Treasury Reviewed",iban:seed.iban,revision:before.revision};
    await fixtureApi(school,base,{...denied,status:403});
    await fixtureApi(school,base+"/preview",{...denied,method:"POST",body:proposed,status:403});

    // Start with an unmodified signed-out document and actual user credentials.
    // The setup token above is never injected into the browser.
    await page.goto("/de/account/sign-in");
    await expect(page.locator('input[name="email"]')).toBeVisible();
    await expect(page.locator('input[name="password"]')).toBeVisible();
    const signIn=page.waitForResponse(r=>new URL(r.url()).origin===localOrigin&&
      new URL(r.url()).pathname==="/api/v1/auth/sign-in"&&r.request().method()==="POST");
    await page.locator('input[name="email"]').fill(fixtureEmail(school.run,"admin"));
    await page.locator('input[name="password"]').fill(school.password);
    await activate(page.getByRole("button",{name:"Anmelden",exact:true}));
    const signed=await signIn;
    expect(signed.status()).toBe(200);
    const session=(await signed.json()).data;
    expect(session.assurance==="aal1").toBe(true);
    await expect(page).toHaveURL(url=>/^\/(ar|de)\/school\/home$/.test(url.pathname));
    await expect(page.locator(".school-shell")).toHaveAttribute("data-persona","admin");

    const requests:string[]=[];
    const routePath=(url:string)=>new URL(url).pathname;
    const responseFor=(method:string,path:string)=>page.waitForResponse(r=>
      new URL(r.url()).origin===localOrigin&&routePath(r.url())===path&&r.request().method()===method);
    await page.route(url=>url.origin===localOrigin&&url.pathname.startsWith("/api/v1/finance/"),async route=>{
      const req=route.request(),method=req.method();
      if(["GET","HEAD","OPTIONS"].includes(method))return await route.continue();
      const entry=method+" "+routePath(req.url());
      requests.push(entry);
      const expected=["POST "+api+"/preview","POST "+api+"/step-up","POST "+api+"/step-up","PUT "+api];
      if(entry!==expected[requests.length-1])return await route.abort();
      await route.continue();
    });

    const path="/de/school/more/bank";
    expect((await page.goto(path))?.status()).toBe(200);
    await expect(page.locator(".school-shell")).toHaveAttribute("data-persona","admin");
    const workspace=page.getByRole("heading",{name:"Bankverbindung & Zahlungsarten",level:1,exact:true}).locator("xpath=..");
    await expect(workspace.getByRole("heading",{name:"Aktives Zahlungskonto",level:2,exact:true})).toBeVisible();
    const beneficiary=workspace.getByRole("textbox",{name:"Name des Zahlungsempfängers",exact:true});
    const active=workspace.locator(".copy-value > bdi").filter({hasText:seed.beneficiary});
    await expect(active).toBeVisible();
    await expect(active).toHaveText(seed.beneficiary);
    expect(await active.evaluate(node=>node instanceof HTMLElement&&!node.isContentEditable&&!node.matches("input,textarea,select")&&!node.closest("[contenteditable='true']"))).toBe(true);
    const contrast=await active.evaluate(node=>{
      const ctx=document.createElement("canvas").getContext("2d");
      if(!ctx)throw Error("CSS paint parser unavailable");
      const rgb=(value:string)=>{
        ctx.fillStyle="#000000";ctx.fillStyle=value;
        const c=ctx.fillStyle;
        if(!/^#[\da-f]{6}$/i.test(c))throw Error("Expected opaque readable record text and background");
        return c.slice(1).match(/../g)!.map(x=>parseInt(x,16)/255);
      };
      const lum=(v:number[])=>v.map(x=>x<=.04045?x/12.92:((x+.055)/1.055)**2.4)
        .reduce((a,x,i)=>a+x*[.2126,.7152,.0722][i]!,0);
      let bg="";
      for(let el:Element|null=node;el;el=el.parentElement){
        const css=getComputedStyle(el);
        if(Number(css.opacity)!==1)throw Error("Readonly record was faded");
        if(css.backgroundColor!=="rgba(0, 0, 0, 0)"&&!bg)bg=css.backgroundColor;
      }
      if(!bg)throw Error("No explicit opaque background behind Bank record");
      const fg=getComputedStyle(node).color,a=lum(rgb(fg)),b=lum(rgb(bg));
      return (Math.max(a,b)+.05)/(Math.min(a,b)+.05);
    });
    expect(contrast).toBeGreaterThanOrEqual(4.5);
    await expect(beneficiary).toHaveCount(0);
    await workspace.getByRole("button",{name:"Bearbeiten",exact:true}).click();
    await beneficiary.fill(proposed.beneficiary);
    const preview=responseFor("POST",api+"/preview");
    await activate(workspace.getByRole("button",{name:"Daten prüfen",exact:true}));
    const previewed=await preview;
    expect(previewed.status()).toBe(200);
    expect(bankProposal.parse((await previewed.json()).data)).toEqual(proposed);
    const review=workspace.locator("section.notice").filter({has:page.getByRole("heading",{name:"Daten prüfen",level:2,exact:true})});
    const password=review.getByLabel("Aktuelles Passwort",{exact:true});
    const apply=review.getByRole("button",{name:"Zahlungskonto freigeben",exact:true});
    await expect(review.locator("dd").filter({hasText:proposed.beneficiary})).toBeVisible();
    await expect(active).toBeVisible();
    await expect(password).toHaveValue("");
    await expect(apply).toBeDisabled();
    await apply.scrollIntoViewIfNeeded();
    const box=(await apply.boundingBox())!;
    const point={x:box.x+box.width/2,y:box.y+box.height/2};
    expect(await apply.evaluate((e,p)=>e.contains(document.elementFromPoint(p.x,p.y)),point)).toBe(true);
    await page.mouse.click(point.x,point.y);
    await expect(apply).toBeDisabled();
    expect(requests).toEqual(["POST "+api+"/preview"]);
    expect(await read()).toEqual(before);
    const screenshots:{path:string;sha256:string}[]=[];
    const capture=async(tag:string)=>{
      const filename=`qa-artifacts/ui-after/${evidencePrefix}-${tag}.png`;
      await mkdir("qa-artifacts/ui-after",{recursive:true});
      const b=await workspace.screenshot({path:filename,animations:"disabled",timeout:8000,
        mask:[workspace.locator("bdi").filter({hasText:/DE89/i}),password]});
      screenshots.push({path:filename,sha256:createHash("sha256").update(b).digest("hex")});
    };
    await capture("review-inert");

    await password.fill("WrongSyntheticBankPassword-"+randomUUID());
    const wrong=responseFor("POST",api+"/step-up");
    await activate(apply);
    expect((await wrong).status()).toBe(401);
    await expect(workspace.getByRole("alert")).toHaveText("Das Passwort ist falsch.");
    await expect(password).toHaveValue("");
    await expect(apply).toBeDisabled();
    await expect(active).toBeVisible();
    await expect(page).toHaveURL(new URL(path,localOrigin).href);
    expect(requests).toEqual(["POST "+api+"/preview","POST "+api+"/step-up"]);
    expect(await read()).toEqual(before);
    await capture("wrong-no-update");

    await password.fill(school.password);
    const right=responseFor("POST",api+"/step-up"),updated=responseFor("PUT",api);
    await activate(apply);
    const accepted=await right;
    expect(accepted.status()).toBe(201);
    const issued=bankStepUpProof.safeParse((await accepted.json()).data);
    if(!issued.success)throw Error("Unexpected Bank proof response shape");
    const updatedResponse=await updated;
    expect(updatedResponse.status()).toBe(200);
    const submitted=bankUpdate.safeParse(updatedResponse.request().postDataJSON());
    if(!submitted.success)throw Error("Unexpected Bank update request shape");
    const {stepUpProof,...details}=submitted.data;
    expect(stepUpProof===issued.data.stepUpProof).toBe(true);
    expect(details).toEqual(proposed);
    expect(Boolean(updatedResponse.request().headers()["idempotency-key"])).toBe(true);
    const receipt=bankChangeReceipt.parse((await updatedResponse.json()).data);
    expect(receipt.previousVersionId).toBe(old.versionId);
    expect(receipt.revision).toBe(before.revision+1);
    expect(receipt.versionId).not.toBe(old.versionId);
    await expect(workspace.getByText(/^Zahlungskonto aktualisiert/)).toBeVisible();
    await expect(workspace.locator(".copy-value > bdi").filter({hasText:proposed.beneficiary})).toBeVisible();
    await expect(active).toHaveCount(0);
    expect(await read()).toEqual({revision:receipt.revision,active:{
      versionId:receipt.versionId,beneficiary:proposed.beneficiary,iban:proposed.iban,effectiveAt:receipt.effectiveAt,
    }});
    expect(requests).toEqual(["POST "+api+"/preview","POST "+api+"/step-up","POST "+api+"/step-up","PUT "+api]);
    await fixtureApi(school,base,{...denied,status:403});
    await expect(page).toHaveURL(new URL(path,localOrigin).href);
    await capture("confirmed");
    await mkdir("qa-artifacts/ui-manifests",{recursive:true});
    await writeFile("qa-artifacts/ui-manifests/"+evidencePrefix+".json",JSON.stringify({
      caseId:"UI-T06-09",owners:["WF-057","WF-029"],phase,baseline,comparisonCandidate,servedFrom,profile:"web",
      fixture:"disposable-signed-german-admin",passwordLoginStatus:200,assurance:"aal1",
      readonlyContrast:contrast,disabledInert:true,permissionDenials:3,stepUpStatuses:[401,201],
      bankUpdates:1,revisionIncrement:1,retainedOldUntilUpdate:true,maskedCaptures:true,screenshots,
    }));
  }finally{await school.close();}
});

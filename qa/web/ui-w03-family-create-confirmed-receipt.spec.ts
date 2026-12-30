import {randomUUID} from "node:crypto";
import {expect,test} from "@playwright/test";
import {createdFamilySchema,createFamilyInput} from "../../packages/contracts/src/school/families";
import {payerProfile,invoiceSummary} from "../../packages/contracts/src/finance/invoices";
import {schoolFixtures} from "../fixtures/school";
import {setUpCalendar} from "../fixtures/calendar";
import {w03FamilyCreation} from "../fixtures/w03-family-create";
import {fixtureApi} from "../support/api";
import {localOrigin,performanceProduction} from "../support/target";

test.use({serviceWorkers:"block"});
test("W03 two-step simple and advanced family creation confirms real per-child results without duplicate, implicit payer or invitation",async({page,context},info)=>{
 test.setTimeout(180_000);const school=schoolFixtures();
 try{
  await school.seed();const admin=await school.bearer("admin","admin");const {auth,find,detail,acceptance:a}=await w03FamilyCreation(school,admin,await setUpCalendar(school,admin));
  const prefix=performanceProduction?"__Host-madrasty-":"madrasty-",common={url:localOrigin,secure:performanceProduction,sameSite:"Lax" as const};
  await context.addCookies([{...common,name:prefix+"session",value:admin,httpOnly:true},{...common,name:prefix+"csrf",value:randomUUID().replaceAll("-","").repeat(2)}]);await page.setViewportSize({width:390,height:844});
  const posts:string[]=[],otherWrites:string[]=[];
  page.on("request",r=>{const path=new URL(r.url()).pathname;if(["GET","HEAD","OPTIONS"].includes(r.method()))return;if(path==="/api/v1/school/families"&&r.method()==="POST")posts.push(r.headers()["idempotency-key"]??"");else if(/^\/api\/v1\/(?:school\/(?:families|guardians|students)|finance|invitations)(?:\/|$)/.test(path))otherWrites.push(path)});
  // Register before navigation on both engines. A GET/prefetch must never consume
  // a one-shot family POST interceptor; service workers cannot bypass this gate.
  type HeldCreation={family:string;childCount:number;hold:Promise<void>;key?:string;status?:number;payload?:unknown};
  let active:HeldCreation|undefined;const intercepted:string[]=[];
  await context.route(url=>url.origin===localOrigin&&url.pathname==="/api/v1/school/families",async route=>{
   if(route.request().method()!=="POST")return route.continue();
   const gate=active;
   if(!gate||gate.key){await route.abort("blockedbyclient");throw new Error("Unarmed or duplicate family mutation");}
   const input=createFamilyInput.parse(route.request().postDataJSON());
   expect(input.displayName).toBe(gate.family);expect(input.children).toHaveLength(gate.childCount);
   expect(input.children.map(c=>c.payerGuardianIndex)).toEqual(Array(gate.childCount).fill(undefined));
   gate.key=route.request().headers()["idempotency-key"];expect(gate.key).toBeTruthy();intercepted.push(gate.key!);
   const live=await route.fetch();gate.payload=(await live.json()).data;gate.status=live.status();
   await gate.hold;await route.fulfill({response:live});
  });
  for(const [index,draft] of a.scenarios.entries()){
   await page.goto("/de/school/students?add=family");const wizard=page.locator(".family-wizard");
   await expect(wizard.locator("li[aria-current=step] span")).toHaveText("1");
   await wizard.getByRole("textbox",{name:"Familienname",exact:true}).fill(draft.family);
   for(const [i,name] of draft.adults.entries()){if(i)await wizard.getByRole("button",{name:"Weitere Person hinzufügen",exact:true}).click();await wizard.locator(`input[name="guardian${i+1}Name"]`).fill(name)}
   await wizard.getByRole("combobox",{name:/^Schuljahr/}).selectOption(a.yearId);
   for(const [i,name] of draft.children.entries()){
    if(i)await wizard.getByRole("button",{name:"Weiteres Kind hinzufügen",exact:true}).click();const field=wizard.locator(`input[name="child${i+1}Name"]`);await field.fill(name);
    if(draft.placed[i]){
     const group=wizard.getByRole("group",{name:`Kind ${i+1}`,exact:true});await expect(group.getByRole("textbox",{name:"Name",exact:true})).toHaveValue(name);
     const choice=group.getByRole("combobox",{name:"Klasse (optional)",exact:true});await expect(choice).toBeEnabled();await expect(choice.locator(`option[value="${a.classId}"]`)).toHaveText(`${a.classCode} · ${a.className}`);await choice.selectOption(a.classId);await expect(choice).toHaveValue(a.classId);
    }
   }
   await wizard.getByRole("button",{name:"Weiter",exact:true}).click();await expect(wizard.locator("li[aria-current=step] span")).toHaveText("2");
   for(const [i,child] of draft.children.entries()){
    const group=wizard.getByRole("group",{name:child,exact:true});
    for(const [j,adult] of draft.adults.entries()){
     const row=group.locator(".family-link-options").filter({has:page.getByText(adult,{exact:true})});
     await row.getByRole("combobox",{name:"Zugang zum Kind",exact:true}).selectOption(j===1&&i===0?"pending":"approved");
     await row.getByRole("combobox",{name:"Beziehung zum Kind",exact:true}).selectOption(j===0?"mother":"father");
    }
    const payer=group.getByRole("combobox",{name:"Zahlungsverantwortung",exact:true});await expect(payer).toHaveValue("");
    if(index===1&&i===0)await expect(payer.locator("option")).toHaveCount(2);
   }
   const save=wizard.locator("button[type=submit]");await expect(save).toBeDisabled();expect(await find(draft.family)).toEqual([]);expect(posts).toHaveLength(index);
   const consent=wizard.getByRole("checkbox",{name:"Ich habe die Angaben und Berechtigungen geprüft.",exact:true});await consent.check();await expect(save).toBeEnabled();
   let release!:()=>void;const hold=new Promise<void>(r=>release=r);
   expect(active).toBeUndefined();const gate:HeldCreation={family:draft.family,childCount:draft.children.length,hold};active=gate;
   // The committed response cannot appear in the UI until the true transport
   // handler has fetched the provider response and we release it explicitly.
   const completed=page.waitForResponse(r=>new URL(r.url()).pathname==="/api/v1/school/families"&&r.request().method()==="POST");
   try{
    await save.click();await expect.poll(()=>gate.status,{timeout:20_000}).toBe(201);expect(intercepted).toHaveLength(index+1);expect(gate.key).toBe(posts[index]);const receipt=createdFamilySchema.parse(gate.payload);expect(receipt.children).toHaveLength(draft.children.length);
    await expect(save).toBeDisabled();const target=await save.boundingBox();expect(target).toBeTruthy();await page.mouse.click(target!.x+target!.width/2,target!.y+target!.height/2);
    expect(await find(draft.family)).toMatchObject([{id:receipt.familyId,guardianCount:draft.adults.length,childCount:draft.children.length}]);expect(posts).toHaveLength(index+1);expect(intercepted).toHaveLength(index+1);
   }finally{release();}
   const response=await completed;expect(response.status()).toBe(201);const receipt=createdFamilySchema.parse((await response.json()).data);expect(receipt.familyId).toBeTruthy();expect(receipt).toEqual(createdFamilySchema.parse(gate.payload));active=undefined;
   const result=wizard.getByRole("list",{name:"Registrierungsergebnis",exact:true});await expect(result.getByRole("listitem")).toHaveCount(draft.children.length);
   const family=await detail(receipt.familyId!);expect(family.guardianCount).toBe(draft.adults.length);expect(family.childCount).toBe(draft.children.length);expect(family.guardians.map(g=>g.displayName)).toEqual(expect.arrayContaining(draft.adults));
   for(const [i,name] of draft.children.entries()){
    const child=receipt.children.find(c=>c.displayName===name)!;expect(child).toBeTruthy();const outcome=receipt.registrationResults?.find(r=>r.studentId===child.id);expect(outcome).toMatchObject({profile:"created",approvedLinks:draft.approved[i],pendingLinks:draft.pending[i],payer:"not_designated_in_registration",fees:"not_issued",invitation:"not_sent"});
    expect(outcome?.placement?.classId??null).toBe(draft.placed[i]?a.classId:null);
    const row=result.getByRole("listitem").filter({hasText:name});await expect(row).toContainText(child.studentNumber);await expect(row).toContainText(`Bestätigte Verknüpfungen: ${draft.approved[i]} · Ausstehend: ${draft.pending[i]}`);await expect(row).toContainText(draft.placed[i]?a.className:"Keine neue Einschreibung bei dieser Registrierung");await expect(row).toContainText("Kein Zahler in dieser Registrierung festgelegt");await expect(row).toContainText("keine Einladung gesendet");
    const links=family.links.filter(l=>l.studentId===child.id);expect(links.filter(l=>l.state==="approved")).toHaveLength(draft.approved[i]);expect(links.filter(l=>l.state==="pending")).toHaveLength(draft.pending[i]);
    for(const [j,adult] of draft.adults.entries()){const guardian=family.guardians.find(g=>g.displayName===adult)!;expect(guardian.linkedAccount).toBe(false);expect(links.find(l=>l.guardianId===guardian.id)).toMatchObject({state:j===1&&i===0?"pending":"approved",relationship:j===0?"mother":"father"});}
    const enrollments=(await fixtureApi(school,`/school/students/${child.id}/enrollments`,auth)).payload.data;expect(enrollments.map((e:{classId:string})=>e.classId)).toEqual(draft.placed[i]?[a.classId]:[]);
    const payer=payerProfile.parse((await fixtureApi(school,`/finance/children/${child.id}/payer`,auth)).payload.data);expect(payer.designations).toEqual([]);expect(payer.choices.map(g=>g.id).sort()).toEqual(links.filter(l=>l.state==="approved").map(l=>l.guardianId).sort());
    expect(invoiceSummary.array().parse((await fixtureApi(school,`/finance/invoices?studentId=${child.id}&limit=100`,auth)).payload.data)).toEqual([]);
   }
   for(const g of family.guardians)expect((await fixtureApi(school,`/school/guardians/${g.id}/invitations`,auth)).payload.data).toEqual([]);
   const teacher=await school.bearer("teacher","teacher"),foreign=await school.bearer("guardian-other","guardian");
   await fixtureApi(school,`/school/families/${family.id}`,{token:teacher,persona:"teacher",status:403});await fixtureApi(school,`/school/families/${family.id}`,{token:foreign,persona:"guardian",status:403});
   await page.screenshot({path:info.outputPath(`w03-receipt-${index}.png`),fullPage:true});await wizard.getByRole("button",{name:"Familie öffnen",exact:true}).click();await expect(page).toHaveURL(url=>url.searchParams.get("family")===family.id);await page.reload();expect(await detail(family.id)).toEqual(family);expect(await find(draft.family)).toHaveLength(1);
  }
  expect(posts).toHaveLength(2);expect(intercepted).toEqual(posts);expect(posts.every(Boolean)).toBe(true);expect(new Set(posts).size).toBe(2);expect(otherWrites).toEqual([]);
 }finally{await school.close()}
});

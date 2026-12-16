import {createHash,randomUUID} from "node:crypto";
import {mkdir,writeFile} from "node:fs/promises";
import {expect,test} from "@playwright/test";
import {invoiceBatch,invoiceDetail,invoicePreview} from "../../packages/contracts/src/finance/invoices";
import {schoolClock} from "../fixtures/clock";
import {setUpCalendar} from "../fixtures/calendar";
import {schoolFixtures} from "../fixtures/school";
import {fixtureApi} from "../support/api";
import {browserOptionsFor} from "../support/editor-platform";
import {localOrigin,performanceProduction} from "../support/target";

const adapter=process.env.QA_V3_INVOICE_HISTORY_ADAPTER??"android";
const mobile=adapter!=="web";
test.use({...browserOptionsFor(adapter),serviceWorkers:"block",isMobile:mobile,
  viewport:mobile?{width:390,height:844}:{width:1280,height:900}});
const localeLabels={de:{history:"Buchungsvorgänge",kinder:"Kinder"},ar:{history:"حركات كشف الحساب",kinder:"أبنائي"}} as const;
const summarySelector="details[data-parent-finance-history] > summary";
const statementEndpoint="/api/v1/finance/reports/statement";

test("UI-T02-03 authorized Guardian invoice History disclosure responds once to label row and keyboard",async({page,context,browserName})=>{
  test.setTimeout(155_000);
  expect(["ios","android","web"]).toContain(adapter);
  expect(browserName).toBe(adapter==="ios"?"webkit":"chromium");
  const school=schoolFixtures();
  const captures:{path:string;sha256:string}[]=[];
  const samples:unknown[]=[];
  const writes:string[]=[];
  try{
    await school.seed();
    const admin=await school.bearer("admin","admin");
    const {ids}=await setUpCalendar(school,admin);
    const payer=await school.bearer("guardian-ar","guardian"),actor={token:payer,persona:"guardian" as const};
    const bank={beneficiary:"Musterschule QA",iban:"DE89370400440532013000",revision:0};
    const proof=(await fixtureApi(school,"/finance/bank/step-up",{method:"POST",token:admin,persona:"admin",status:201,
      body:{...bank,currentPassword:school.password}})).payload.data;
    await fixtureApi(school,"/finance/bank",{method:"PUT",token:admin,persona:"admin",key:school.run+".history-bank",
      body:{...bank,stepUpProof:proof.stepUpProof}});
    const finance=await school.bearer("finance","admin");
    const command=async(path:string,key:string,body:unknown,method:"POST"|"PUT"="POST",status=201)=>
      (await fixtureApi(school,path,{token:finance,persona:"admin",method,key:school.run+".history-"+key,body,status})).payload.data;
    for(const id of [ids.ahmed,ids.omar]){
      const path="/finance/children/"+id+"/payer";
      const choice=(await fixtureApi(school,path,{token:finance})).payload.data;
      const guardian=choice.choices.find((person:{displayName:string})=>person.displayName==="سلمى عبد الرحمن محمد");
      expect(guardian?.id).toBeTruthy();
      await command(path,"payer-"+id,{guardianId:guardian.id,effectiveFromMonth:schoolClock.month,revision:choice.revision},"PUT",200);
    }
    const records=[];
    for(const [key,studentId] of [["scoped",ids.ahmed],["other",ids.omar]] as const){
      const preview=invoicePreview.parse(await command("/finance/invoice-previews","preview-"+key,{
        kind:"manual",period:schoolClock.month,studentIds:[studentId],chargeSourceId:randomUUID(),
        lineItems:[{titleDe:"QA Verlauf",titleAr:"اختبار السجل",amountMinor:4500}],
      }));
      expect(preview.rows[0]).toMatchObject({studentId,outcome:"ready",totalMinor:4500});
      const issued=invoiceBatch.parse(await command("/finance/invoice-batches","issue-"+key,{previewId:preview.previewId,revision:preview.revision}));
      expect(issued.issuedIds).toHaveLength(1);
      const record=invoiceDetail.parse((await fixtureApi(school,"/finance/invoices/"+issued.issuedIds[0],actor)).payload.data);
      expect(record.studentId).toBe(studentId);
      records.push(record);
    }
    const [target,sibling]=records;
    const prefix=performanceProduction?"__Host-":"";
    await context.addCookies([{name:prefix+"madrasty-session",value:payer,url:localOrigin,httpOnly:true,
      secure:performanceProduction,sameSite:"Lax"}]);
    await context.route(url=>url.origin===localOrigin&&url.pathname.startsWith("/api/v1/finance/"),async route=>{
      if(["GET","HEAD","OPTIONS"].includes(route.request().method()))return route.continue();
      writes.push(route.request().method());
      await route.abort();
    });
    let requests=0;
    page.on("request",request=>{if(request.method()==="GET"&&new URL(request.url()).pathname===statementEndpoint)requests++;});
    await mkdir("qa-artifacts/ui-after",{recursive:true});
    await mkdir("qa-artifacts/ui-manifests",{recursive:true});
    const chromiumAX=browserName==="chromium"?await context.newCDPSession(page):null;
    for(const locale of ["de","ar"] as const){
      await context.addCookies([{name:"madrasty-ui-locale",value:locale,url:localOrigin}]);
      const labels=localeLabels[locale];
      const scopedURL=new URL("/"+locale+"/school/more/finance-reports",localOrigin);
      scopedURL.searchParams.set("student",target.studentId);
      scopedURL.searchParams.set("period",schoolClock.month);
      scopedURL.searchParams.set("returnChild",target.studentId);
      const active=page.locator(".school-nav [aria-current=page]:visible");
      const summary=page.locator(summarySelector);
      const detail=summary.locator("..");
      const history=detail.locator("ul > li");
      const targetLink=history.locator('a[href*="invoice='+target.id+'"]');
      const siblingLink=history.locator('a[href*="invoice='+sibling.id+'"]');
      const observeDisclosure=async(open:boolean)=>{
        await expect(detail).toHaveJSProperty("open",open);
        await expect(summary).toHaveAccessibleName(labels.history);
        const nativeSummary=await summary.evaluate(el=>el.parentElement instanceof HTMLDetailsElement&&
          el.parentElement.firstElementChild===el&&!el.hasAttribute("role")&&!el.hasAttribute("aria-expanded"));
        expect(nativeSummary).toBe(true);
        // Chromium exposes the platform DisclosureTriangle; WebKit is checked
        // through native disclosure markup, computed name and real keyboard input.
        if(!chromiumAX)return {nativeOpen:open,nativeSummary,accessibleName:labels.history,chromiumExpanded:null};
        const {root}=await chromiumAX.send("DOM.getDocument");
        const selected=await chromiumAX.send("DOM.querySelector",{nodeId:root.nodeId,selector:summarySelector});
        const {node}=await chromiumAX.send("DOM.describeNode",{nodeId:selected.nodeId});
        const {nodes}=await chromiumAX.send("Accessibility.getPartialAXTree",{backendNodeId:node.backendNodeId,fetchRelatives:false});
        const ax=nodes.find(entry=>entry.backendDOMNodeId===node.backendNodeId);
        expect(ax?.ignored).toBe(false);
        expect(ax?.role?.value).toBe("DisclosureTriangle");
        expect(ax?.name?.value).toBe(labels.history);
        expect(ax?.properties?.find(p=>p.name==="focusable")?.value.value).toBe(true);
        const chromiumExpanded=ax?.properties?.find(p=>p.name==="expanded")?.value.value;
        expect(chromiumExpanded).toBe(open);
        return {nativeOpen:open,nativeSummary,accessibleName:labels.history,chromiumExpanded};
      };
      for(const input of ["label","center","keyboard"] as const){
        const before=requests;
        expect((await page.goto(scopedURL.href,{waitUntil:"domcontentloaded"}))?.status()).toBe(200);
        const shell=page.locator(".school-shell");
        await expect(shell).toHaveAttribute("data-platform",adapter);
        await expect(shell).toHaveAttribute("data-persona","guardian");
        await expect(active).toHaveText(labels.kinder);
        await expect(summary).toHaveText(labels.history);
        await expect(summary).toBeVisible();
        const selectedHref=await active.getAttribute("href");
        expect(selectedHref).toContain("/school/children");
        const caller=await shell.locator('a.more-back-link:visible').evaluateAll(nodes=>nodes.map(node=>node.getAttribute("href")));
        // Existing adapter can render a contextual Back or just the retained
        // selected Kinder root. Assert the observed caller contract stays put.
        expect(caller.every(href=>href?.includes("/school/children"))).toBe(true);
        await expect(detail).toHaveJSProperty("open",false);
        await expect(history).toHaveCount(0);
        const collapsed=await observeDisclosure(false);
        expect(requests).toBe(before);
        await summary.scrollIntoViewIfNeeded();
        const p=await summary.evaluate(el=>{
          const text=Array.from(el.childNodes).find(node=>node.nodeType===Node.TEXT_NODE&&node.textContent?.trim());
          if(!text)throw Error("Existing invoice history summary has no rendered label");
          const range=document.createRange();range.selectNodeContents(text);
          const center=(r:DOMRect)=>({x:r.x+r.width/2,y:r.y+r.height/2});
          const row=el.getBoundingClientRect(),label=center(range.getBoundingClientRect()),empty=center(row);
          const hit=(c:{x:number;y:number})=>el.contains(document.elementFromPoint(c.x,c.y));
          return {label,row:empty,height:row.height,width:row.width,labelHit:hit(label),rowHit:hit(empty),distinct:Math.abs(label.x-empty.x)>4};
        });
        expect(p).toMatchObject({labelHit:true,rowHit:true,distinct:true});
        await detail.evaluate(el=>{
          let n=0;const tracker=new MutationObserver(records=>{n+=records.length;});
          tracker.observe(el,{attributes:true,attributeFilter:["open"]});
          Reflect.set(el,"__qaInvoiceHistoryToggleCount",()=>n);
        });
        const response=page.waitForResponse(item=>item.request().method()==="GET"&&new URL(item.url()).pathname===statementEndpoint);
        if(input==="keyboard"){
          for(let index=0;index<48&&!await summary.evaluate(el=>document.activeElement===el);index++)await page.keyboard.press("Tab");
          await expect(summary).toBeFocused();
          await page.keyboard.press("Enter");
        }else{
          const {x,y}=p[input==="label"?"label":"row"];
          if(mobile)await page.touchscreen.tap(x,y);
          else await page.mouse.click(x,y);
        }
        const signed=await response;
        expect(signed.status()).toBe(200);
        const query=new URL(signed.url()).searchParams;
        expect(query.get("studentId")).toBe(target.studentId);
        expect(query.get("period")).toBe(schoolClock.month);
        expect(query.get("asOf")).toMatch(/^\d{4}-\d{2}-\d{2}$/);
        expect(query.get("cutoff")).toBeTruthy();
        const wire=(await signed.json()).data as {invoiceId?:string}[];
        expect(wire.some(row=>row.invoiceId===target.id)).toBe(true);
        expect(wire.some(row=>row.invoiceId===sibling.id)).toBe(false);
        await expect(detail).toHaveJSProperty("open",true);
        await expect(targetLink).toBeVisible();
        await expect(siblingLink).toHaveCount(0);
        if(input==="keyboard")await expect(summary).toBeFocused();
        await expect(page).toHaveURL(scopedURL.href);
        await expect(active).toHaveText(labels.kinder);
        expect(await shell.locator("a.more-back-link:visible").evaluateAll(nodes=>nodes.map(node=>node.getAttribute("href")))).toEqual(caller);
        expect(await detail.evaluate(el=>Reflect.get(el,"__qaInvoiceHistoryToggleCount")())).toBe(1);
        expect(requests).toBe(before+1);
        expect(writes).toEqual([]);
        await expect(active).toHaveAttribute("href",selectedHref!);
        const expanded=await observeDisclosure(true);
        samples.push({locale,input,height:p.height,width:p.width,labelAndCenterDistinct:p.distinct,
          oneToggle:true,authorizedSameInvoice:true,hiddenSibling:true,callerUnchanged:true,collapsed,expanded});
        if(input==="keyboard"){
          const path="qa-artifacts/ui-after/invoice-history-disclosure-"+adapter+"-"+locale+".png";
          const bytes=await summary.screenshot({path});
          captures.push({path,sha256:createHash("sha256").update(bytes).digest("hex")});
        }
      }
    }
    await chromiumAX?.detach();
    const after=invoiceDetail.parse((await fixtureApi(school,"/finance/invoices/"+target.id,actor)).payload.data);
    expect(after).toEqual(target);
    await writeFile("qa-artifacts/ui-manifests/invoice-history-disclosure-"+adapter+".json",JSON.stringify({
      caseId:"UI-T02-03",scope:"F15 Guardian web invoice HISTORY only",adapter,requests,writes,samples,captures,
    },null,2)+"\n");
    expect(samples).toHaveLength(6);
    for(const sample of samples){
      const height=(sample as {height:number}).height;
      expect(height).toBeGreaterThanOrEqual(adapter==="android"?56:52);
    }
  }finally{await school.close();}
});

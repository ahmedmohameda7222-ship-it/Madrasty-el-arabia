import assert from "node:assert/strict";
import { test } from "node:test";
import { invoiceDetail, invoicePreview, invoiceBatch, invoiceSummary } from "../../packages/contracts/src/finance/invoices";
import { receiptMutation } from "../../packages/contracts/src/finance/receipts";
import { enrollmentStop } from "../../packages/contracts/src/finance/stops";
import { setUpCalendar } from "../fixtures/calendar";
import { schoolClock as clock } from "../fixtures/clock";
import { schoolFixtures } from "../fixtures/school";
import { fixtureApi } from "../support/api";
import { fixtureEmail } from "../support/target";
import { guardianSchema } from "../../packages/contracts/src/school/families";
import { accountProfileSchema } from "../../packages/contracts/src/account-profile";

test("issued fees, payer privacy and checked receipts affect one child and preserve the sibling balance", async () => {
  const school = schoolFixtures();
  try {
    await school.seed();
    const admin = await school.bearer("admin", "admin");
    const { apple, ids } = await setUpCalendar(school, admin);
    const [finance, payer, nonpayer] = await Promise.all([
      school.bearer("finance", "admin"), school.bearer("guardian-ar", "guardian"), school.bearer("guardian-de", "guardian"),
    ]);
    const bank = { beneficiary: "Musterschule QA", iban: "DE89370400440532013000", revision: 0 };
    const existingBank = (await fixtureApi(school, "/finance/bank", { token: admin })).payload.data;
    if (existingBank.active === null) {
      const verify = { method: "POST" as const, token: admin, persona: "admin" as const };
      await fixtureApi(school, "/finance/bank/step-up", {
        ...verify, status: 401, body: { ...bank, currentPassword: school.password + "-wrong" },
      });
      const proof = await fixtureApi(school, "/finance/bank/step-up", {
        ...verify, status: 201, body: { ...bank, currentPassword: school.password },
      });
      const stepUpProof = proof.payload.data.stepUpProof;
      const change = { method: "PUT" as const, token: admin, persona: "admin" as const };
      await fixtureApi(school, "/finance/bank/step-up", {
        ...verify, token: payer, persona: "guardian", status: 403,
        body: { ...bank, currentPassword: school.password },
      });
      const anotherSession = await school.bearer("admin", "admin");
      await fixtureApi(school, "/finance/bank", {
        ...change, token: anotherSession, key: `${school.run}.bank-other-session`, status: 403,
        body: { ...bank, stepUpProof },
      });
      await fixtureApi(school, "/finance/bank", {
        ...change, key: `${school.run}.bank-altered-proposal`, status: 403,
        body: { ...bank, beneficiary: "Different synthetic beneficiary", stepUpProof },
      });
      await fixtureApi(school, "/finance/bank", {
        ...change, key: `${school.run}.initial-bank`, body: { ...bank, stepUpProof },
      });
    } else {
      assert.equal(existingBank.active.iban, bank.iban);
    }

    const send = async (path: string, name: string, body: unknown, method: "POST" | "PUT" = "POST", status = 201) =>
      (await fixtureApi(school, path, { method, token: finance, persona: "admin", key: `${school.run}.${name}`, body, status })).payload.data;
    const historicalStart=await school.seedHistoricalBillingStart();
    const historicalSettings=(await fixtureApi(school,"/finance/automatic-billing",{token:finance})).payload.data;
    assert.equal(historicalSettings.startMonth,historicalStart);
    const automatic=await send("/finance/automatic-billing","keep-historical-start",{enabled:true,startMonth:historicalStart,revision:historicalSettings.revision},"PUT",200);
    assert.equal(automatic.enabled,true);
    assert.equal(automatic.startMonth,historicalStart,"enabling billing must not silently change its historical start");
    assert.equal(typeof automatic.enabled,"boolean");
    assert.ok(Array.isArray(automatic.payerIssues),"finance must surface payer activation and notification eligibility issues");
    for(const entry of automatic.payerIssues){
      assert.equal(typeof entry.studentId,"string");
      assert.ok(["payer_missing","payer_unreachable"].includes(entry.reason));
    }
    await fixtureApi(school,"/finance/automatic-billing",{token:payer,status:403});
    const updated=await send("/finance/automatic-billing","automatic-settings",{enabled:false,startMonth:clock.nextMonth,revision:automatic.revision},"PUT",200);
    assert.equal(updated.enabled,false);
    assert.equal(updated.revision,automatic.revision+1);
    const tariffs = (await fixtureApi(school, "/finance/tariffs", {token:finance,persona:"admin"})).payload.data;
    const existingTariff = tariffs.find((row: {effectiveFromMonth:string})=>row.effectiveFromMonth===clock.month);
    if (existingTariff) {
      assert.equal(existingTariff.dueDay,25);
      assert.equal(existingTariff.lines.reduce((total: number, line: {amountMinor:number})=>total+line.amountMinor,0),3200);
    } else {
      await send("/finance/tariffs", "tariff", {
        effectiveFromMonth: clock.month, dueDay: 25, lines: [{ titleAr: "QA fee", titleDe: "QA fee", amountMinor: 3200 }],
      });
    }
    for (const child of [ids.ahmed, ids.omar]) {
      const path = `/finance/children/${child}/payer`;
      const profile = (await fixtureApi(school, path, { token: finance })).payload.data;
      const guardian = profile.choices.find((entry: { displayName: string }) => entry.displayName === "سلمى عبد الرحمن محمد");
      assert.ok(guardian?.id);
      await send(path, `payer-${child}`, { guardianId: guardian.id, effectiveFromMonth: clock.month, revision: 0 }, "PUT", 200);
    }
    const healthAfter=(await fixtureApi(school,"/finance/automatic-billing",{token:finance})).payload.data;
    assert.ok(!healthAfter.payerIssues.some((entry:{studentId:string})=>[ids.ahmed,ids.omar].includes(entry.studentId)),"confirmed synthetic payer must not be flagged");
    const selection = { kind: "monthly", period: clock.month, classId: apple.id, studentIds: [ids.ahmed, ids.omar] };
    const prepared = invoicePreview.parse(await send("/finance/invoice-previews", "monthly-preview", selection));
    const issue = {
      previewId: prepared.previewId, revision: prepared.revision,
    };
    const batch = invoiceBatch.parse(await send("/finance/invoice-batches", "monthly-issue", issue));
    assert.equal(batch.issuedIds.length, 2);
    assert.deepEqual(invoiceBatch.parse(await send("/finance/invoice-batches", "monthly-issue", issue)), batch);
    const invoices = await Promise.all(batch.issuedIds.map(async (id) => invoiceDetail.parse((await fixtureApi(school, `/finance/invoices/${id}`, { token: payer })).payload.data)));
    const ahmed = invoices.find((invoice) => invoice.studentId === ids.ahmed);
    const omar = invoices.find((invoice) => invoice.studentId === ids.omar);
    assert.ok(ahmed && omar);
    assert.equal(ahmed.totalMinor, 3200);
    assert.ok(ahmed.issueInstructions);
    assert.equal(ahmed.issueInstructions.iban, bank.iban);
    assert.match(ahmed.issueInstructions.reference, /MA-\d+/);
    await fixtureApi(school, `/finance/invoices/${ahmed.id}`, { token: nonpayer, status: 404 });
    for (const locale of ["de","ar"] as const) {
      const doc = await fixtureApi(school, `/finance/invoices/${ahmed.id}/pdf?locale=${locale}`, {token:payer,locale});
      assert.match(doc.response.headers.get("content-type")??"", /application\/pdf/);
      assert.match(doc.response.headers.get("cache-control")??"", /no-store/);
      const bytes=Buffer.from(await doc.response.arrayBuffer());
      assert.equal(bytes.subarray(0,8).toString(),"%PDF-1.4");
      assert.match(bytes.subarray(-20).toString(),/%%EOF/);
    }
    await fixtureApi(school, `/finance/invoices/${ahmed.id}/pdf`, {token:nonpayer,status:404});

    const receipt = receiptMutation.parse(await send("/finance/receipts", "single-receipt", {
      externalReceiptRef: `${school.run}-BANK-01`, method: "bank", receivedDate: clock.day, currency: "EUR",
      amountMinor: 3200, allocations:[{invoiceId:ahmed.id,invoiceRevision:ahmed.revision,amountMinor:3200}], verified: true,
    }));
    assert.equal(receipt.remainderMinor, 0);
    const paid = invoiceDetail.parse((await fixtureApi(school, `/finance/invoices/${ahmed.id}`, { token: payer })).payload.data);
    const sibling = invoiceDetail.parse((await fixtureApi(school, `/finance/invoices/${omar.id}`, { token: payer })).payload.data);
    assert.equal(paid.state, "paid");
    assert.equal(paid.balanceMinor, 0);
    assert.equal(sibling.state, "unpaid");
    assert.equal(sibling.balanceMinor, 3200);
    // Exercise the real projector against the disposable school and the actual
    // named payer's session. A posting alone does not prove notification delivery.
    assert.ok(process.env.SCHOOL_WORKER_SECRET);
    assert.equal(paid.receiptIds.length,1);
    // The exported receipt must enforce the same payer policy as the JSON resource.
    for(const locale of ["ar","de"] as const){
      const doc=await fixtureApi(school,`/finance/receipts/${paid.receiptIds[0]}/pdf?locale=${locale}`,{token:payer,persona:"guardian",locale});
      assert.match(doc.response.headers.get("content-type")??"",/application\/pdf/);
      assert.match(doc.response.headers.get("cache-control")??"",/no-store/);
      const bytes=Buffer.from(await doc.response.arrayBuffer());
      assert.equal(bytes.subarray(0,8).toString(),"%PDF-1.4");
      assert.match(bytes.subarray(-20).toString(),/%%EOF/);
    }
    await fixtureApi(school,`/finance/receipts/${paid.receiptIds[0]}/pdf`,{token:nonpayer,persona:"guardian",status:404});
    const financeNotices=async(token:string,template:string,targetId:string)=>{
      const rows=(await fixtureApi(school,"/notifications?limit=100",{token,persona:"guardian"})).payload.data;
      const matches:string[]=[];
      for(const row of rows.filter((n:{template:string})=>n.template===template)){
        const detail=(await fixtureApi(school,`/notifications/${row.id}`,{token,persona:"guardian"})).payload.data;
        if(detail.targets?.some((t:{id:string})=>t.id===targetId))matches.push(row.id);
      }
      return matches;
    };
    for(let i=0;i<24;i++){
      if((await financeNotices(payer,"invoice_issued",ahmed.id)).length&&
         (await financeNotices(payer,"payment_recorded",paid.receiptIds[0])).length)break;
      await fixtureApi(school,"/internal/dispatch",{method:"POST",token:process.env.SCHOOL_WORKER_SECRET});
    }
    const invoiceNotices=await financeNotices(payer,"invoice_issued",ahmed.id);
    const paymentNotices=await financeNotices(payer,"payment_recorded",paid.receiptIds[0]);
    assert.equal(invoiceNotices.length,1,"named payer receives exactly one invoice notice");
    assert.equal(paymentNotices.length,1,"named payer receives exactly one receipt notice");
    assert.equal((await financeNotices(nonpayer,"invoice_issued",ahmed.id)).length,0);
    assert.equal((await financeNotices(nonpayer,"payment_recorded",paid.receiptIds[0])).length,0);
    await fixtureApi(school,"/internal/dispatch",{method:"POST",token:process.env.SCHOOL_WORKER_SECRET});
    assert.deepEqual(await financeNotices(payer,"invoice_issued",ahmed.id),invoiceNotices);
    assert.deepEqual(await financeNotices(payer,"payment_recorded",paid.receiptIds[0]),paymentNotices);

    const exactPartial={externalReceiptRef:`${school.run}-BANK-02`,method:"bank",receivedDate:clock.day,currency:"EUR",amountMinor:1600,verified:true,
      allocations:[{invoiceId:omar.id,amountMinor:1600,invoiceRevision:sibling.revision}]};
    for(const [suffix,body] of [["unallocated",{...exactPartial,allocations:undefined}],["overpaid",{...exactPartial,amountMinor:4000}]] as const){
      await send("/finance/receipts",suffix,body,"POST",422);
    }
    const originalPayment = receiptMutation.parse(await send("/finance/receipts","exact-partial",exactPartial));
    assert.equal(originalPayment.state,"allocated");
    assert.equal(originalPayment.remainderMinor,0);
    // A real authorized correction can make a previously posted receipt unmatched.
    // This verifies the exceptional historical workflow, not ordinary posting.
    const payment = receiptMutation.parse(await send(`/finance/receipts/${originalPayment.id}/reversals`,"historical-exception",{
      revision:originalPayment.revision,kind:"unapply",allocationIds:originalPayment.items.map(x=>x.allocationId),reason:"Synthetic historical adjustment",
    }));
    assert.equal(payment.state,"needs_matching");
    assert.equal(payment.remainderMinor,1600);
    const restoredSibling=invoiceDetail.parse((await fixtureApi(school,`/finance/invoices/${omar.id}`,{token:payer})).payload.data);
    const {today: queueDate} = (await fixtureApi(school, "/school/work-queues", {token:admin,persona:"admin"})).payload.data;
    const matching = await fixtureApi(school, `/school/work-queues/settlement_review?asOf=${queueDate}`, {token:admin,persona:"admin"});
    assert.ok(matching.payload.data.items.some((entry: {target:{receiptId?: string}})=>entry.target.receiptId===payment.id));
    const allocated = receiptMutation.parse(await send(`/finance/receipts/${payment.id}/allocations`, "manual-allocation", {
      revision: payment.revision, lines: [{ invoiceId: omar.id, amountMinor: 1600, invoiceRevision: restoredSibling.revision }],
    }));
    assert.equal(allocated.remainderMinor, 0);
    const open=(await fixtureApi(school,`/finance/invoices?period=${clock.month}&state=open&limit=100`,{token:finance})).payload.data;
    assert.ok(open.some((row:{id:string;state:string})=>row.id===omar.id&&row.state==="partial"));
    assert.ok(!open.some((row:{id:string})=>row.id===ahmed.id));
    assert.ok(open.every((row:{state:string})=>row.state==="unpaid"||row.state==="partial"));
    const appliedPath=`/finance/invoices?period=${clock.month}&state=applied&limit=100`;
    const appliedRows=invoiceSummary.array().parse((await fixtureApi(school,appliedPath,{token:finance,persona:"admin"})).payload.data);
    assert.ok(appliedRows.some(row=>row.id===omar.id&&row.state==="partial"&&row.allocatedMinor===1600));
    assert.ok(appliedRows.some(row=>row.id===ahmed.id&&row.state==="paid"));
    assert.ok(appliedRows.every(row=>row.period===clock.month&&row.allocatedMinor>0));
    assert.deepEqual(invoiceSummary.array().parse((await fixtureApi(school,appliedPath,{token:admin,persona:"admin"})).payload.data),appliedRows);
    await fixtureApi(school,appliedPath,{token:payer,persona:"guardian",status:403});
    const payerSearch=encodeURIComponent(sibling.payerName);
    const byPayer=(await fixtureApi(school,`/finance/invoices?period=${clock.month}&state=open&q=${payerSearch}&limit=100`,{token:finance})).payload.data;
    assert.ok(byPayer.some((row:{id:string})=>row.id===omar.id),"staff can find open invoices using the named payer");
    const foreignSearch=(await fixtureApi(school,`/finance/invoices?period=${clock.month}&state=open&q=${payerSearch}&limit=100`,{token:nonpayer,persona:"guardian"})).payload.data;
    assert.ok(!foreignSearch.some((row:{id:string})=>row.id===omar.id),"payer search must not bypass invoice visibility");
    const related=(await fixtureApi(school,`/finance/invoices?state=open&payerInvoice=${ahmed.id}&limit=100`,{token:finance,persona:"admin"})).payload.data;
    assert.ok(related.some((row:{id:string})=>row.id===omar.id),"same named payer's sibling invoice must be available");
    assert.ok(!related.some((row:{id:string})=>row.id===ahmed.id),"settled invoice is not payable");
    await fixtureApi(school,`/finance/invoices?state=open&payerInvoice=${ahmed.id}`,{token:nonpayer,persona:"guardian",status:403});
    const partial = invoiceDetail.parse((await fixtureApi(school, `/finance/invoices/${omar.id}`, { token: payer })).payload.data);
    assert.equal(partial.state, "partial");
    assert.equal(partial.balanceMinor, 1600);
    const reversal = receiptMutation.parse(await send(`/finance/receipts/${payment.id}/reversals`, "reverse-allocation", {
      kind: "unapply", revision: allocated.revision, allocationIds: [allocated.items[0].allocationId],
      reason: "Synthetic adjustment",
    }));
    assert.equal(reversal.remainderMinor, 1600);
    const restored = invoiceDetail.parse((await fixtureApi(school, `/finance/invoices/${omar.id}`, { token: payer })).payload.data);
    assert.equal(restored.balanceMinor, 3200);

    const overviewBefore=(await fixtureApi(school,"/finance/overview",{token:finance})).payload.data;
    assert.equal(overviewBefore.month,clock.month);
    assert.equal(overviewBefore.months.length,6);
    await fixtureApi(school,"/finance/overview",{token:payer,status:403});
    const cashBefore=(await fixtureApi(school,"/finance/cashbook",{token:finance})).payload.data;
    const donation={date:clock.day,kind:"donation",amountMinor:5000,description:"Synthetic donation"};
    const movement=await send("/finance/cashbook","donation",donation);
    assert.deepEqual(await send("/finance/cashbook","donation",donation),movement);
    const expenseInput={date:clock.day,kind:"expense",amountMinor:1000,description:"Synthetic stationery"};
    const expense=await send("/finance/cashbook","expense",expenseInput);
    await send("/finance/cashbook","bank-deposit",{date:clock.day,kind:"bank_deposit",amountMinor:1500,description:"Synthetic deposit"});
    const combined=receiptMutation.parse(await send("/finance/receipts","combined-cash",{externalReceiptRef:`${school.run}-CASH-01`,method:"cash",receivedDate:clock.day,currency:"EUR",amountMinor:100,verified:true,allocations:[{invoiceId:omar.id,amountMinor:100,invoiceRevision:restored.revision}]}));
    assert.equal(combined.state,"allocated");
    assert.equal(combined.items.length,1);
    await send(`/finance/receipts/${combined.id}/reversals`,"void-combined-cash",{kind:"void_receipt",revision:combined.revision,reason:"Synthetic cash correction"});
    const cashAfter=(await fixtureApi(school,"/finance/cashbook",{token:finance})).payload.data;
    assert.equal(cashAfter.balanceMinor-cashBefore.balanceMinor,2500);
    assert.equal(cashAfter.expenseMinor-cashBefore.expenseMinor,1000);
    assert.equal(cashAfter.depositsMinor-cashBefore.depositsMinor,1500);
    await fixtureApi(school,"/finance/cashbook",{token:payer,status:403});
    const correctionInput={movementId:expense.id,reason:"Synthetic expense correction"};
    await fixtureApi(school,"/finance/cashbook/reversals",{method:"POST",token:payer,persona:"guardian",key:school.run+".forbidden-correction",body:correctionInput,status:403});
    const correction=await send("/finance/cashbook/reversals","correct-expense",correctionInput);
    assert.deepEqual(await send("/finance/cashbook/reversals","correct-expense",correctionInput),correction);
    await fixtureApi(school,"/finance/cashbook/reversals",{method:"POST",token:finance,persona:"admin",key:school.run+".duplicate-correction",body:correctionInput,status:409});
    const correctedBook=(await fixtureApi(school,"/finance/cashbook",{token:finance})).payload.data;
    assert.equal(correctedBook.balanceMinor,cashAfter.balanceMinor+1000);
    assert.equal(correctedBook.correctionsMinor,cashAfter.correctionsMinor-1000);
    const original=correctedBook.entries.find((row:{id:string})=>row.id===expense.id);
    assert.ok(original,"the original cash movement must remain in the journal");
    assert.equal(original.canReverse,false);
    const reversedMovement=correctedBook.entries.find((row:{id:string})=>row.id===correction.id);
    assert.equal(reversedMovement.reversalOf,expense.id);
    assert.equal(reversedMovement.signedMinor,1000);
    const cashExport=await fixtureApi(school,`/finance/cashbook/export?month=${clock.month}`,{token:finance,persona:"admin"});
    assert.match(cashExport.response.headers.get("content-type")??"",/text\/csv/);
    const csv=await cashExport.response.text();
    assert.ok(csv.includes(correction.id)&&csv.includes(expense.id),"export must preserve correction and original identifiers");
    await fixtureApi(school,`/finance/cashbook/export?month=${clock.month}`,{token:payer,persona:"guardian",status:403});
    const cashPdf=await fixtureApi(school,`/finance/cashbook/pdf?month=${clock.month}&locale=de`,{token:finance,persona:"admin"});
    assert.match(cashPdf.response.headers.get("content-type")??"",/application\/pdf/);
    assert.match(cashPdf.response.headers.get("cache-control")??"",/no-store/);
    const cashPdfBytes=Buffer.from(await cashPdf.response.arrayBuffer());
    assert.equal(cashPdfBytes.subarray(0,8).toString(),"%PDF-1.4");
    assert.match(cashPdfBytes.subarray(-20).toString(),/%%EOF/);
    await fixtureApi(school,`/finance/cashbook/pdf?month=${clock.month}`,{token:payer,persona:"guardian",status:403});
    // Restore the same net cash balance for the subsequent family payment assertions.
    await send("/finance/cashbook","replacement-expense",{...expenseInput,description:"Synthetic replacement expense"});

    // The current month remains payable even when a pause is declared.
    const currentBeforePause=invoiceDetail.parse((await fixtureApi(school,`/finance/invoices/${omar.id}`,{token:payer})).payload.data);
    await fixtureApi(school, "/enrollment-stops", {
      method:"POST",token:payer,persona:"guardian",key:`${school.run}.pause-future-month`,status:422,
      body:{studentId:ids.omar,lastAttendanceMonth:clock.nextMonth,duration:"one_month",reason:"Synthetic future pause"},
    });
    await fixtureApi(school, "/enrollment-stops", {
      method:"POST",token:payer,persona:"guardian",key:`${school.run}.pause-indefinite`,status:422,
      body:{studentId:ids.omar,lastAttendanceMonth:clock.month,duration:"indefinite",reason:"Synthetic indefinite pause"},
    });
    const futurePausePreview=invoicePreview.parse(await send("/finance/invoice-previews","pause-preissued-monthly-preview",{
      ...selection,studentIds:[ids.omar],period:clock.nextMonth,
    }));
    const futurePauseBatch=invoiceBatch.parse(await send("/finance/invoice-batches","pause-preissued-monthly",{
      previewId:futurePausePreview.previewId,revision:futurePausePreview.revision,
    }));
    assert.equal(futurePauseBatch.issuedIds.length,1);
    const preissued=futurePauseBatch.issuedIds[0];
    assert.equal(await school.probeFutureInvoiceReminders(preissued),"ok","real future-invoice reminder function must not raise SQLSTATE 42702");
    for(let i=0;i<24;i++){
      if((await financeNotices(payer,"invoice_issued",preissued)).length)break;
      await fixtureApi(school,"/internal/dispatch",{method:"POST",token:process.env.SCHOOL_WORKER_SECRET});
    }
    assert.equal((await financeNotices(payer,"invoice_issued",preissued)).length,1,"future invoice must project exactly once before enrollment pause");
    assert.equal((await financeNotices(nonpayer,"invoice_issued",preissued)).length,0,"future invoice notice is payer-only");

    const stop = enrollmentStop.parse((await fixtureApi(school, "/enrollment-stops", {
      method: "POST", token: payer, persona: "guardian", key: `${school.run}.pause-omar`, status: [200, 201],
      body: { studentId: ids.omar, lastAttendanceMonth: clock.month, duration: "one_month", reason: "Synthetic school break" },
    })).payload.data);
    assert.equal(stop.startMonth, clock.nextMonth);
    assert.equal(stop.state, "approved");
    for(let i=0;i<24;i++){
      if((await financeNotices(payer,"fee_stop_changed",stop.id)).length)break;
      await fixtureApi(school,"/internal/dispatch",{method:"POST",token:process.env.SCHOOL_WORKER_SECRET});
    }
    const stopNotices=await financeNotices(payer,"fee_stop_changed",stop.id);
    assert.equal(stopNotices.length,1,"approved stop notifies the actual requester");
    assert.equal((await financeNotices(nonpayer,"fee_stop_changed",stop.id)).length,0,"other linked guardian is not the requester");
    const repeatedStop=enrollmentStop.parse((await fixtureApi(school,"/enrollment-stops",{
      method:"POST",token:payer,persona:"guardian",key:`${school.run}.pause-omar`,status:[200,201],
      body:{studentId:ids.omar,lastAttendanceMonth:clock.month,duration:"one_month",reason:"Synthetic school break"}
    })).payload.data);
    assert.equal(repeatedStop.id,stop.id);
    await fixtureApi(school,"/internal/dispatch",{method:"POST",token:process.env.SCHOOL_WORKER_SECRET});
    assert.deepEqual(await financeNotices(payer,"fee_stop_changed",stop.id),stopNotices);

    assert.equal(stop.canDecide, false);
    const currentAfterPause=invoiceDetail.parse((await fixtureApi(school,`/finance/invoices/${omar.id}`,{token:payer})).payload.data);
    assert.equal(currentAfterPause.state,currentBeforePause.state,"pause does not change the current month");
    assert.equal(currentAfterPause.balanceMinor,currentBeforePause.balanceMinor);
    assert.equal(currentAfterPause.revision,currentBeforePause.revision);
    const cancelledFuture=invoiceDetail.parse((await fixtureApi(school,`/finance/invoices/${preissued}`,{token:finance})).payload.data);
    assert.equal(cancelledFuture.state,"cancelled","an unpaid preissued monthly invoice is cancelled without review");
    assert.equal(cancelledFuture.balanceMinor,0);

    assert.equal(stop.endMonthExclusive, clock.nextMonth === "9999-12" ? null : (() => {
      const d = new Date(clock.nextMonth + "-01T00:00:00Z");
      d.setUTCMonth(d.getUTCMonth()+1); return d.toISOString().slice(0,7);
    })());
    const resolved = await fixtureApi(school, `/school/work-queues/noncontinuation_requests?asOf=${queueDate}`, {token:admin,persona:"admin"});
    assert.ok(!resolved.payload.data.items.some((entry: {target:{requestId?: string}})=>entry.target.requestId===stop.id));
    await fixtureApi(school, `/school/work-queues/noncontinuation_requests?asOf=${queueDate}`, {token:payer,persona:"guardian",status:404});
    const nextMonth = invoicePreview.parse(await send("/finance/invoice-previews", "next-month-preview", {
      ...selection, period: clock.nextMonth,
    }));
    const pausedRow=nextMonth.rows.find((row)=>row.studentId===ids.omar);
    assert.ok(pausedRow?.outcome==="stopped"||(pausedRow?.outcome==="existing"&&pausedRow.existingId===preissued),
      "a paused student cannot receive another monthly invoice, including after a prior invoice was cancelled");
    assert.equal(nextMonth.rows.find((row) => row.studentId === ids.ahmed)?.outcome, "ready");
    // Broad class review must retain an approved paused pupil even after the
    // historical enrollment was truncated. Prior-issued/cancelled invoices
    // still take the existing outcome and cannot be reissued.
    const broadPaused=invoicePreview.parse(await send("/finance/invoice-previews","next-month-broad-a",{
      kind:"monthly",period:clock.nextMonth,classId:apple.id,
    }));
    assert.equal(broadPaused.rows.find(row=>row.studentId===ids.omar)?.outcome,"existing");
    assert.equal(broadPaused.rows.find(row=>row.studentId===ids.omar)?.existingId,preissued);
    assert.equal(broadPaused.rows.find(row=>row.studentId===ids.ahmed)?.outcome,"ready");
    const broadSchool=invoicePreview.parse(await send("/finance/invoice-previews","next-month-broad-school",{kind:"monthly",period:clock.nextMonth}));
    assert.equal(broadSchool.rows.find(row=>row.studentId===ids.omar)?.existingId,preissued);
    const futureBatch=invoiceBatch.parse(await send("/finance/invoice-batches","future-issue",{previewId:nextMonth.previewId,revision:nextMonth.revision}));
    assert.equal(futureBatch.issuedIds.length,1);
    const future=invoiceDetail.parse((await fixtureApi(school,`/finance/invoices/${futureBatch.issuedIds[0]}`,{token:payer})).payload.data);
    const freshOmar=invoiceDetail.parse((await fixtureApi(school,`/finance/invoices/${omar.id}`,{token:payer})).payload.data);
    const familyInput={externalReceiptRef:`${school.run}-CASH-FAMILY`,method:"cash",receivedDate:clock.day,currency:"EUR",amountMinor:200,verified:true,allocations:[
      {invoiceId:future.id,invoiceRevision:future.revision,amountMinor:100},{invoiceId:freshOmar.id,invoiceRevision:freshOmar.revision,amountMinor:100}
    ]};
    const family=receiptMutation.parse(await send("/finance/receipts","family-cash",familyInput));
    assert.equal(family.items.length,2);
    assert.equal(family.remainderMinor,0);
    assert.deepEqual(await send("/finance/receipts","family-cash",familyInput),family);
    const familyBook=(await fixtureApi(school,"/finance/cashbook",{token:finance})).payload.data;
    assert.equal(familyBook.balanceMinor-cashAfter.balanceMinor,200);
    await send(`/finance/receipts/${family.id}/reversals`,"void-family",{kind:"void_receipt",revision:family.revision,reason:"Synthetic family payment correction"});

    const otherProfile=(await fixtureApi(school,`/finance/children/${ids.other}/payer`,{token:finance})).payload.data;
    const otherPayer=otherProfile.choices.find((g:{activeAccount:boolean})=>g.activeAccount);
    assert.ok(otherPayer);
    if(!otherProfile.designations.some((d:{effectiveFromMonth:string})=>d.effectiveFromMonth===clock.month)){
      await send(`/finance/children/${ids.other}/payer`,"other-payer",{guardianId:otherPayer.id,effectiveFromMonth:clock.month,revision:otherProfile.revision},"PUT",200);
    }
    const config=(await fixtureApi(school,"/finance/automatic-billing",{token:finance})).payload.data;
    const scheduled=await send("/finance/automatic-billing","set-auto-schedule",{enabled:false,startMonth:clock.month,issueDay:20,issueTime:"09:00",revision:config.revision},"PUT",200);
    assert.equal(scheduled.issueDay,20);
    assert.equal(scheduled.issueTime,"09:00");
    assert.equal(scheduled.nextIssueAt,null);
    const preserved=await send("/finance/automatic-billing","preserve-auto-schedule",{enabled:false,startMonth:clock.month,revision:scheduled.revision},"PUT",200);
    assert.equal(preserved.issueDay,20);
    assert.equal(preserved.issueTime,"09:00");
    assert.ok(process.env.SCHOOL_WORKER_SECRET);
    const worker=async()=>(await fixtureApi(school,"/internal/dispatch",{method:"POST",token:process.env.SCHOOL_WORKER_SECRET})).payload.data.automaticBilling.issued;
    const otherInvoices=async(period:string)=>(await fixtureApi(school,"/finance/invoices?studentId="+ids.other+"&period="+period,{token:finance})).payload.data;
    const previousIds=(await otherInvoices(historicalStart)).map((row:{id:string})=>row.id);
    assert.equal((await otherInvoices(clock.month)).filter((row:{kind:string})=>row.kind==="monthly").length,0);
    assert.equal(await worker(),0,"disabled automatic billing must not issue");
    const futureStart=await send("/finance/automatic-billing","future-auto-start",{enabled:true,startMonth:clock.nextMonth,revision:preserved.revision},"PUT",200);
    assert.equal(await worker(),0,"future start month must not issue");
    assert.equal((await otherInvoices(clock.month)).filter((row:{kind:string})=>row.kind==="monthly").length,0);
    const enabled=await send("/finance/automatic-billing","enable-auto",{enabled:true,startMonth:clock.month,issueDay:1,issueTime:"00:00",revision:futureStart.revision},"PUT",200);
    assert.equal(enabled.issueDay,1);
    assert.equal(enabled.issueTime,"00:00");
    assert.ok(enabled.nextIssueAt);
    try {
      assert.ok(process.env.SCHOOL_WORKER_SECRET);
      const dispatch=await fixtureApi(school,"/internal/dispatch",{method:"POST",token:process.env.SCHOOL_WORKER_SECRET});
      assert.ok(dispatch.payload.data.automaticBilling.issued>=1,"eligible current month invoice is issued after the cutoff");
      const first=(await fixtureApi(school,`/finance/invoices?studentId=${ids.other}&period=${clock.month}`,{token:finance})).payload.data;
      assert.equal(first.filter((row:{kind:string})=>row.kind==="monthly").length,1);
      const samePayer=(await fixtureApi(school,`/finance/invoices?state=open&payerInvoice=${omar.id}&limit=100`,{token:finance,persona:"admin"})).payload.data;
      assert.ok(samePayer.some((row:{id:string})=>row.id===omar.id));
      assert.ok(!samePayer.some((row:{id:string})=>row.id===first[0].id),"unrelated payer must not appear in the scoped selection");
      const unrelated=invoiceDetail.parse((await fixtureApi(school,`/finance/invoices/${first[0].id}`,{token:finance})).payload.data);
      const own=invoiceDetail.parse((await fixtureApi(school,`/finance/invoices/${omar.id}`,{token:finance})).payload.data);
      const beforeMixed=(await fixtureApi(school,"/finance/cashbook",{token:finance})).payload.data;
      await fixtureApi(school,"/finance/receipts",{token:finance,persona:"admin",method:"POST",key:school.run+".mixed-payer",status:422,body:{
        externalReceiptRef:school.run+"-MIXED",method:"cash",receivedDate:clock.day,currency:"EUR",amountMinor:200,verified:true,allocations:[
          {invoiceId:own.id,invoiceRevision:own.revision,amountMinor:100},
          {invoiceId:unrelated.id,invoiceRevision:unrelated.revision,amountMinor:100}
        ]
      }});
      const afterMixed=(await fixtureApi(school,"/finance/cashbook",{token:finance})).payload.data;
      assert.equal(afterMixed.balanceMinor,beforeMixed.balanceMinor,"invalid mixed-payer payment rolls back atomically");
      assert.equal((await fixtureApi(school,`/finance/invoices/${own.id}`,{token:finance})).payload.data.balanceMinor,own.balanceMinor);
      assert.equal((await fixtureApi(school,`/finance/invoices/${unrelated.id}`,{token:finance})).payload.data.balanceMinor,unrelated.balanceMinor);

      assert.equal(await worker(),0,"repeated automatic dispatch must not issue another invoice");
      assert.deepEqual((await otherInvoices(historicalStart)).map((row:{id:string})=>row.id),previousIds,"worker must not replay earlier months");
      const again=(await fixtureApi(school,`/finance/invoices?studentId=${ids.other}&period=${clock.month}`,{token:finance})).payload.data;
      assert.deepEqual(again.map((row:{id:string})=>row.id),first.map((row:{id:string})=>row.id));
      await fixtureApi(school,"/finance/automatic-billing",{token:payer,status:403});
    } finally {
      await send("/finance/automatic-billing","restore-auto",{enabled:true,startMonth:clock.nextMonth,issueDay:config.issueDay,issueTime:config.issueTime,revision:enabled.revision},"PUT",200);
    }
    const historical = invoiceDetail.parse((await fixtureApi(school, `/finance/invoices/${omar.id}`, { token: payer })).payload.data);
    assert.equal(historical.balanceMinor, 3200);
    // Cancellation and explicit replacement retain the original document and never reissue automatically.
    const originalInvoice=invoiceDetail.parse((await fixtureApi(school,`/finance/invoices/${future.id}`,{token:finance})).payload.data);
    const correctionPath=`/finance/invoices/${originalInvoice.id}/corrections`;
    const cancellation={kind:"cancel",revision:originalInvoice.revision,reason:"Synthetic billing correction"};
    await fixtureApi(school,correctionPath,{token:payer,persona:"guardian",method:"POST",key:school.run+".forbidden-cancel",body:cancellation,status:403});
    const cancelled=await send(correctionPath,"cancel-invoice",cancellation);
    assert.deepEqual(await send(correctionPath,"cancel-invoice",cancellation),cancelled);
    const old=invoiceDetail.parse((await fixtureApi(school,`/finance/invoices/${originalInvoice.id}`,{token:payer})).payload.data);
    assert.equal(old.state,"cancelled");
    assert.equal(old.balanceMinor,0);
    const replacement=await send(correctionPath,"replace-invoice",{kind:"reissue",revision:old.revision});
    assert.notEqual(replacement.id,old.id);
    const current=invoiceDetail.parse((await fixtureApi(school,`/finance/invoices/${replacement.id}`,{token:payer})).payload.data);
    assert.equal(current.totalMinor,originalInvoice.totalMinor);
    assert.equal(current.state,"unpaid");
    assert.equal(current.period,originalInvoice.period);
    await fixtureApi(school,correctionPath,{token:finance,persona:"admin",method:"POST",key:school.run+".duplicate-reissue",body:{kind:"reissue",revision:old.revision},status:409});
    const oldAgain=invoiceDetail.parse((await fixtureApi(school,`/finance/invoices/${originalInvoice.id}`,{token:payer})).payload.data);
    assert.equal(oldAgain.state,"cancelled");
    const paidReplacement=receiptMutation.parse(await send("/finance/receipts","replacement-payment",{
      externalReceiptRef:school.run+"-REPLACEMENT-CASH",method:"cash",receivedDate:clock.day,currency:current.currency,
      amountMinor:current.totalMinor,verified:true,allocations:[{invoiceId:current.id,invoiceRevision:current.revision,amountMinor:current.totalMinor}]
    }));
    const payerHistory=async(state:"history"|"open")=>{
      const rows:ReturnType<typeof invoiceSummary.parse>[]=[];const seen=new Set<string>();let cursor:string|undefined;
      do{const result=await fixtureApi(school,`/finance/invoices?limit=1&studentId=${current.studentId}&state=${state}${cursor?"&cursor="+encodeURIComponent(cursor):""}`,{token:payer});
        rows.push(...invoiceSummary.array().parse(result.payload.data));cursor=result.payload.meta?.nextCursor;if(cursor){assert.ok(!seen.has(cursor));seen.add(cursor);}}
      while(cursor);assert.equal(new Set(rows.map(row=>row.id)).size,rows.length);return rows;
    };
    const closedRows=await payerHistory("history"),openRows=await payerHistory("open");
    assert.ok(closedRows.some(row=>row.id===old.id&&row.state==="cancelled"));
    assert.ok(closedRows.some(row=>row.id===current.id&&row.state==="paid"));
    assert.ok(closedRows.every(row=>row.studentId===current.studentId&&["paid","cancelled"].includes(row.state)));
    assert.ok(openRows.every(row=>row.balanceMinor>0&&["unpaid","partial"].includes(row.state)));
    assert.ok(!openRows.some(row=>row.id===old.id||row.id===current.id));
    await fixtureApi(school,"/finance/invoices?state=history",{token:finance,status:403});
    assert.ok(!invoiceSummary.array().parse((await fixtureApi(school,`/finance/invoices?state=history&studentId=${current.studentId}`,{token:nonpayer})).payload.data).some(row=>row.id===old.id||row.id===current.id));
    const cashBeforeRefund=(await fixtureApi(school,"/finance/cashbook",{token:finance})).payload.data;
    const refundPath=`/finance/receipts/${paidReplacement.id}/refunds`;
    const refundInput={revision:paidReplacement.revision,allocationId:paidReplacement.items[0].allocationId,amountMinor:100,
      refundedDate:clock.day,externalRefundRef:school.run+"-REFUND-1",reason:"Synthetic partial cash refund",verified:true};
    await fixtureApi(school,refundPath,{token:payer,persona:"guardian",method:"POST",key:school.run+".forbidden-refund",body:refundInput,status:403});
    const refund=await send(refundPath,"partial-refund",refundInput);
    assert.deepEqual(await send(refundPath,"partial-refund",refundInput),refund);
    const afterRefund=invoiceDetail.parse((await fixtureApi(school,`/finance/invoices/${current.id}`,{token:payer})).payload.data);
    assert.equal(afterRefund.balanceMinor,100);
    assert.equal(afterRefund.allocatedMinor,current.totalMinor-100);
    assert.ok((await payerHistory("open")).some(row=>row.id===current.id&&row.state==="partial"&&row.balanceMinor===100));
    assert.ok(!(await payerHistory("history")).some(row=>row.id===current.id));
    const cashAfterRefund=(await fixtureApi(school,"/finance/cashbook",{token:finance})).payload.data;
    assert.equal(cashAfterRefund.balanceMinor,cashBeforeRefund.balanceMinor-100);
    assert.ok(cashAfterRefund.entries.some((entry:{id:string;receiptId:string;signedMinor:number;kind:string})=>
      entry.id===refund.id&&entry.receiptId===paidReplacement.id&&entry.signedMinor===-100&&entry.kind==="refund"));
    const receiptAfter=(await fixtureApi(school,`/finance/receipts/${paidReplacement.id}`,{token:finance})).payload.data;
    assert.equal(receiptAfter.activeMinor,current.totalMinor-100);
    assert.equal(receiptAfter.remainderMinor,0);
    const combinedLedger=(await fixtureApi(school,`/finance/ledger?month=${clock.month}&limit=100`,{token:finance})).payload.data;
    assert.ok(combinedLedger.some((entry:{id:string;channel:string})=>entry.id===refund.id&&entry.channel==="cash"));
    assert.ok(combinedLedger.some((entry:{channel:string;kind:string})=>entry.channel==="bank"&&entry.kind==="fee"));
    assert.ok(combinedLedger.some((entry:{channel:string;kind:string})=>entry.channel==="transfer"&&entry.kind==="bank_deposit"));
    // Account views must include each transfer once and preserve the global
    // cursor order (even when cash/bank and transfer rows interleave).
    for (const account of ["cash","bank"] as const) {
      const accountRows:string[]=[];
      let accountCursor:string|undefined;
      do {
        const page=await fixtureApi(school,`/finance/ledger?month=${clock.month}&channel=${account}_account&limit=2${accountCursor?"&cursor="+encodeURIComponent(accountCursor):""}`,{token:finance});
        for(const row of page.payload.data as {id:string;channel:string}[]){
          assert.ok(row.channel===account||row.channel==="transfer");accountRows.push(row.id);
        }
        accountCursor=page.payload.meta?.nextCursor;
      } while(accountCursor);
      assert.deepEqual(accountRows,combinedLedger.filter((row:{channel:string})=>row.channel===account||row.channel==="transfer").map((row:{id:string})=>row.id));
      assert.equal(new Set(accountRows).size,accountRows.length);
      await fixtureApi(school,`/finance/ledger?month=${clock.month}&channel=${account}_account`,{token:payer,persona:"guardian",status:403});
    }
    // Independent signed ledger oracle: walk every page, convert a transfer to
    // its bank-side direction once. No fabricated opening/closing bank balance.
    let cursor:string|undefined;
    const bankMovements:number[]=[];
    do {
      const ledgerPage=await fixtureApi(school,`/finance/ledger?month=${clock.month}&limit=2${cursor?"&cursor="+encodeURIComponent(cursor):""}`,{token:finance});
      for(const row of ledgerPage.payload.data as {channel:string;currency:string;signedMinor:number}[]) {
        if(row.currency===cashAfterRefund.currency&&row.channel!=="cash")bankMovements.push(row.channel==="transfer"?-row.signedMinor:row.signedMinor);
      }
      cursor=ledgerPage.payload.meta?.nextCursor;
    } while(cursor);
    assert.ok(bankMovements.some(n=>n>0));
    const bankIn=bankMovements.filter(n=>n>0).reduce((a,b)=>a+b,0);
    const bankOut=bankMovements.filter(n=>n<0).reduce((sum,n)=>sum+Math.abs(n),0);
    assert.deepEqual(cashAfterRefund.recordedBank,{inflowMinor:bankIn,outflowMinor:bankOut,netMinor:bankIn-bankOut});
    // Explicit, signed statement declaration binds only the single known bank version,
    // current month/end date and exact recorded bank ledger. This never posts money.
    const statement=cashAfterRefund.bankReconciliation;
    assert.ok(statement?.current,"isolated first bank version is attributable");
    const statementScope=statement.current;
    assert.equal(statementScope.recordedNetMinor,bankIn-bankOut);
    const declare={month:clock.month,bankVersionId:statementScope.bankVersionId,expectedRevision:statementScope.revision,
      ledgerFingerprint:statementScope.ledgerFingerprint,periodEnd:statementScope.periodEnd,openingMinor:10000,
      closingMinor:10000+statementScope.recordedNetMinor,statementReference:"Synthetic statement 01",attested:true};
    const declarationPath="/finance/cashbook/bank-reconciliation";
    await fixtureApi(school,declarationPath,{method:"POST",token:payer,persona:"guardian",key:`${school.run}.statement-guardian`,body:declare,status:403});
    await fixtureApi(school,declarationPath,{method:"POST",token:finance,persona:"admin",key:`${school.run}.statement-unattested`,body:{...declare,attested:false},status:422});
    await fixtureApi(school,declarationPath,{method:"POST",token:finance,persona:"admin",key:`${school.run}.statement-stale`,body:{...declare,ledgerFingerprint:"0".repeat(64)},status:409});
    const declared=await send(declarationPath,"statement-declare",declare);
    assert.equal((await send(declarationPath,"statement-declare",declare)).id,declared.id,"exact replay returns the immutable declaration");
    await fixtureApi(school,declarationPath,{method:"POST",token:finance,persona:"admin",key:`${school.run}.statement-stale-revision`,body:declare,status:409});
    const declaredBook=(await fixtureApi(school,`/finance/cashbook?month=${clock.month}`,{token:finance})).payload.data;
    assert.deepEqual(declaredBook.recordedBank,cashAfterRefund.recordedBank);
    assert.equal(declaredBook.balanceMinor,cashAfterRefund.balanceMinor);
    assert.equal(declaredBook.bankReconciliation.latest.id,declared.id);
    assert.equal(declaredBook.bankReconciliation.latest.varianceMinor,0);
    const changedDeclaration=await send(declarationPath,"statement-correction",{...declare,expectedRevision:statementScope.revision+1,closingMinor:declare.closingMinor+100,statementReference:"Synthetic statement corrected"});
    const correctedStatementBook=(await fixtureApi(school,`/finance/cashbook?month=${clock.month}`,{token:finance})).payload.data;
    assert.equal(correctedStatementBook.bankReconciliation.latest.id,changedDeclaration.id);
    assert.notEqual(changedDeclaration.id,declared.id);assert.equal(correctedStatementBook.bankReconciliation.latest.varianceMinor,100);
    assert.equal(correctedStatementBook.bankReconciliation.current.revision,statementScope.revision+2);
    assert.deepEqual(correctedStatementBook.recordedBank,cashAfterRefund.recordedBank);
    await fixtureApi(school,`/finance/cashbook?month=${clock.month}`,{token:payer,persona:"guardian",status:403});
    const searched=(await fixtureApi(school,`/finance/ledger?month=${clock.month}&q=Synthetic%20donation&channel=cash`,{token:finance})).payload.data;
    assert.ok(searched.some((entry:{id:string})=>entry.id===movement.id));
    await fixtureApi(school,`/finance/ledger?month=${clock.month}`,{token:payer,persona:"guardian",status:403});

    const ownAfter=(await fixtureApi(school,`/finance/receipts/${afterRefund.receiptIds[0]}`,{token:payer})).payload.data;
    assert.equal(ownAfter.amountMinor,current.totalMinor);
    assert.equal(ownAfter.refunds[0].amountMinor,100);
    for(let i=0;i<24;i++){
      if((await financeNotices(payer,"payment_reversed",afterRefund.receiptIds[0])).length)break;
      await fixtureApi(school,"/internal/dispatch",{method:"POST",token:process.env.SCHOOL_WORKER_SECRET});
    }
    const refundNotices=await financeNotices(payer,"payment_reversed",afterRefund.receiptIds[0]);
    assert.equal(refundNotices.length,1,"refund reversal projects to the authorized payer receipt");
    assert.equal((await financeNotices(nonpayer,"payment_reversed",afterRefund.receiptIds[0])).length,0);
    await fixtureApi(school,"/internal/dispatch",{method:"POST",token:process.env.SCHOOL_WORKER_SECRET});
    assert.deepEqual(await financeNotices(payer,"payment_reversed",afterRefund.receiptIds[0]),refundNotices);

    await fixtureApi(school,refundPath,{token:finance,persona:"admin",method:"POST",key:school.run+".stale-refund",body:refundInput,status:409});

    // New family-first custom monthly acceptance: create an actual active
    // student, without enrollment, linked to two existing synthetic guardians.
    // The existing finance configuration and bank proof above remain in force.
    // The policy suite intentionally revokes dual-role's old Ahmed link.
    // Identify each actual synthetic guardian by their fixture mailbox, not by
    // eligibility for a different student. Create fresh approved links below.
    const actualPayer=await school.bearer("guardian-other","guardian");
    const linkedNonpayer=await school.bearer("dual-role","guardian");
    const guardianByPrincipal=async(principal:"guardian-other"|"dual-role",token:string)=>{
      const own=accountProfileSchema.parse((await fixtureApi(school,"/account/profile",{token,persona:"guardian"})).payload.data);
      assert.ok(own.guardian&&own.displayName,`active guardian profile: ${principal}`);
      const candidates=guardianSchema.array().parse((await fixtureApi(school,
        "/school/guardians?query="+encodeURIComponent(own.displayName),{token:admin,persona:"admin"})).payload.data);
      const matches=candidates.filter(g=>g.contactEmail===fixtureEmail(school.run,principal)&&g.linkedAccount);
      assert.equal(matches.length,1,`unique linked fixture guardian: ${principal}`);
      return matches[0];
    };
    const named=await guardianByPrincipal("guardian-other",actualPayer);
    const linked=await guardianByPrincipal("dual-role",linkedNonpayer);
    assert.notEqual(named.id,linked.id);
    const customFamily=(await fixtureApi(school,"/school/families",{
      token:admin,persona:"admin",method:"POST",status:201,key:school.run+".custom-family",
      body:{displayName:"QA Custom Monthly "+school.run,situation:"separated",
        guardians:[{existingId:named.id,displayName:named.displayName,contactEmail:null,contactPhone:null,correspondenceLocale:"de"},
          {existingId:linked.id,displayName:linked.displayName,contactEmail:null,contactPhone:null,correspondenceLocale:"de"}],
        children:[{displayName:"QA Unenrolled Custom Child",classId:null,guardianLinks:[{guardianIndex:0,relationship:"mother",approved:true},{guardianIndex:1,relationship:"father",approved:true}]}]}
    })).payload.data;
    const customChild=customFamily.children[0].id;
    const createdFamily=(await fixtureApi(school,`/school/families/${customFamily.familyId}`,{token:admin,persona:"admin"})).payload.data;
    const approvedGuardianIds=createdFamily.links.filter((l:{studentId:string;state:string})=>l.studentId===customChild&&l.state==="approved").map((l:{guardianId:string})=>l.guardianId);
    assert.deepEqual(approvedGuardianIds.sort(),[named.id,linked.id].sort());
    await fixtureApi(school,`/me/children/${customChild}`,{token:actualPayer,persona:"guardian"});
    await fixtureApi(school,`/me/children/${customChild}`,{token:linkedNonpayer,persona:"guardian"});
    await fixtureApi(school,`/me/children/${customChild}`,{token:nonpayer,persona:"guardian",status:404});
    const customPayerPath=`/finance/children/${customChild}/payer`;
    const profile=(await fixtureApi(school,customPayerPath,{token:finance})).payload.data;
    assert.ok(profile.choices.some((g:{id:string;activeAccount:boolean})=>g.id===named.id&&g.activeAccount));
    assert.ok(profile.choices.some((g:{id:string;activeAccount:boolean})=>g.id===linked.id&&g.activeAccount));
    await send(customPayerPath,"custom-designate-payer",{guardianId:named.id,effectiveFromMonth:clock.month,revision:profile.revision},"PUT",200);
    const familyPath=`/finance/families/${customFamily.familyId}?period=${clock.month}`;
    const beforeCustom=(await fixtureApi(school,familyPath,{token:finance})).payload.data;
    assert.equal(beforeCustom.children[0].enrolled,false);
    assert.equal(beforeCustom.children[0].payerId,named.id);
    const normal=invoicePreview.parse(await send("/finance/invoice-previews","unenrolled-tariff",{
      kind:"monthly",period:clock.month,studentIds:[customChild]}));
    assert.equal(normal.rows[0].outcome,"not_enrolled");
    const proposal={kind:"monthly",period:clock.month,studentIds:[customChild],dueDate:clock.month+"-25",
      customLineItems:[{titleAr:"رسوم شهرية خاصة",titleDe:"QA Individueller Monatsbetrag",amountMinor:4500}]};
    const custom=invoicePreview.parse(await send("/finance/invoice-previews","custom-review",proposal));
    const concurrent=invoicePreview.parse(await send("/finance/invoice-previews","custom-review-race",proposal));
    assert.equal(custom.rows[0].outcome,"ready");
    assert.equal(custom.rows[0].pricingSource,"custom_monthly");
    assert.equal(custom.rows[0].tariffId,null);
    assert.equal(custom.rows[0].totalMinor,4500);
    const confirm=(p:typeof custom,key:string)=>fixtureApi(school,"/finance/invoice-batches",{token:finance,persona:"admin",method:"POST",key:school.run+"."+key,status:[201,409],body:{previewId:p.previewId,revision:p.revision}});
    const concurrentResults=await Promise.all([confirm(custom,"custom-issue"),confirm(concurrent,"custom-race")]);
    const issued=concurrentResults.filter(row=>row.response.status===201).flatMap(row=>invoiceBatch.parse(row.payload.data).issuedIds);
    assert.equal(issued.length,1,"concurrent custom reviews issue at most one monthly invoice");
    const customInvoiceId=issued[0];
    const invoicePath=`/finance/invoices/${customInvoiceId}`;
    const familySearchPath=`/finance/invoices?period=${clock.month}&q=${encodeURIComponent("QA Custom Monthly "+school.run)}&limit=100`;
    const byFamily=invoiceSummary.array().parse((await fixtureApi(school,familySearchPath,{token:finance,persona:"admin"})).payload.data);
    assert.deepEqual(byFamily.map(row=>row.id),[customInvoiceId]);
    assert.deepEqual(byFamily[0].familyNames,["QA Custom Monthly "+school.run]);
    assert.deepEqual(invoiceSummary.array().parse((await fixtureApi(school,familySearchPath,{token:admin,persona:"admin"})).payload.data),byFamily);
    assert.deepEqual((await fixtureApi(school,familySearchPath,{token:linkedNonpayer,persona:"guardian"})).payload.data,[]);
    const customInvoice=invoiceDetail.parse((await fixtureApi(school,invoicePath,{token:actualPayer,persona:"guardian"})).payload.data);
    assert.equal(customInvoice.totalMinor,4500);
    assert.equal(customInvoice.pricingSource,"custom_monthly");
    assert.deepEqual(customInvoice.lines,proposal.customLineItems);
    for(const token of [linkedNonpayer,nonpayer]){
      await fixtureApi(school,invoicePath,{token,persona:"guardian",status:404});
      await fixtureApi(school,invoicePath+"/pdf",{token,persona:"guardian",status:404});
    }
    const customPdf=await fixtureApi(school,invoicePath+"/pdf?locale=de",{token:actualPayer,persona:"guardian"});
    assert.match(customPdf.response.headers.get("content-type")??"",/application\/pdf/);
    const familyAfter=(await fixtureApi(school,familyPath,{token:finance})).payload.data;
    assert.equal(familyAfter.totals.find((row:{currency:string})=>row.currency===customInvoice.currency).balanceMinor,4500);
    for(let i=0;i<24;i++){
      if((await financeNotices(actualPayer,"invoice_issued",customInvoiceId)).length)break;
      await fixtureApi(school,"/internal/dispatch",{method:"POST",token:process.env.SCHOOL_WORKER_SECRET});
    }
    assert.equal((await financeNotices(actualPayer,"invoice_issued",customInvoiceId)).length,1);
    assert.equal((await financeNotices(linkedNonpayer,"invoice_issued",customInvoiceId)).length,0);
    assert.equal((await financeNotices(nonpayer,"invoice_issued",customInvoiceId)).length,0);
    const customCorrection=invoicePath+"/corrections";
    await send(customCorrection,"custom-cancel",{kind:"cancel",revision:customInvoice.revision,reason:"QA explicit custom correction"});
    const oldCustom=invoiceDetail.parse((await fixtureApi(school,invoicePath,{token:finance})).payload.data);
    assert.equal(oldCustom.state,"cancelled");
    const newCustom=await send(customCorrection,"custom-reissue",{kind:"reissue",revision:oldCustom.revision});
    const replacementCustom=invoiceDetail.parse((await fixtureApi(school,`/finance/invoices/${newCustom.id}`,{token:actualPayer,persona:"guardian"})).payload.data);
    assert.equal(replacementCustom.pricingSource,"custom_monthly");
    assert.equal(replacementCustom.totalMinor,4500);
    assert.deepEqual(replacementCustom.lines,customInvoice.lines);
    await fixtureApi(school,`/finance/invoices/${newCustom.id}`,{token:linkedNonpayer,persona:"guardian",status:404});
    const manualProposal={kind:"manual",period:clock.month,studentIds:[customChild],dueDate:clock.month+"-25",
      chargeSourceId:crypto.randomUUID(),lineItems:[{titleAr:"رحلة اختيارية",titleDe:"QA Ausflug",amountMinor:900}]};
    const manualReview=invoicePreview.parse(await send("/finance/invoice-previews","unenrolled-manual-review",manualProposal));
    assert.equal(manualReview.rows[0].outcome,"ready");
    const manualIssue=invoiceBatch.parse(await send("/finance/invoice-batches","unenrolled-manual-issue",{previewId:manualReview.previewId,revision:manualReview.revision}));
    assert.equal(manualIssue.issuedIds.length,1);
    const manualInvoice=invoiceDetail.parse((await fixtureApi(school,`/finance/invoices/${manualIssue.issuedIds[0]}`,{token:actualPayer,persona:"guardian"})).payload.data);
    assert.equal(manualInvoice.pricingSource,"manual");
    assert.equal(manualInvoice.totalMinor,900);
    const allCustom=invoiceDetail.pick({id:true,kind:true,state:true}).array().parse((await fixtureApi(school,`/finance/invoices?studentId=${customChild}&period=${clock.month}`,{token:finance})).payload.data);
    assert.equal(allCustom.filter(row=>row.kind==="monthly"&&row.state!=="cancelled").length,1);
    assert.equal(allCustom.filter(row=>row.kind==="manual"&&row.state!=="cancelled").length,1);



  } finally {
    await school.close();
  }
});

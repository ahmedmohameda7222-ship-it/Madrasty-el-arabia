import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const dir = new URL("../apps/web/src/features/finance/", import.meta.url);
const source = (name) => readFileSync(new URL(name, dir), "utf8");
test("finance screens use dedicated workspace instead of auth cards", () => {
  for (const file of ["FinanceReports.tsx","InvoiceDetails.tsx","RecordPayment.tsx","IssueInvoices.tsx","ReceiptDetails.tsx","FeeSettings.tsx","AutomaticBilling.tsx"]) {
    assert.doesNotMatch(source(file), /className="auth-card auth-form"/, file);
    assert.match(source(file), /css\.workspace|css\.panel/, file);
  }
});
test("invoice cohort precedes distinct receipt-period amounts and advanced details remain collapsed", () => {
  const overview=source("FinanceOverview.tsx");
  assert.ok(overview.indexOf("result={cohort}") < overview.indexOf("className={css.overviewReceipts}"));
  assert.match(overview, /data-finance-metric=\{card.field\}/);
  assert.match(source("Cashbook.tsx"), /<details className=\{css\.disclosure\}/);
  assert.match(source("FinanceReports.tsx"), /<details className=\{css\.disclosure\}/);
});
test("invoice and payment lists group rows with amount and accessible links", () => {
  for(const file of ["InvoiceDetails.tsx"]) assert.match(source(file), /className=\{css\.recordList\}/, file);
});

test("Android finance lists use Material list items and advanced report filters are optional", () => {
  const android=new URL("../apps/android/app/src/main/java/de/madrasty/app/finance/", import.meta.url);
  for(const file of ["InvoiceDetails.kt"]) assert.match(readFileSync(new URL(file,android),"utf8"), /FinanceRecordRow\(/);
  const reports=readFileSync(new URL("FinanceReports.kt",android),"utf8");
  assert.match(reports,/showFilters by remember\(actor\) \{ mutableStateOf\(false\) \}/);
  assert.match(reports,/onClick=\{draft=filters;showFilters=true;reportOpen=true\}/);
  assert.match(reports,/if\(staff&&optionsOpen&&showFilters\)\{[\s\S]*?PolishModalSheet\([\s\S]*?ReportForm\(/);
  const cashbook=readFileSync(new URL("FinanceExtras.kt",android),"utf8");
  assert.match(cashbook,/activeEditor by remember\(actor\)\{mutableStateOf<String\?>\(null\)\}/);
  assert.match(cashbook,/if\(account=="cash"&&data.getBoolean\("canPost"\)&&editor==null\)SchoolButton/);
  assert.match(cashbook,/if\(editor!=null\)key\(editor\)\{[\s\S]*?NativeCashbookEditor\(/);
});
test("overview payment action is capability-gated", () => {
  assert.match(source("FinanceOverview.tsx"), /canPost&&<Link[^>]*record-payment/);
});

test("monthly billing has one owner and one page heading", () => {
  const route=readFileSync(new URL("../apps/web/src/app/[locale]/school/more/fee-settings/page.tsx",import.meta.url),"utf8");
  assert.equal((route.match(/<AutomaticBilling\b/g)||[]).length+(source("FeeSettings.tsx").match(/<AutomaticBilling\b/g)||[]).length,1);
  const fees=source("FeeSettings.tsx"), billing=source("AutomaticBilling.tsx");
  assert.match(route,/<FeeSettingsHeading locale=\{locale\} bank=\{bank\}\/>/);
  assert.doesNotMatch(route,/<h1\b/);
  assert.match(fees,/function FeeSettingsHeading[\s\S]*?if\(mode==="task"\)return null;[\s\S]*?<h1>/);
  assert.match(fees,/feeEditor!=="tariff"&&<section id="automatic-invoices">/);
  assert.match(fees,/feeEditor!=="billing"&&<section[\s\S]*?feeEditor==="tariff"\?<h1/);
  assert.match(billing,/editing&&<ActiveTask\/>[\s\S]*?!editing&&<h2>[\s\S]*?editing\?<BillingForm/);
  assert.equal((billing.match(/<h1\b/g)||[]).length,1);
});
test("guardian invoice search is not an administrative search", () => {
  assert.ok(source("InvoiceDetails.tsx").includes('staff&&<form className={`${css.search} ${css.adminInvoiceSearch}`}'));
  assert.match(source("FinanceReports.tsx"), /data\.scope==="payer"/);
});
test("invoice kind has a specific label and checkboxes use aligned controls", () => {
  assert.match(source("IssueInvoices.tsx"), /Rechnungsart/);
  assert.doesNotMatch(source("IssueInvoices.tsx"), /<label><input type="checkbox"/);
});
test("finance primary form actions remain easy to reach", () => {
  for(const file of ["RecordPayment.tsx","IssueInvoices.tsx"]) assert.match(source(file), /css\.formAction/);
});

test("native family finance uses the payer summary rather than administrative report fields",()=>{
  const native=readFileSync(new URL("../apps/android/app/src/main/java/de/madrasty/app/finance/FinanceReports.kt",import.meta.url),"utf8");
  assert.match(native,/data\.getString\("scope"\) == "payer"/);
  assert.match(native,/FinancePayerSummary\(/);
});

test("monthly billing configuration lives inside the fee tab, never over the payer editor",()=>{
  const route=readFileSync(new URL("../apps/web/src/app/[locale]/school/more/fee-settings/page.tsx",import.meta.url),"utf8");
  assert.doesNotMatch(route, /<AutomaticBilling\b/);
  assert.match(source("FeeSettings.tsx"), /!payerTask\?<\>[\s\S]*?<AutomaticBilling\b/);
  const native=readFileSync(new URL("../apps/android/app/src/main/java/de/madrasty/app/finance/FeeSettings.kt",import.meta.url),"utf8");
  assert.match(native,/if\(!payerTask\)\s*\{[\s\S]*?if\(editor!=FeeEditorMode.Tariff\)AutomaticBillingPanel\(model,editing=editor==FeeEditorMode.Billing,/);
});

test("payer readiness on the overview is limited to authorized billing staff",()=>{
  const overview=source("FinanceOverview.tsx");
  assert.match(overview,/optionsOpen&&canIssue\?"\/finance\/automatic-billing":null/);
  assert.match(overview,/payerIssues\.length/);
  const route=readFileSync(new URL("../apps/web/src/app/[locale]/school/more/finance-reports/page.tsx",import.meta.url),"utf8");
  assert.match(route,/\[read,post,issue,bank\]=await mayUseMany\(session,\["finance.read","finance.post","finance.issue","bank.configure"\]\)/);
  assert.match(route,/canIssue=issue/);
  assert.match(route,/canIssue=\{canIssue\}/);
});

test("combined payment picker supports stable same-payer invoice scope on both clients",()=>{
  assert.match(source("RecordPayment.tsx"), /picker&&payerAnchor===samePayerAnchor&&<InvoicePicker[^>]*payerInvoice=\{samePayerAnchor\}/);
  assert.match(source("receipt-ui.tsx"), /&payerInvoice=/);
  const native=readFileSync(new URL("../apps/android/app/src/main/java/de/madrasty/app/finance/RecordPayment.kt",import.meta.url),"utf8");
  assert.match(native,/&payerInvoice=/);
  assert.match(native,/payerAnchor = payerAnchor/);
});

test("cashbook corrections are explicit, permission-gated and use an append-only command",()=>{
  const web=source("Cashbook.tsx");
  assert.match(web,/data\.canPost&&entry\.canReverse/);
  assert.match(web,/\/finance\/cashbook\/reversals/);
  const native=readFileSync(new URL("../apps/android/app/src/main/java/de/madrasty/app/finance/FinanceExtras.kt",import.meta.url),"utf8");
  assert.match(native,/entry\.optBoolean\("canReverse"\)/);
  assert.match(native,/\/finance\/cashbook\/reversals/);
});

test("normal invoice payments use one submit and keep advanced allocation separate",()=>{
  const page=source("RecordPayment.tsx");
  assert.match(page,/function SimpleInvoicePayment/);
  const simple=page.slice(page.indexOf("function SimpleInvoicePayment"),page.indexOf("function PaymentForm"));
  assert.match(simple,/verified:true/);
  assert.match(simple,/invoiceRevision:initial.revision/);
  const reserve=simple.indexOf('const key=await recovery.reserve();if(!key||live.current.scope!==scope)return;');
  const post=simple.indexOf('requestApi("/finance/receipts",receiptMutation,{method:"POST",body:JSON.stringify(intent),headers:{...webHeaders(persona),"Idempotency-Key":key}})');
  assert.ok(reserve>=0&&post>reserve,"durable scoped key reservation must precede the exact POST");
  assert.match(simple,/if\(submitting.current\|\|receipt\|\|pendingProof\|\|ambiguous\|\|!paymentCurrent/);
  assert.match(simple,/setPendingProof\(\{posted,intent\}\);\s*await verifyRecorded\(posted,intent\)/);
  assert.match(simple,/requestApi\(`\/finance\/receipts\/\$\{posted.id\}`,receiptDetail,\{headers:webHeaders\(persona\),cache:"no-store"\}\)/);
  const proof=simple.slice(simple.indexOf("async function verifyRecorded"),simple.indexOf("async function submit"));
  assert.match(proof,/basicPaymentDetailMatches\(proof,posted,intent\)/);
  assert.doesNotMatch(proof,/method:"POST"/,"receipt proof never posts another payment");
  const recovery=source("PaymentRecovery.tsx");
  assert.match(recovery,/reservePaymentRecovery\(window.localStorage,phase.partition,current\)/);
  assert.match(recovery,/mounted.current=\{scope,key:reserved.key\}/);
  assert.doesNotMatch(simple,/type="checkbox"|setPreview|InvoicePicker/);
  assert.match(simple,/type="date"/);
  assert.match(simple,/role="alert"/);
  assert.match(source("FinanceOverview.tsx"), /canPost&&<Link[^>]*record-payment\?advanced=1/);
  assert.match(page,/const advancedHref=root\+"\/record-payment\?advanced=1&invoice="\+initial.id/);
  assert.match(page,/validRows&&exactAllocation.*hasExactReceiptAllocations\(input.data\)/);
});

test("finance date controls are visible and never transparent required inputs",()=>{
  assert.doesNotMatch(source("FinanceWorkspace.module.css"), /\.dateControl>input[^{]*\{[^}]*opacity:0/);
});

test("native invoice payments also use a single confirmation and revision-checked allocation",()=>{
  const native=readFileSync(new URL("../apps/android/app/src/main/java/de/madrasty/app/finance/RecordPayment.kt",import.meta.url),"utf8");
  const simple=native.slice(native.indexOf("private fun SimpleInvoicePayment("),native.indexOf("private fun PaymentForm("));
  assert.match(simple,/val actionLabel=if\(freezeAttempt==null\)R.string.receipt_confirm_payment else R.string.receipt_retry_same_payment/);
  assert.match(simple,/SchoolButton\(stringResource\(actionLabel\),enabled=ready,busy=posting,reserveBusy=true/);
  assert.equal((simple.match(/SchoolButton\(stringResource\(actionLabel\)/g)??[]).length,1);
  assert.match(simple,/val ready=!pending&&!posting&&paymentCurrent&&/);
  assert.match(simple,/if\(posting\|\|!ready\)return@SchoolButton/);
  assert.match(simple,/if\(!accountCurrent\(\)\|\|!activeRead\)\{reloadRequired=true;message=R.string.conflict;return@SchoolButton\}/);
  assert.match(simple,/val claim=freezeAttempt\?:NativePaymentClaim/);
  assert.match(simple,/posting=true;onPending\(true\);message=null/);
  assert.match(simple,/val formScope=rememberCoroutineScope\(\)/);
  assert.match(simple,/formScope.launch[\s\S]*if\(!accountCurrent\(\)\|\|!activeRead\)[\s\S]*val posted=model.postRecoverableReceipt\(attempt,claim.input,accountCurrent\)/);
  assert.match(simple,/nativeSimplePostingMatches\(posted,claim\)[\s\S]*verifyRecorded\(NativePaymentProof\(posted,claim\)\)/);
  assert.match(simple,/finally\{posting=false;onPending\(false\)\}/);
  assert.match(simple,/put\("invoiceRevision",initial.getInt\("revision"\)\)/);
  assert.match(simple,/put\("verified",true\)/);
  assert.doesNotMatch(simple,/receipt_confirmed_external|fee_preview|ReceiptInvoicePicker/);
});

test("participation pause starts next month and is confirmed directly on both clients",()=>{
  const web=source("StopRequest.tsx");
  assert.doesNotMatch(web,/setPreview|setLast|type="month"/);
  assert.match(web,/lastAttendanceMonth:month/);
  assert.match(web,/duration:"one_month"/);
  assert.match(web,/command\("\/enrollment-stops","POST"/);
  const native=readFileSync(new URL("../apps/android/app/src/main/java/de/madrasty/app/finance/StopRequest.kt",import.meta.url),"utf8");
  assert.doesNotMatch(native,/var review|fee_preview|var last/);
  assert.match(native,/put\("lastAttendanceMonth", todayMonth\)/);
  assert.match(native,/put\("duration", "one_month"\)/);
});

test("V2 invoice issuing defaults to one pupil and uses an inline payer repair",()=>{
  const page=source("IssueInvoices.tsx");
  assert.match(page,/useState<"student"\|"class"\|"school">\("student"\)/);
  assert.match(page,/<InlinePayerEditor\b/);
  // Ordinary issuance still repairs an eligible current payer inline. A historical
  // amount with no valid recorded payer cannot silently change history and may
  // link to the current payer settings for separate, non-retroactive correction.
  const historical=page.slice(page.indexOf('{historicalCustom&&studentId&&!choosing'),page.indexOf('<label>{ar?"مصدر المبلغ / ملاحظة إثبات"'));
  assert.match(historical,/href=\{\x60\$\{root\}\/fee-settings\?student=/);
  assert.match(historical,/historicalPayer\?<\>/);
  assert.doesNotMatch(page.replace(historical,""),/href=\{\x60\$\{root\}\/fee-settings\?student=/);
  assert.match(page,/const missingPayer=!historical&&scope==="student"/);
  assert.match(page,/readyRows\.length/);
  assert.match(page,/command\("\/finance\/invoice-batches","POST"/);
});
test("V2 daily cash and fee saves do not require a separate preview",()=>{
  assert.doesNotMatch(source("Cashbook.tsx"),/setPreview\(true\)/);
  assert.doesNotMatch(source("FeeSettings.tsx"),/setReview\(true\)/);
});

test("native payment stays on the owning submit while the first receipt proof is in flight", () => {
  const native = readFileSync(new URL("../apps/android/app/src/main/java/de/madrasty/app/finance/RecordPayment.kt", import.meta.url), "utf8");
  for (const [owner, verify, proof, frozen, posted] of [
    ["private fun SimpleInvoicePayment", "verifyRecorded", "pendingProof", "freezeAttempt", "nativeSimplePostingMatches"],
    ["private fun PaymentForm", "verifyAdvancedReceipt", "proofPending", "frozenReview", "nativeAdvancedPostingMatches"],
  ]) {
    const form = native.slice(native.indexOf(owner), native.indexOf(owner==="private fun SimpleInvoicePayment"?"private data class NativeAdvancedAllocation":"internal fun ReceiptInvoicePicker"));
    const verifier = form.slice(form.indexOf("suspend fun "+verify), form.indexOf(owner==="private fun SimpleInvoicePayment"?"    val receipt=result":"    suspend fun refreshAllocations"));
    const postAt=form.indexOf('val posted=model.postRecoverableReceipt(attempt,');
    assert.ok(postAt>=0, 'must call the durable scoped key owner');
    const submit = form.slice(postAt);
    const firstRead = submit.slice(0, submit.indexOf(verify+"("));
    assert.match(firstRead, new RegExp(posted+"\\(posted,"));
    assert.match(firstRead,/accountCurrent\(\)/);
    assert.match(verifier,/model.financeObject\("\/finance\/receipts\/\$\{Uri.encode\(proof.posted.getString\("id"\)\)\}"\)/);
    assert.match(verifier,/check\(attempt.confirmed\(\)\)/);
    assert.doesNotMatch(verifier,/postRecoverableReceipt|schoolCommand|method:"POST"/);
    const branch = firstRead.search(/\belse\s*\{/);
    assert.ok(branch>=0, "missing matched posting branch");
    const verifiedPost = firstRead.slice(branch);
    assert.doesNotMatch(verifiedPost, new RegExp("(^|[;{}\\n])\\s*(?:"+proof+"|"+frozen+")\\s*=", "m"), "must not replace the composable owning the in-flight Submit coroutine");
    const handoff = verifier.slice(verifier.indexOf("catch(_:Exception)"));
    assert.match(handoff, new RegExp("if\\(accountCurrent\\(\\)\\)\\{[\\s\\S]*"+proof+"=proof[\\s\\S]*receipt_proof_retry_info"));
    assert.match(form, new RegExp("R\\.string\\.receipt_proof_retry[^\\n]*[\\s\\S]{0,100}"+verify+"\\("), "receipt recovery retries only the proof read");
  }
});

test('compact iOS family Back is intrinsically sized before the title yields width',async()=>{
  const {readFileSync}=await import('node:fs');
  const css=readFileSync('apps/web/src/app/native-polish.css','utf8');
  assert.match(css,/\.school-header-context > \.more-back-link\[data-compact-family-back="true"\]\s*\{[^}]*flex:0 0 auto;[^}]*inline-size:max-content;[^}]*max-inline-size:min\(100%, max\(50%, 6rem\)\);/);
});

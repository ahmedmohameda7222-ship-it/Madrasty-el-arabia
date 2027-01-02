import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=path=>readFileSync(new URL("../../"+path,import.meta.url),"utf8");
const web="apps/web/src/features/finance/InvoiceDetails.tsx",native="apps/android/app/src/main/java/de/madrasty/app/finance/InvoiceDetails.kt",ui="apps/web/src/features/finance/invoice-ui.tsx",pres="apps/android/app/src/main/java/de/madrasty/app/finance/FinancePresentation.kt";
test("U17 partial invoices show verified due date, paid and remaining amounts",()=>{
 assert.match(read(ui),/text\.allocated[^\n]+item\.allocatedMinor/);
 assert.match(read(ui),/text\.due[^\n]+item\.dueDate/);
 assert.match(read(pres),/R\.string\.parent_invoice_allocated[^\n]+amount\("allocatedMinor"\)/);
 assert.match(read(pres),/R\.string\.parent_invoice_due[^\n]+item\.getString\("dueDate"\)/);
 assert.match(read(native),/R\.string\.fee_allocated[^\n]+item.getLong\("allocatedMinor"\)/);
 assert.match(read(native),/R\.string\.parent_invoice_due[^\n]+item.getString\("dueDate"\)/);
 assert.match(read(native),/amount=financeDisplayMoney\(item.getLong\("balanceMinor"\)/);
});
test("U07 U21 recording payment is primary and verified cancellation names invoice",()=>{
 const n=read(native);const d=n.slice(n.indexOf("private fun InvoiceDocument"),n.indexOf("private fun InvoiceSectionHeading"));
 assert.match(d,/SchoolButton\(stringResource\(R.string.receipt_record\),variant=SchoolButtonVariant.Primary/);
 assert.doesNotMatch(d,/if\(current&&payment!=null&&payable\)TextButton/);
 assert.match(read(web),/setConfirmed\(ar\?\x60[^\x60]+\$\{item.invoiceNumber\}/);
 assert.match(n,/reply\?\.let\{Text\(stringResource\(it\)\+" · "\+isolate\(item.getString\("invoiceNumber"\)\)/);
});

test("U14 U05 U07 Admin student profile has no avatar in the compact header and disallows clean writes",()=>{
 const w=read("apps/web/src/features/school/Families.tsx"),n=read("apps/android/app/src/main/java/de/madrasty/app/school/FamiliesScreen.kt");
 assert.match(w,/record&&!changed/);
 assert.match(w,/onConfirmed\(row.displayName\)/);
 assert.match(n,/Row\(Modifier.fillMaxWidth\(\).padding\(16.dp\),horizontalArrangement=Arrangement.spacedBy\(12.dp\),verticalAlignment=Alignment.CenterVertically\)\{\n\s*if\(!compactStudent&&!compactGuardian\)SchoolAvatar\(displayName,if\(isStudent\)48.dp else 80.dp\)\n\s*Column\(Modifier.weight\(1f\)/);
 assert.match(n,/Submit\(valid&&ready&&!clean&&!receipt/);
});

test("U13 filtering keeps open row details with in-progress arrival review",()=>{
 assert.match(read("apps/web/src/features/attendance/DailySheet.tsx"),/openRosterDetails.has\(row.id\)/);
 assert.match(read("apps/web/src/features/attendance/RowDetails.tsx"),/setOpen\(true\);onOpenChange\?\.\(true\)/);
 assert.match(read("apps/android/app/src/main/java/de/madrasty/app/attendance/DailySheetScreen.kt"),/rowId in openRosterDetails/);
 assert.match(read("apps/android/app/src/main/java/de/madrasty/app/attendance/AttendanceRowDetails.kt"),/open=true;onOpenChange\(true\)/);
});

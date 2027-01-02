import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=path=>readFileSync(path,'utf8');
test('current school month flat Admin root, explicit family option and unchanged Parent redirect',()=>{
 const route=read('apps/web/src/app/[locale]/school/more/invoices/page.tsx');
 assert.match(route,/query.view==="families"\|\|!!family/);assert.match(route,/app.billing_school_month\(\)/);assert.match(route,/period=\{period\?\?\(staff&&!query.invoice\?schoolMonth/);assert.match(route,/session.activePersona==="guardian"&&!query.invoice/);
 const native=read('apps/android/app/src/main/java/de/madrasty/app/identity/SchoolWorkspace.kt');assert.match(native,/page.families\|\|page.family!=null/);assert.match(native,/rights.persona==Persona.Admin&&rights.invoiceViewer/);
});
test('authorized server search remains scoped before cursor, exact family names on Admin rows only, payment positive balance',()=>{
 const server=read('apps/web/src/server/finance/invoices.ts');assert.match(server,/actor.persona==="admin"\?tx`,array\(select distinct g.display_name/);assert.match(server,/where f.student_id=j.student_id and strpos\(lower\(g.display_name\)/);assert.match(server,/app.invoice_rows\(/);assert.match(server,/order by j.issued_at desc,j.id desc limit/);
 const web=read('apps/web/src/features/finance/InvoiceDetails.tsx');assert.match(web,/canPost&&item.balanceMinor>0&&item.state!=="cancelled"/);assert.match(web,/aria-disabled=\{!invoiceListFresh\|\|undefined\}/);assert.match(web,/invoiceListMatches\(listRows,valid.data,student,state,staff\?query/);
 const native=read('apps/android/app/src/main/java/de/madrasty/app/finance/InvoiceDetails.kt');assert.match(native,/!guardian&&query.isNotBlank\(\).*append\("&q="\)/);assert.match(native,/nativeInvoiceListMatches\(items,currentMonth,selectedStudent,state,query\)/);assert.match(native,/payment!=null&&item.getLong\("balanceMinor"\)>0L&&item.getString\("state"\)!="cancelled"/);
});

import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
const read=path=>readFileSync(new URL(`../../${path}`,import.meta.url),'utf8');
test('W08/W05: web quick actions precede metrics and posting shortcut uses the existing authorized open-invoice flow',()=>{
 const home=read('apps/web/src/features/school/WorkQueues.tsx');
 const page=read('apps/web/src/app/[locale]/school/[tab]/page.tsx');
 assert.ok(home.indexOf('className="admin-start-actions"')<home.indexOf('className="admin-start-metrics"'));
 assert.match(home,/canPost&&<HomeAction allowed=\{ready\} href=\{`\$\{base\}\/more\/invoices\?view=all&state=open`\}/);
 assert.match(page,/SchoolHome locale=\{locale\} asOf=.* canPost=\{posting\}/);
});
test('W08/W05: native quick actions precede metrics and posting shortcut is role-gated',()=>{
 const native=read('apps/android/app/src/main/java/de/madrasty/app/school/SchoolHomeScreen.kt');
 const workspace=read('apps/android/app/src/main/java/de/madrasty/app/identity/SchoolWorkspace.kt');
 assert.ok(native.indexOf('val quick=buildList<Triple<Int,Int,()->Unit>>')<native.indexOf('val metrics=listOf(Triple("students"'));
 assert.match(native,/recordPayment\?\.let\{add\(Triple\(R\.string\.receipt_record/);
 assert.match(workspace,/openPayment=if\(rights\.posting\)\(\{state\.open\(WorkspacePage\.Invoices\(status="open",all=true\)\)\}\)else null/);
});

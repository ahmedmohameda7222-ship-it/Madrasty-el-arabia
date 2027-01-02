import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
const read=path=>readFileSync(new URL(`../../${path}`,import.meta.url),'utf8');
test('W08/W05: Web overview cards replace duplicate shortcuts and retain authorized open-invoice flow',()=>{
 const home=read('apps/web/src/features/school/WorkQueues.tsx'),page=read('apps/web/src/app/[locale]/school/[tab]/page.tsx');
 const screen=home.slice(home.indexOf('function AdminHomeWork'),home.indexOf('function action('));
 assert.ok(screen.indexOf('const cards=')<screen.indexOf('const hasTasks='));
 assert.doesNotMatch(screen,/admin-start-actions|admin-start-hero/);
 assert.match(screen,/feesOpen&&<HomeAction allowed=\{ready\} className=\{homeStyles.task\} href=\{`\$\{base\}\/more\/invoices\?view=all&state=open&period=\$\{finance!\.month\}`\}/);
 assert.match(page,/adminAccess=\{session.activePersona==="admin"\?[\s\S]*?invoices:finance\|\|billing\|\|posting/);
});
test('W08/W05: Native compact overview cards replace duplicate shortcuts and retain authorized finance action paths',()=>{
 const native=read('apps/android/app/src/main/java/de/madrasty/app/school/SchoolHomeScreen.kt');
 const workspace=read('apps/android/app/src/main/java/de/madrasty/app/identity/SchoolWorkspace.kt');
 const admin=native.slice(native.indexOf('private fun AdminHome('),native.indexOf('private fun DashboardPanel('));
 assert.ok(admin.indexOf('val metrics=buildList<AdminHomeMetric>')<admin.indexOf('val positive=queues.filter'));
 assert.doesNotMatch(admin,/admin_start_quick|AdminRoleHero/);
 assert.match(workspace,/openAdminOutstanding=if\(rights.persona==Persona.Admin&&rights.invoiceViewer\)\(\{month->state.open\(WorkspacePage.Invoices\(period=month,status="open",all=true\)\)\}\)else null/);
 assert.match(workspace,/if\(rights.billing&&rights.persona==Persona.Admin\)add\(ManagementEntry\(R.string.fee_issue\)/);
});

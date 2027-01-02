import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import test from 'node:test';
const read=p=>readFileSync(new URL(`../../${p}`,import.meta.url),'utf8');
const home=read('apps/android/app/src/main/java/de/madrasty/app/school/SchoolHomeScreen.kt');
const workspace=read('apps/android/app/src/main/java/de/madrasty/app/identity/SchoolWorkspace.kt');
const admin=home.slice(home.indexOf('private fun AdminHome('),home.indexOf('private fun DashboardPanel('));
test('Native Admin cards are real restricted routes and not duplicated quick access or a decorative hero',()=>{
 for(const [key,route] of [['students','state.choose(SchoolTab.Students)'],['classes','state.open(WorkspacePage.Enrollment())'],['teachers','state.open(WorkspacePage.Assignments())'],['finance','state.open(WorkspacePage.FinanceReport())']]){
  assert.ok(admin.includes(`metric("${key}"`)||admin.includes(`AdminHomeMetric("${key}"`));assert.ok(workspace.includes(route));
 }
 assert.match(workspace,/openAdminClasses=if\(rights.persona==Persona.Admin&&\(rights.school\|\|rights.students\)\)/);
 assert.match(workspace,/openAdminTeachers=if\(rights.persona==Persona.Admin&&\(rights.school\|\|rights.academic\)\)/);
 assert.match(workspace,/openAdminFinance=if\(rights.persona==Persona.Admin&&rights.receiptViewer\)/);
 assert.match(admin,/testTag\("admin-home-metric-"\+metric.key\)\.clickable\(enabled=enabled,role=Role.Button/);
 assert.match(admin,/if\(allowed&&model.session\?\.actor==actor\)action\(\)/);
 assert.doesNotMatch(admin,/AdminRoleHero\(|admin_start_quick|CircularProgressIndicator/);
 assert.match(workspace,/rights.billing&&rights.persona==Persona.Admin\)add\(ManagementEntry\(R.string.fee_issue\)/);
});
test('Native Admin signed projections keep lesson/legacy exclusive, unknown distinct, currency out of task totals',()=>{
 assert.match(home,/check\(legacy==null\|\|lesson==null\)/);
 assert.match(home,/Math.addExact\(stats.getLong\("approvedLessons"\),stats.getLong\("pendingApprovals"\)\)<=stats.getLong\("expectedLessons"\)/);
 assert.match(admin,/val total=Math.addExact\(positive.sumOf\{it.getInt\("count"\).toLong\(\)\},pendingLessons\)/);
 assert.match(admin,/val feePositive=outstanding!=null&&outstanding>0/);
 assert.match(admin,/feePositive->stringResource\(R.string.admin_home_outstanding\);unavailable->unavailableText;ready->stringResource\(R.string.admin_start_done\)/);
 assert.match(admin,/stats.getLong\(if\(lesson!=null\)"approvedLessons" else "approvedClasses"\)/);
 assert.match(admin,/schoolDays\?\.takeUnless\{it.isNull\("nextSlotCount"\)\}\?\.getLong\("nextSlotCount"\)/);
 assert.match(admin,/openSchedule\(next\?:today\)/);
 assert.match(workspace,/WorkspacePage.Invoices\(period=month,status="open",all=true\)/);
 assert.match(workspace,/WorkspacePage.AttendanceReview\(date=day\)/);
 assert.match(admin,/Math.addExact\(it.getLong\("cash"\),it.getLong\("bank"\)\)/);
 assert.match(admin,/supporting=if\(currency!=null&&outstanding!=null\)/);
});
test('Admin latest news keeps actual validated full publication body and no duplicate event fetch',()=>{
 const updates=admin.slice(admin.indexOf('private fun AdminHomeUpdates('));
 assert.match(admin,/guardianHomeUpdateRows\(model.records\(route\)\)/);
 assert.match(updates,/Text\(isolate\(item.getString\("body"\)\)/);
 assert.doesNotMatch(updates,/maxLines|Ellipsis/);
 assert.doesNotMatch(admin,/\/events\?month=/);
});

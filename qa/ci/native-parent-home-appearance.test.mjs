import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
const read=path=>readFileSync(`apps/android/app/src/main/java/de/madrasty/app/${path}`,'utf8');
const home=read('school/SchoolHomeScreen.kt'),hero=read('ui/RoleHero.kt'),picker=read('ui/GuardianChildPicker.kt');
const guardian=home.slice(home.indexOf('private fun GuardianHome('),home.indexOf('private fun HomeLesson('));
test('Native Home retains first-use guide only for Teachers (Guardian and approved compact Admin remain clean)',()=>{
  assert.match(home,/if\(persona==Persona\.Teacher\)HomeGuide\(model\)/);
});
test('Guardian child chooser supplies class labels instead of work counts with compact single-child presentation',()=>{
  assert.match(guardian,/ScopeOption\(it\.getString\("id"\),it\.getString\("displayName"\),it\.optJSONObject\("currentClass"\)\?\.getString\("name\$suffix"\)\)/);
  assert.doesNotMatch(guardian,/ScopeOption[^\n]*visibleItemCount/);
  assert.match(picker,/if\(homeHero\)[\s\S]*selected\?\.detail/);
  assert.match(hero,/GuardianHomeChildPicker\(choices,selectedId,title/);
  assert.doesNotMatch(hero.slice(hero.indexOf('internal fun GuardianRoleHero('),hero.indexOf('private fun RoleHeroContent(')),/Text\(detail,/);
});
test('Guardian Home metadata no longer repeats confirmation or classification and full feed is chronological by identity',()=>{
  assert.doesNotMatch(guardian,/ConfirmedAt\(/);
  assert.match(guardian,/GuardianHomeUpdates\(/);
  const updates=home.slice(home.indexOf('internal fun guardianHomeUpdateRows('));
  assert.match(updates,/sortedByDescending\s*\{\s*Instant\.parse\(it\.getString\("publishedAt"\)\)\s*\}/);
  assert.match(updates,/distinctBy\s*\{\s*it\.getString\("kind"\) to it\.getString\("id"\)\s*\}/);
  assert.match(updates,/getString\("body"\)/);
  assert.doesNotMatch(updates,/maxLines|Ellipsis|home-update-source|ConfirmedAt/);
});

test('Native Guardian Home contains no Quick Access/attendance summary, loads only the roster and uses a filled themed feed button',()=>{
  assert.doesNotMatch(guardian,/home_guardian_actions|home-summary-|parseGuardianHomeHints|guardianHomeDueOrder/);
  assert.match(guardian,/"\/me\/children\?limit=100"/);
  assert.doesNotMatch(guardian,/home=1/);
  const updates=home.slice(home.indexOf('private fun GuardianHomeUpdates('));
  assert.match(updates,/FilledTonalButton\(onClick=open,enabled=!readOnly,modifier=Modifier.heightIn\(min=48.dp\)\)/);
  const workspace=read('identity/SchoolWorkspace.kt');
  assert.match(workspace,/openHistory=\{state.open\(WorkspacePage.AttendanceHistory\(child=it\)\)\}/);
  assert.match(workspace,/openHomework=\{state.open\(WorkspacePage.Homework\(it\)\)\}/);
  assert.match(workspace,/openExcuse=\{state.open\(WorkspacePage.Excuse\(it\)\)\}/);
  assert.match(workspace,/openExams=\{state.open\(WorkspacePage.Exams\(it\)\)\}/);
  assert.match(workspace,/openFinance=\{state.open\(WorkspacePage.FinanceReport\(student=it\)\)\}/);
});

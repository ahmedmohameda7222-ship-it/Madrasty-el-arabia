import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
const read=path=>readFileSync(path,'utf8');
const home=read('apps/web/src/features/school/SchoolHome.tsx');
const menu=read('apps/web/src/features/school/GuardianChildMenu.tsx');
const feed=read('apps/web/src/features/comms/HomeUpdates.tsx');
const css=read('apps/web/src/app/native-polish.css');

test('parent-only Home no longer renders the first-use guide, and uses the compact child menu class rather than a green hero',()=>{
 assert.match(home,/persona==="teacher"&&<HomeGuide/);
 assert.match(home,/data-parent-home/);
 assert.match(home,/compactHome[\s\S]*?titleContent/);
 assert.match(menu,/homePresentation/);
});
test('Home selector choices carry class, not task count, and selected identity is still scoped to the signed current child',()=>{
 assert.match(home,/const childChoices=\(rows\?\?\[\]\)\.map\(item=>\(\{id:item\.id,displayName:item\.displayName,detail:className\(item\)\}\)\)/);
 assert.match(home,/if\(current&&rows\?\.some\(child=>child\.id===id\)\)rememberChild\(id\)/);
 assert.match(menu,/choices\.length === 1 && selected/);
});
test('parent updates render full body without classification or last confirmed copy, with actual publication date underneath the title',()=>{
 assert.match(feed,/presentation===?"parent-home"/);
 assert.match(feed,/selectParentHomeUpdates/);
 assert.match(feed,/data-parent-home-update[\s\S]*?<strong[\s\S]*?<time dateTime=\{item\.publishedAt\}[\s\S]*?<p[^>]*>\{item\.body\}/);
 assert.match(css,/\[data-parent-home-update\] p\s*\{[^}]*white-space:pre-wrap[^}]*\}/);
});

test('parent Home only presents child name/class and no redundant profile action or aggregate count',()=>{
 const guardian=home.slice(home.indexOf('function GuardianHome('),home.indexOf('function TodayLessons('));
 assert.doesNotMatch(guardian,/data-home-summary-part="count"/);
 assert.doesNotMatch(guardian,/action=\{\{href:`\$\{base\}\/children\?child=/);
 const shell=read('apps/web/src/ui/Shell.tsx');
 assert.match(shell,/parentHomeKinderDestination\(root,actor\.persona,pathname,tab,guardianSelection\.ready,guardianSelection\.childId\)/);
 assert.match(shell,/parentHomeKinderHref/);
 const native=read('apps/android/app/src/main/java/de/madrasty/app/school/SchoolHomeScreen.kt');
 assert.doesNotMatch(native,/home-summary-count/);
 assert.doesNotMatch(native,/home_child_action/);
});

test('Parent Home has no quick access or summary projection; updates use a themed secondary navigation control',()=>{
 const guardian=home.slice(home.indexOf('function GuardianHome('),home.indexOf('function TodayLessons('));
 assert.doesNotMatch(guardian,/Schnellzugriff|data-guardian-home-actions|home=1|homeSummary/);
 assert.match(feed,/compact\?"plain-button parent-home-updates-action"/);
 assert.match(css,/\.parent-home-updates-action[^}]*min-block-size:48px/);
 assert.match(css,/\.parent-home-updates-action[^}]*text-decoration:none/);
 assert.match(css,/\.parent-home-updates-action\[aria-disabled="true"\]/);
});

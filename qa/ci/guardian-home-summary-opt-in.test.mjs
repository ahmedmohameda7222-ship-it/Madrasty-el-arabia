import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=path=>readFileSync(new URL('../../'+path,import.meta.url),'utf8');
test('Minimal guardian Home no longer requests opt-in sensitive summary; backend fixture retains independent opt-in coverage',()=>{
 const web=read('apps/web/src/features/school/SchoolHome.tsx');
 const native=read('apps/android/app/src/main/java/de/madrasty/app/school/SchoolHomeScreen.kt');
 const fixture=read('qa/fixtures/w06-child-home-summary.ts');
 assert.match(web,/me\/children\?limit=100"/);
 assert.doesNotMatch(web,/home=1|child\.homeSummary/);
 assert.match(web,/lastConfirmed:children\.value\.confirmedAt/);
 assert.match(native,/me\/children\?limit=100"/);
 assert.doesNotMatch(native,/home=1/);
 assert.match(native,/AsyncSurface\(roster\.value,SkeletonShape\.Home\)/);
 assert.match(native,/activeChild==childScope&&model\.session\?\.actor==actor/);
 assert.match(fixture,/home=1/);
 assert.match(fixture,/no_visible_open_invoice/);
});

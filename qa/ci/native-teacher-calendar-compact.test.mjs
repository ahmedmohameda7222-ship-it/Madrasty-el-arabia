import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
const read=path=>readFileSync(new URL(`../../${path}`,import.meta.url),'utf8');
const source=read('apps/android/app/src/main/java/de/madrasty/app/comms/SchoolPublishing.kt');
const navigation=read('apps/android/app/src/main/java/de/madrasty/app/identity/SchoolWorkspace.kt');
const journey=read('apps/android/app/src/nativeQaAndroidTest/java/de/madrasty/app/qa/AuthenticatedJourneyTest.kt');
test('teacher event calendar uses compact read-only grid, all entitled published events, and no management or class filter',()=>{
 const feed=source.slice(source.indexOf('private fun PublicationFeed('),source.indexOf('private fun NativeNewsFeed('));
 assert.match(feed,/teacherCalendar=section==PublicationSection.Events&&model.session\?\.actor\?\.persona==Persona.Teacher/);
 assert.match(feed,/confirmedManaged=managed&&options.canCompose&&!guardianNews&&!teacherCalendar/);
 assert.match(feed,/confirmedClass=classId.takeIf\{!teacherCalendar&&!adminCalendar&&options.classes.any/);
 assert.match(feed,/if\(options.canCompose&&!guardianNews&&!teacherCalendar&&!adminCalendar\)FlowRow/);
 assert.match(feed,/if\(!teacherCalendar&&!adminCalendar&&options.classes.isNotEmpty\(\)/);
 assert.match(feed,/MonthGrid\(locale,month,day,options.date,confirmed,guardianEvents=compactCalendar\)/);
 assert.match(feed,/items.filter\{it.optString\("state"\)=="published"&&!it.isNull\("publishedAt"\)\}/);
 assert.match(feed,/authorizedItems.filter\{eventOn\(it,selected\)\}/);
});
test('teacher event direct routes and stale draft detail cannot open edit controls; read-only private attachment remains',()=>{
 assert.match(navigation,/is WorkspacePage.Publication -> !\(page.section==PublicationSection.Events&&page.create&&persona==Persona.Teacher\)/);
 assert.match(source,/creating&&!teacherCalendar&&\(options.canCompose\|\|newsCreateTask&&newsCreateAuthorizedPreviously\)/);
 assert.match(source,/actor.persona==Persona.Teacher&&section==PublicationSection.Events&&entry.optString\("state"\)!="published"/);
 assert.match(source,/if\(teacherCalendar\)state=AsyncState.InitialLoading\(\)/);
 assert.match(source,/if\(editing&&!teacherCalendar\)/);
 assert.match(source,/confirmed&&entry.getBoolean\("canEdit"\)&&!guardianNews&&!teacherCalendar/);
 assert.match(source,/PublicationDocumentControl\(model,section.endpoint,entry,language,compactReadOnly=teacherCalendar\)/);
});
test('signed calendar retry fixture uses actual admin write and verifies teacher read-only after publication',()=>{
 const body=journey.slice(journey.indexOf('fun nativeCalendarDraftExitAndPublicationPersistAcrossRoles()'),journey.indexOf('phase="unrelated guardian denial"',journey.indexOf('fun nativeCalendarDraftExitAndPublicationPersistAcrossRoles()')));
 assert.match(body,/phase="admin authentication and calendar feed"\s*signIn\("admin",Persona.Admin\)/);
 assert.match(body,/phase="authorized teacher compact calendar read-only"\s*signIn\("teacher",Persona.Teacher\)/);
 assert.match(body,/assertFalse\(teacherEvent.getBoolean\("canEdit"\)\)/);
 assert.match(body,/assertEquals\(published.getInt\("revision"\),read\("\/events\/\$eventId"\).getInt\("revision"\)\)/);
 assert.match(body,/compose.onNodeWithText\("Bearbeiten",substring=false\).assertDoesNotExist\(\)/);
});

import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
const read=path=>readFileSync(new URL(`../../${path}`,import.meta.url),'utf8');
const root='apps/android/app/src/main/java/de/madrasty/app/comms/';
const source=read(root+'SchoolPublishing.kt');
const attachment=read(root+'PublicationDocument.kt');
test('parent news immediately renders full localized original content and authoritative civil publication date without staff labels',()=>{
 const article=source.slice(source.indexOf('private fun GuardianNewsArticle('),source.indexOf('private fun PublicationCard('));
 assert.ok(article.length>0);assert.match(article,/copy\.optJSONObject\(language\)\?:copy\.getJSONObject\(entry\.getString\("sourceLocale"\)\)/);
 assert.match(article,/text\.getString\("title"\)/);assert.match(article,/text\.getString\("body"\)/);assert.doesNotMatch(article,/maxLines|TextOverflow|publish_whole_school|publish_published|publicationState\(/);
 assert.match(article,/entry\.getString\("publishedAt"\)/);assert.match(source,/ZoneId\.of\(timezone\)\)\.format\(Instant\.parse\(value\)\)/);assert.match(article,/guardianNewsDate\(entry\.getString\("publishedAt"\),language,timezone\)/);
 assert.match(article,/audience\.getString\("kind"\)=="class"/);
 assert.match(source,/if\(guardianNews\)\{/);assert.match(source,/options\.classes\.size>1/);
 assert.match(source,/val view=if\(confirmedManaged\)"managed" else "feed"/);
});
test('guardian inline attachment is known-only, unknown metadata keeps a safe detail route, revoked pages cannot activate',()=>{
 assert.match(source,/record\.optJSONObject\("document"\)!=null&&ready/);
 assert.match(source,/PublicationDocumentControl\(model,"\/news",record,language,compactReadOnly=true\)/);
 assert.match(source,/!record\.has\("document"\)/);assert.match(source,/filter\.returnNews=itemId;filter\.newsOffset=scroll\?\.value\?:0;open\(itemId\)/);
 assert.match(source,/check\(row\.getString\("state"\)=="published"\)/);
 assert.match(source,/activeNewsScope!=path\|\|activeVersion!=version/);
 assert.match(source,/state=AsyncState\.Forbidden\(\);filter\.newsReady=false/);
 assert.match(attachment,/if\(!compactReadOnly\)/);assert.match(attachment,/readPrivateDocument\(model,meta\)/);
});

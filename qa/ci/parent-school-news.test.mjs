import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=p=>readFileSync(new URL("../../"+p,import.meta.url),"utf8");
test("Guardian news page retains authorized chronological cursor and projects only ready private metadata",()=>{
 const server=read("apps/web/src/server/comms/schoolPublishing.ts");
 assert.match(server,/app.school_publishing_rows\(\$\{kind\},\$\{input.view\},null,/);
 assert.match(server,/p.sort_at desc,p.id desc/);
 assert.match(server,/with scoped as materialized/);
 assert.match(server,/publication_document_visible\('news',scoped.id,null::uuid\)/);
 assert.match(server,/jsonb_build_object\('id',d.id,'mime',d.mime,'bytes',d.bytes\)/);
 assert.match(server,/actor.persona==="guardian"&&kind==="news"&&input.view==="feed"/);
 assert.match(server,/items=rows.slice\(0,input.limit\)/);
});
test("Guardian cards show full original-language text and date directly; only known attachment uses exact secure downloader",()=>{
 const ui=read("apps/web/src/features/comms/SchoolPublishing.tsx"),css=read("apps/web/src/features/comms/GuardianNews.module.css");
 assert.match(ui,/schoolNewsEntry.refine\(record=>record.state==="published"&&record.publishedAt!==null&&!record.canEdit&&!!record.copy\[record.sourceLocale\]\)/);
 assert.match(ui,/record.document\?<PublicationDocument/);
 assert.match(ui,/record.document===undefined\?<Link/);
 assert.match(read("apps/web/src/features/comms/PublicationDocument.tsx"),/if\(compact&&!editable\)return ready\?/);
 assert.match(ui,/href=\{detailHref\(record.id\)\}/);
 assert.match(ui,/GuardianNewsCard/);
 assert.match(ui,/<time dateTime=\{record.publishedAt\}>/);
 assert.match(ui,/<p dir="auto">\{copy.body\}<\/p>/);
 assert.match(ui,/record.audience.kind==="class"/);
 assert.match(css,/white-space:pre-wrap;overflow:visible;-webkit-line-clamp:unset/);
 assert.match(css,/min-block-size:48px/);
 assert.match(ui,/!guardianNews&&newsIssue&&newsRecord\?\.items/);
});

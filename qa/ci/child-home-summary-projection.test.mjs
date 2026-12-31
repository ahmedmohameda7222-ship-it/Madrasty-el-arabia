import fs from "node:fs";
import assert from "node:assert/strict";
import test from "node:test";
const read=path=>fs.readFileSync(path,"utf8");
test("opt-in child Home summary remains bounded, guardian-linked and explicit about unknowns",()=>{
 const s=read("apps/web/src/server/school/families.ts");const home=s.slice(s.indexOf("const homePageLimit"),s.indexOf("export function readChild"));
 assert.match(home,/const homePageLimit=12/);assert.match(home,/Math.min\(query.limit,homePageLimit\)/);assert.match(home,/ctx.persona !== "guardian"/);assert.match(home,/where app.has_child_link\(child.id\)/);assert.match(home,/approved_attendance_rows\(linked.id,null,clock.day,clock.day,null,true\)/);assert.match(home,/homework_projection\(linked.id,null,null,null\)/);assert.match(home,/exam_projection\(linked.id,null,null,null\)/);assert.match(home,/invoice_rows\(null,null,linked.id,null,false\)/);assert.match(home,/no_visible_open_invoice/);assert.match(home,/not_recorded/);assert.match(home,/scoped.*statement_timeout','2000ms'/);assert.match(home,/code==="42501"\)throw error/);assert.match(home,/homeSummary:\{state:"unavailable"/);
 assert.match(read("apps/web/src/app/api/v1/me/children/route.ts"),/home:z.literal\("1"\).optional\(\)/);
 assert.match(read("packages/contracts/src/school/families.ts"),/homeSummary:childHomeSummarySchema.optional\(\)/);
});

test("visible item count and selected-child notice use signed current authorities rather than completion or family-message inference",()=>{
 const home=read("apps/web/src/server/school/families.ts");
 assert.match(home,/coalesce\(h.total,0\)\+coalesce\(e.total,0\)\+coalesce\(f.total,0\)/);
 assert.match(home,/from app.notice_inbox\(\)[\s\S]*limit 20/);
 assert.match(home,/app.open_school_notice\(n.id\)/);
 assert.match(home,/from current_notice_targets where item->>'childId'=linked.id::text/);
 assert.doesNotMatch(home,/from app.notification n/);
});

import {readFileSync as read} from "node:fs";
import assert from "node:assert/strict";
import {test} from "node:test";
test("W28 current declaration is next-month only, not a new indefinite/pending request",()=>{
 const sql=read("supabase/migrations/20261127143000_finance_next_month_pause.sql","utf8");
 const web=read("apps/web/src/features/finance/StopRequest.tsx","utf8");
 const native=read("apps/android/app/src/main/java/de/madrasty/app/finance/StopRequest.kt","utf8");
 const server=read("apps/web/src/server/finance/stops.ts","utf8");
 assert.match(sql,/last_attended is distinct from app\.billing_school_month\(\) or term is distinct from 'one_month'/);
 assert.match(sql,/state='approved'/);assert.match(sql,/app\.apply_approved_stop_enrollment\(entry\)/);assert.match(server,/postStopChange\(tx,actor,row.id,"approved"\)/);
 assert.match(web,/duration:"one_month"/);assert.match(native,/put\("duration", "one_month"\)/);
});
test("W28 existing signed browser/native positive acceptance also checks no fee, stop or enrollment mutation after unsupported term and month refusals",()=>{
 const web=read("qa/web/ui-stop-request-period-effect.spec.ts","utf8");
 const native=read("apps/android/app/src/nativeQaAndroidTest/java/de/madrasty/app/qa/NativeGuardianPauseTest.kt","utf8");
 for(const source of [web,native]){assert.match(source,/indefinite/);assert.match(source,/422/);assert.match(source,/enrollments/);assert.match(source,/approved/);assert.match(source,/cancelled/);}
 assert.match(web,/Promise\.all\(\[invoice\(currentId\),invoice\(futureId\),invoice\(siblingId\)\]\)\)\.toEqual\(\[current,future,siblingInvoice\]\)/);
 assert.match(native,/unchanged\(current\);unchanged\(sibling\);unchanged\(future\)/);
 assert.match(native,/enrollmentBefore\.getJSONArray\(student\)/);
});

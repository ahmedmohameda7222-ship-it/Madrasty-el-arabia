import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
const read=path=>readFileSync(new URL(`../../${path}`,import.meta.url),'utf8');
const root='apps/android/app/src/main/';
const request=read(root+'java/de/madrasty/app/finance/StopRequest.kt');
const queue=read(root+'java/de/madrasty/app/finance/StopQueue.kt');
test('Native automatic pause receipt requires exact next month and no human decision capability',()=>{
 assert.match(request,/result\.optString\("state"\)!="approved"/);
 assert.match(request,/result\.optBoolean\("canDecide",true\)\|\|result\.optBoolean\("canWithdraw",true\)/);
 assert.match(request,/result\.optString\("startMonth"\)!=begins\|\|result\.optString\("endMonthExclusive"\)!=ends/);
 assert.match(request,/R\.string\.stop_notice_saved/);
 assert.match(request,/StopMonths\(receipt\.getString\("lastAttendanceMonth"\),receipt\.getString\("startMonth"\),receipt\.getString\("endMonthExclusive"\)\)/);
 for(const suffix of ['', '-de']){
  const res=read(root+`res/values${suffix}/strings.xml`);
  assert.match(res,/name="stop_notice_saved"/);
  assert.match(res.match(/<string name="stop_next_month_only">.*?<\/string>/)[0],/ohne Genehmigung erfasst|دون موافقة/);
 }
});
test('Native staff upcoming view is authoritative next-month approved-only; legacy actions remain pending-only',()=>{
 assert.match(queue,/nextStopMonth\(options\.getString\("schoolMonth"\)\)/);
 assert.match(queue,/pauseMonth=\$\{Uri\.encode\(month\)\}/);
 assert.match(queue,/fixedStatus="approved"/);
 assert.match(queue,/browse.pausePeriod=="history"/);
 assert.match(queue,/browse.pausePeriod=="current"/);
 assert.match(queue,/fixedStatus="",adminPause=true/);
 assert.match(queue,/canChoose\(item:JSONObject,operation:String\):Boolean=item\.optString\("state"\)=="pending"/);
 assert.match(queue,/if\(canChoose\(item,"approve"\)\)/);
 assert.match(queue,/if\(canChoose\(item,"withdraw"\)\)/);
});

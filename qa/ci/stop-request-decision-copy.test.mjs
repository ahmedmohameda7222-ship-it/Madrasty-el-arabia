import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
const read=path=>readFileSync(new URL(`../../${path}`,import.meta.url),'utf8');
test('W28: a guardian requests a pause, not falsely confirms cancellation or fee waiver',()=>{
 const copy=read('apps/web/src/features/finance/stop-ui.tsx');
 const form=read('apps/web/src/features/finance/StopRequest.tsx');
 assert.match(copy,/submit:"إرسال طلب توقف"/);assert.match(copy,/submit:"Pausenantrag senden"/);
 assert.match(form,/بعد تأكيد الموافقة في نظام المدرسة/);assert.match(form,/erst nach bestätigter Genehmigung im Schulsystem/);
 assert.match(form,/disabled=\{!valid\} busy=\{busy\}/);
 assert.match(form,/result\.startMonth!==start\|\|result\.endMonthExclusive!==end/);
 for(const [suffix,request,warning] of [['','إرسال طلب توقف','بعد تأكيد الموافقة في نظام المدرسة'],['-de','Pausenantrag senden','erst nach bestätigter Genehmigung im Schulsystem']]){
  const resources=read(`apps/android/app/src/main/res/values${suffix}/strings.xml`);
  assert.ok(resources.includes(`<string name="stop_submit">${request}</string>`));assert.ok(resources.includes(warning));
 }
});

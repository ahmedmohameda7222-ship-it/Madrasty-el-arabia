import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
const read=path=>readFileSync(new URL(`../../${path}`,import.meta.url),'utf8');
test('W28: a guardian registers an automatic next-month pause, not a financial refund',()=>{
 const copy=read('apps/web/src/features/finance/stop-ui.tsx');
 const form=read('apps/web/src/features/finance/StopRequest.tsx');
 assert.match(copy,/submit:"إبلاغ المدرسة بالتوقف"/);assert.match(copy,/submit:"Pause mitteilen"/);
 assert.match(form,/دون موافقة/);assert.match(form,/ohne Genehmigung erfasst/);
 assert.match(form,/result.state!=="approved"\|\|result.canDecide\|\|result.canWithdraw/);
 assert.match(form,/disabled=\{!valid\} busy=\{busy\}/);
 assert.match(form,/result\.startMonth!==start\|\|result\.endMonthExclusive!==end/);
 for(const [suffix,request,warning] of [['','إبلاغ المدرسة بالتوقف','دون موافقة'],['-de','Pause mitteilen','ohne Genehmigung erfasst']]){
  const resources=read(`apps/android/app/src/main/res/values${suffix}/strings.xml`);
  assert.ok(resources.includes(`<string name="stop_submit">${request}</string>`));assert.ok(resources.includes(warning));
 }
});

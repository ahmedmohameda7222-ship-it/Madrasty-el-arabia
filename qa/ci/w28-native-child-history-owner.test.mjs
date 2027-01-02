import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=p=>readFileSync(new URL("../../"+p,import.meta.url),"utf8");
const native="apps/android/app/src/main/java/de/madrasty/app";
test("Guardian keeps direct new pause form and can explicitly open only its routed child's history",()=>{
 const queue=read(native+"/finance/StopQueue.kt");
 assert.match(queue,/id==null&&!staff&&student!=null&&!browse.visited/);
 assert.match(queue,/if\(student!=null\)SchoolButton\(stringResource\(R.string.stop_view_requests\)/);
 assert.match(queue,/requestExit\?\.invoke\(::showHistory\)\?:showHistory\(\)/);
 assert.match(queue,/fun showHistory\(\)\{\s*requestOpen=false;browse.visited=true;restoreOpener=true/);
 assert.match(queue,/StopNoticeRows\(model,"\/enrollment-stops\?limit=25",student,/);
 assert.match(queue,/StopFinanceRows\(model,endpoint,student,/);
 assert.match(queue,/student\?\.let\{"&studentId=\$\{Uri.encode\(it\)\}"\}/);
});
test("request history and normal back share the dirty and in-flight exit owner; cancel never commits either target",()=>{
 const request=read(native+"/finance/StopRequest.kt");
 assert.match(request,/if\(busy\)cancel\(\)/);
 assert.match(request,/saved==null&&student!=baseline/);
 assert.match(request,/PendingStopRequestExit\(leave,proceed,cancel\)/);
 assert.match(request,/registerExit\{leave->exitHandler.value\(leave,\{\},\{\}\)\}/);
 assert.match(request,/registerExternalExit\{proceed,cancel->exitHandler.value\(close,proceed,cancel\)\}/);
 assert.match(request,/exit\?\.leave\?\.invoke\(\);exit\?\.proceed\?\.invoke\(\)/);
 assert.match(request,/exit\?\.cancel\?\.invoke\(\);restorePicker=true/);
 assert.match(read(native+"/finance/StopQueue.kt"),/requestExit\?\.invoke\(::closeRequest\)\?:closeRequest\(\)/);
});

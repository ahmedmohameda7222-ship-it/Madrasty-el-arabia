import {unterrichtWorkspaceQuery,unterrichtSave} from '@madrasty/contracts';
import {readUnterrichtWorkspace,saveUnterricht} from '@/server/academics/unterricht';
import {academicId,academicQuery,type AcademicIdRoute} from '@/server/academics/route-params';
import {api,data,readJson} from '@/server/http';
import {requireActor} from '@/server/identity/actor';
export const GET=api(async(request,context,route:AcademicIdRoute)=>data(await readUnterrichtWorkspace(await requireActor(request,context),await academicId(route),academicQuery(request,unterrichtWorkspaceQuery).date)));
export const POST=api(async(request,context,route:AcademicIdRoute)=>{
 const actor=await requireActor(request,context),slot=await academicId(route),input=await readJson(request,unterrichtSave,256*1024);
 return data((await saveUnterricht(actor,slot,request.headers.get('idempotency-key'),input)).data);
});

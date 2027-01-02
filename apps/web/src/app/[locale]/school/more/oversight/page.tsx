import { presentationParams } from "@/server/identity/ui-locale";
import {notFound,redirect} from "next/navigation";
import {localeSchema,schoolDateSchema} from "@madrasty/contracts";
import {webSchoolSession} from "@/server/identity/web-session";
import { mayUseMany} from "@/server/access/capabilities";
import {z} from "zod";
import {AdminClassMonitor} from "@/features/school/AdminClassMonitor";

export default async function OversightPage({params,searchParams}:{params:Promise<{locale:string}>;searchParams:Promise<{class?:string;year?:string;student?:string;date?:string;panel?:string}>}){
 const result=localeSchema.safeParse((await presentationParams(params)).locale);
 if(!result.success)notFound();
 const session=await webSchoolSession();
 if(!session)redirect(`/${result.data}/account/sign-in`);
 if(session.activePersona!=="admin")notFound();
 const [attendance,academics]=await mayUseMany(session,["attendance.supervise","academics.supervise"]);
 if(!attendance||!academics)notFound();
 const query=await searchParams;
 const classroom=z.uuid().safeParse(query.class),year=z.uuid().safeParse(query.year),student=z.uuid().safeParse(query.student),date=schoolDateSchema.safeParse(query.date);
 if(query.class!==undefined&&!classroom.success||query.year!==undefined&&!year.success||query.student!==undefined&&!student.success||query.date!==undefined&&!date.success||query.student!==undefined&&!classroom.success)notFound();
 if(!classroom.success){
  if(date.success)redirect(`/${result.data}/school/more/attendance-review?date=${date.data}`);
  redirect(`/${result.data}/school/more/classes${year.success?`?year=${year.data}`:""}`);
 }
 return <AdminClassMonitor locale={result.data}/>;
}

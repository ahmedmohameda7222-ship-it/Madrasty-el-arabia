import { presentationParams } from "@/server/identity/ui-locale";
import { notFound, redirect } from "next/navigation";
import { schoolDateSchema, type Locale } from "@madrasty/contracts";
import { z } from "zod";
import { mayUseMany } from "@/server/access/capabilities";
import { webSchoolSession } from "@/server/identity/web-session";

export default async function AttendanceReviewPage({params,searchParams}:{
  params:Promise<{locale:Locale}>;searchParams:Promise<{date?:string;class?:string}>;
}){
  const [{locale},query,session]=await Promise.all([presentationParams(params),searchParams,webSchoolSession()]);
  if(!session)redirect(`/${locale}/account/sign-in`);
  const selected=z.uuid().safeParse(query.class).data;
  if(session.activePersona==="teacher"){
    // Teachers already have an assigned-class attendance workspace. Its API
    // remains responsible for authorization; do not grant admin supervision.
    const params=new URLSearchParams();
    if(selected)params.set("class",selected);
    const date=schoolDateSchema.safeParse(query.date).data;
    if(date)params.set("date",date);
    redirect(`/${locale}/school/attendance${params.size?"?"+params.toString():""}`);
  }
  if(session.activePersona!=="admin")notFound();
  const [attendance,academic]=await mayUseMany(session,["attendance.supervise","academics.supervise"]);
  if(!attendance||!academic)notFound();
  const redirectQuery=new URLSearchParams();
  if(selected)redirectQuery.set("class",selected);
  const date=schoolDateSchema.safeParse(query.date).data;
  if(date)redirectQuery.set("date",date);
  redirect(`/${locale}/school/more/oversight${redirectQuery.size?"?"+redirectQuery.toString():""}`);
}

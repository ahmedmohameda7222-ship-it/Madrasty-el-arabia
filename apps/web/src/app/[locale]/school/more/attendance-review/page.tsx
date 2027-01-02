import { presentationParams } from "@/server/identity/ui-locale";
import { notFound, redirect } from "next/navigation";
import { schoolDateSchema, type Locale } from "@madrasty/contracts";
import { z } from "zod";
import { mayUseMany } from "@/server/access/capabilities";
import {AdminAttendanceReview} from "@/features/school/AdminAttendanceReview";
import { webSchoolSession } from "@/server/identity/web-session";

export default async function AttendanceReviewPage({params,searchParams}:{
  params:Promise<{locale:Locale}>;searchParams:Promise<{date?:string;class?:string}>;
}){
  const [{locale},query,session]=await Promise.all([presentationParams(params),searchParams,webSchoolSession()]);
  if(!session)redirect(`/${locale}/account/sign-in`);
  const selected=z.uuid().safeParse(query.class).data;
  if(session.activePersona!=="admin")notFound();
  const [attendance,academic]=await mayUseMany(session,["attendance.supervise","academics.supervise"]);
  if(!attendance||!academic)notFound();
  const date=schoolDateSchema.safeParse(query.date);
  if(query.class!==undefined&&!selected||query.date!==undefined&&!date.success)notFound();
  if(selected)redirect(`/${locale}/school/more/oversight?class=${selected}&panel=attendance${date.success?`&date=${date.data}`:""}`);
  return <AdminAttendanceReview locale={locale} date={date.success?date.data:undefined}/>;
}

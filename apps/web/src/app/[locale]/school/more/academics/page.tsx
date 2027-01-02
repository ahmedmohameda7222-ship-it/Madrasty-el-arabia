import { presentationParams } from "@/server/identity/ui-locale";
import { notFound,redirect } from "next/navigation";
import {homeTeachingContextSchema,type Locale} from "@madrasty/contracts";
import { z } from "zod";
import { TeachingActivity } from "@/features/academics/TeachingActivity";
import { mayUseMany } from "@/server/access/capabilities";
import { webSchoolSession } from "@/server/identity/web-session";

export default async function AcademicWorkPage({params,searchParams}:{
  params:Promise<{locale:Locale}>;searchParams:Promise<{child?:string;activity?:string;offering?:string;class?:string;assignment?:string;date?:string;from?:string;legacy?:string}>;
}){
  const [{locale},query,session]=await Promise.all([presentationParams(params),searchParams,webSchoolSession()]);
  if(!session)redirect(`/${locale}/account/sign-in`);
  // Retired parent UI only. The child hub rechecks current child authority;
  // do not carry the historic activity or offering context into a new route.
  if(session.activePersona==="guardian"){
    const child=z.uuid().safeParse(query.child);
    redirect(`/${locale}/school/children`+(child.success?`?child=${child.data}`:""));
  }
  if(session.activePersona==="admin"){
    const [academic,attendance]=await mayUseMany(session,["academics.supervise","attendance.supervise"]);
    if(!academic||!attendance)notFound();
    redirect(`/${locale}/school/more/oversight`);
  }
  const contextual=Boolean(query.offering||query.class||query.assignment||query.date);
  const context=contextual?homeTeachingContextSchema.safeParse({offeringId:query.offering,classId:query.class,assignmentId:query.assignment,date:query.date}):undefined;
  if(contextual&&(session.activePersona!=="teacher"||!context?.success||query.child||query.activity))notFound();
  if(session.activePersona==="teacher"&&!contextual&&!query.activity&&query.legacy!=="1")redirect(`/${locale}/school/more/unterricht`);
  return <TeachingActivity locale={locale}
    initialActivity={z.uuid().safeParse(query.activity).data} initialContext={context?.success?context.data:undefined}/>;
}

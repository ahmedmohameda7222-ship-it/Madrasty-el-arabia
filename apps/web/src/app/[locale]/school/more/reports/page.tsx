import { presentationParams } from "@/server/identity/ui-locale";
import {redirect} from "next/navigation";
import { z } from "zod";
import { type Locale } from "@madrasty/contracts";
import { webSchoolSession } from "@/server/identity/web-session";

export default async function AcademicReportPage({params,searchParams}:{
  params:Promise<{locale:Locale}>;searchParams:Promise<{child?:string;student?:string;from?:string;to?:string;yearId?:string}>;
}){
  const [{locale},query,session]=await Promise.all([presentationParams(params),searchParams,webSchoolSession()]);
  if(!session)redirect(`/${locale}/account/sign-in`);
  if(session.activePersona==="admin")redirect(`/${locale}/school/more/oversight`);
  if(session.activePersona==="guardian"){
    const child=z.uuid().safeParse(query.child).data;
    redirect(`/${locale}/school/children${child?"?child="+child:""}`);
  }
  // The formal teacher report presentation is retired; existing data and API remain intact.
  redirect(`/${locale}/school/more`);
}

import { presentationParams } from "@/server/identity/ui-locale";
import type {Locale} from "@madrasty/contracts";
import {z} from "zod";
import {redirect} from "next/navigation";
import {webSchoolSession} from "@/server/identity/web-session";
import {SchoolPublishing} from "@/features/comms/SchoolPublishing";

export default async function PublishingPage({params,searchParams}:{
  params:Promise<{locale:Locale}>;searchParams:Promise<{item?:string;create?:string}>;
}){
  const [{locale},{item,create},session]=await Promise.all([presentationParams(params),searchParams,webSchoolSession()]);
  const selected=z.uuid().safeParse(item).data;
  if((session?.activePersona==="teacher"||session?.activePersona==="admin"&&create!=="1")&&!selected)redirect(`/${locale}/school/more/updates`);
  return <SchoolPublishing locale={locale} kind="news" selected={selected} create={session?.activePersona!=="teacher"&&create==="1"}/>;
}

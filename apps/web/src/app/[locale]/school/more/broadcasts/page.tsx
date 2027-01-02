import { presentationParams } from "@/server/identity/ui-locale";
import {notFound,redirect} from "next/navigation";
import type {Locale} from "@madrasty/contracts";
import {z} from "zod";
import {BroadcastHub} from "@/features/comms/BroadcastComposer";
import {schoolBroadcastThread} from "@/server/comms/broadcasts";
import {webSchoolSession} from "@/server/identity/web-session";

export default async function BroadcastPage({params,searchParams}:{
  params:Promise<{locale:Locale}>;searchParams:Promise<{announcement?:string}>;
}){
  const [{locale},{announcement},session]=await Promise.all([presentationParams(params),searchParams,webSchoolSession()]);
  if(!session)redirect(`/${locale}/account/sign-in`);
  if (announcement) {
    const id=z.uuid().safeParse(announcement);
    if(!id.success)notFound();
    const thread=await schoolBroadcastThread(session,id.data);
    if(!thread)notFound();
    redirect(`/${locale}/school/messages?thread=${thread}`);
  }
  if(session.activePersona==="teacher")redirect(`/${locale}/school/more/updates`);
  if(session.activePersona==="guardian")redirect(`/${locale}/school/messages`);
  return <BroadcastHub locale={locale}/>;
}

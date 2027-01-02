import { presentationParams } from "@/server/identity/ui-locale";
import {notFound,redirect} from "next/navigation";
import {z} from "zod";
import type {Locale} from "@madrasty/contracts";
import {ReportQueue} from "@/features/comms/ReportQueue";
import {mayManageMessageReports,readMessageReport} from "@/server/comms/moderation";
import {ApiError} from "@/server/http";
import {webSchoolSession} from "@/server/identity/web-session";

export default async function MessageReportsPage({params,searchParams}:{params:Promise<{locale:Locale}>;searchParams:Promise<{report?:string}>}){
  const [{locale},session]=await Promise.all([presentationParams(params),webSchoolSession()]);
  if(!session)redirect(`/${locale}/account/sign-in`);
  const search=await searchParams;
  if(search.report===undefined)redirect(`/${locale}/school/more/notifications`);
  const report=z.uuid().safeParse(search.report);
  if(!report.success||!await mayManageMessageReports(session))notFound();
  try{await readMessageReport({accountId:session.accountId,sessionId:session.sessionId,persona:session.activePersona,assurance:session.assurance,requestId:crypto.randomUUID()},report.data);}
  catch(problem){if(problem instanceof ApiError&&["not_found","forbidden"].includes(problem.code))notFound();throw problem;}
  return <ReportQueue key={report.data} locale={locale} exactReport={report.data}/>;
}

import { presentationParams } from "@/server/identity/ui-locale";
import { notFound, redirect } from "next/navigation";
import { localeSchema } from "@madrasty/contracts";
import { z } from "zod";
import { mayUse } from "@/server/access/capabilities";
import { webSchoolSession } from "@/server/identity/web-session";
import {RouteReadFailure} from "@/ui/AsyncSurface";
import {ApiError} from "@/server/http";
import { FamilyImport } from "@/features/school/FamilyImport";

export default async function FamilyImportPage({ params, searchParams }: {
  params: Promise<{ locale: string }>; searchParams: Promise<{ job?:string }>;
}) {
  const [route, query, session] = await Promise.all([presentationParams(params), searchParams, webSchoolSession()]);
  const locale = localeSchema.safeParse(route.locale);
  if (!locale.success) notFound();
  if (!session) redirect(`/${locale.data}/account/sign-in`);
  let allowed:boolean;
  try{allowed=await mayUse(session,"students.manage");}
  catch(error){return <RouteReadFailure locale={locale.data} denied={error instanceof ApiError&&["unauthenticated","forbidden","not_found"].includes(error.code)}/>;}
  if(!allowed)notFound();
  return <FamilyImport locale={locale.data} job={z.uuid().safeParse(query.job).data} />;
}

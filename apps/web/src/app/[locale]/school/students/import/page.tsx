import { presentationParams } from "@/server/identity/ui-locale";
import { notFound, redirect } from "next/navigation";
import { localeSchema } from "@madrasty/contracts";
import { mayUse } from "@/server/access/capabilities";
import { webSchoolSession } from "@/server/identity/web-session";
import {RouteReadFailure} from "@/ui/AsyncSurface";
import {ApiError} from "@/server/http";

export default async function FamilyImportPage({ params }: {
  params: Promise<{ locale: string }>; searchParams: Promise<{ job?:string }>;
}) {
  const [route, session] = await Promise.all([presentationParams(params), webSchoolSession()]);
  const locale = localeSchema.safeParse(route.locale);
  if (!locale.success) notFound();
  if (!session) redirect(`/${locale.data}/account/sign-in`);
  let allowed:boolean;
  try{allowed=await mayUse(session,"students.manage");}
  catch(error){return <RouteReadFailure locale={locale.data} denied={error instanceof ApiError&&["unauthenticated","forbidden","not_found"].includes(error.code)}/>;}
  if(!allowed)notFound();
  // Retired ordinary UI: do not read/import a bookmarked job. Preserve the authorized server API independently.
  redirect(`/${locale.data}/school/students`);
}

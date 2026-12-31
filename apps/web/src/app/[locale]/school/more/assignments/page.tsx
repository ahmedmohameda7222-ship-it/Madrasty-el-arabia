import { presentationParams } from "@/server/identity/ui-locale";
import { notFound, redirect } from "next/navigation";
import { localeSchema } from "@madrasty/contracts";
import { z } from "zod";
import { webSchoolSession } from "@/server/identity/web-session";
import { mayUseMany, mayProvisionAdmin } from "@/server/access/capabilities";
import { RouteReadFailure } from "@/ui/AsyncSurface";
import { ApiError } from "@/server/http";
import { StaffAssignments } from "@/features/school/StaffAssignments";
import { StaffWorkspace } from "@/features/school/StaffWorkspace";
import { StaffProvisionOnly } from "@/features/school/StaffProvisionOnly";

export default async function AssignmentPage({ params, searchParams }: {
  params: Promise<{ locale: string }>; searchParams: Promise<{ year?:string; class?:string; advanced?:string; staff?:string }>;
}) {
  const [route, query, session] = await Promise.all([presentationParams(params), searchParams, webSchoolSession()]);
  const locale = localeSchema.safeParse(route.locale);
  if (!locale.success) notFound();
  if (!session) redirect(`/${locale.data}/account/sign-in`);
  const failure=(error:unknown)=><RouteReadFailure locale={locale.data} denied={error instanceof ApiError&&["unauthenticated","forbidden","not_found"].includes(error.code)}/>;
  let office:boolean,academic:boolean,staffManagement:boolean;
  try{[office,academic,staffManagement]=await mayUseMany(session,["school.manage","academics.supervise","staff.invite"]);}
  catch(error){return failure(error);}
  if (!office && !academic && !staffManagement) notFound();
  // Invitation managers can provision a teacher, not manage assignments or school data.
  if (!office && !academic) return <StaffProvisionOnly locale={locale.data} />;
  let canCreateAdmin:boolean;
  try{canCreateAdmin=await mayProvisionAdmin(session);}catch(error){return failure(error);}
  const classId = z.uuid().safeParse(query.class).data;
  const yearId = z.uuid().safeParse(query.year).data;
  const staffId=z.uuid().safeParse(query.staff).data;
  if(query.staff&&!staffId)notFound();
  if (query.advanced === "1" && (classId||staffId))
    return <StaffAssignments locale={locale.data} canCreateAdmin={canCreateAdmin} initialYear={yearId} initialClass={classId} initialStaff={staffId} />;
  // Existing class links now resolve to the class itself; avoid duplicate workflows.
  if (classId) redirect(`/${locale.data}/school/more/classes?year=${yearId??""}&class=${classId}`);
  return <StaffWorkspace locale={locale.data} canCreateAdmin={canCreateAdmin} />;
}

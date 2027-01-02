import { presentationParams } from "@/server/identity/ui-locale";
import { redirect } from "next/navigation";
import { directoryIdSchema, type Locale } from "@madrasty/contracts";
import { ContactDirectory,DirectoryRouteRecovery } from "@/features/identity/ContactDirectory";
import { webSchoolSession } from "@/server/identity/web-session";
import { schoolPreferences } from "@/server/identity/preferences";
import { SchoolShell } from "@/ui/Shell";
import { mayUse } from "@/server/access/capabilities";
import { ApiError } from "@/server/http";

export default async function DirectoryPage({ params, searchParams }: {
  params: Promise<{ locale: Locale }>; searchParams: Promise<{ contact?: string }>;
}) {
  const [{ locale }, { contact }, session] = await Promise.all([presentationParams(params),searchParams,webSchoolSession()]);
  if (!session) redirect(`/${locale}/account/sign-in`);
  const [settings,mayManageStudents] = await Promise.allSettled([schoolPreferences(session,locale),mayUse(session,"students.manage")]);
  if(settings.status!=="fulfilled"||mayManageStudents.status!=="fulfilled"){
    const denied=[settings,mayManageStudents].some(result=>result.status==="rejected"&&result.reason instanceof ApiError&&["unauthenticated","forbidden","not_found"].includes(result.reason.code));
    return <DirectoryRouteRecovery locale={locale} failure={denied?"forbidden":"error"}/>;
  }
  const selected = directoryIdSchema.safeParse(contact);
  return <SchoolShell actor={{accountId:session.accountId,sessionId:session.sessionId,persona:session.activePersona,expiresAt:session.expiresAt}} locale={locale}
    theme={settings.value.theme} themeRevision={settings.value.revision} mayManageStudents={mayManageStudents.value}>
    <ContactDirectory locale={locale} contact={selected.data} />
  </SchoolShell>;
}

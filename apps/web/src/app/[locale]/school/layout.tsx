import { presentationParams } from "@/server/identity/ui-locale";
import type { ReactNode } from "react";
import { notFound, redirect } from "next/navigation";
import { localeSchema } from "@madrasty/contracts";
import { webSchoolSession } from "@/server/identity/web-session";
import { schoolPreferences } from "@/server/identity/preferences";
import { RouteReadFailure } from "@/ui/AsyncSurface";
import { dictionary } from "@/i18n";
import { ApiError } from "@/server/http";
import { SchoolShell } from "@/ui/Shell";
import { schoolMenuAccess } from "@/server/access/capabilities";

export default async function SchoolLayout({ children, params }: {
  children: ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const [route, session] = await Promise.all([presentationParams(params), webSchoolSession()]);
  const parsed = localeSchema.safeParse(route.locale);
  if (!parsed.success) notFound();
  const locale = parsed.data;
  if (!session) redirect(`/${locale}/account/sign-in`);
  const actor = { accountId: session.accountId, sessionId: session.sessionId, persona: session.activePersona, expiresAt:session.expiresAt };
  const [settings, access] = await Promise.allSettled([
    schoolPreferences(session, locale),
    session.activePersona === "admin" ? schoolMenuAccess(session) : null,
  ]);
  if(settings.status!=="fulfilled"||access.status!=="fulfilled"){
    const denied=[settings,access].some(result=>result.status==="rejected"&&result.reason instanceof ApiError&&["unauthenticated","forbidden","not_found"].includes(result.reason.code));
    return <main className="public-page profile-route-recovery" dir={locale==="ar"?"rtl":"ltr"}>
      <header className="security-task-header"><h1>{dictionary(locale).school}</h1></header>
      <RouteReadFailure locale={locale} denied={denied}/>
    </main>;
  }
  const capabilities = new Set(access.value?.capabilities);
  const base = `/${locale}/school/more`;
  const ar = locale === "ar";
  const secondary = [
    {show:capabilities.has("school.manage"), href:`${base}/calendar`, label:ar?"السنة الدراسية":"Schuljahr"},
    {show:capabilities.has("students.manage")||capabilities.has("school.manage"), href:`${base}/classes`, label:ar?"الفصول والقيد":"Klassen und Einschreibungen"},
    {show:capabilities.has("attendance.supervise")&&capabilities.has("academics.supervise"), href:`${base}/attendance`, label:ar?"مراجعة الحضور":"Anwesenheit prüfen"},
    {show:capabilities.has("finance.read")||capabilities.has("finance.post"), href:`${base}/finance-reports`, label:ar?"كشف الحساب":"Gebührenübersicht"},
  ].filter(item=>item.show);
  return <SchoolShell personas={session.personas} actor={actor} locale={locale} theme={settings.value.theme} themeRevision={settings.value.revision} mayManageStudents={capabilities.has("students.manage")}
    secondary={secondary.length ? secondary : undefined}>{children}</SchoolShell>;
}

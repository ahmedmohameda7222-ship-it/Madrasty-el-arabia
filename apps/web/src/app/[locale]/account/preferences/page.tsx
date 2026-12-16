import { presentationParams } from "@/server/identity/ui-locale";
import { redirect } from "next/navigation";
import Link from "next/link";
import { RouteReadFailure } from "@/ui/AsyncSurface";
import { Icon } from "@/ui/Icon";
import { dictionary } from "@/i18n";
import { ApiError } from "@/server/http";
import type { Locale } from "@madrasty/contracts";
import { AccountPreferences } from "@/features/identity/AccountPreferences";
import { webSchoolSession } from "@/server/identity/web-session";
import { schoolPreferences } from "@/server/identity/preferences";
import { profileReturn } from "@/ui/contextual-back";
import { SchoolShell } from "@/ui/Shell";
import { mayUse } from "@/server/access/capabilities";

export default async function PreferencesPage({ params, searchParams }: { params: Promise<{ locale: Locale }>; searchParams: Promise<{ returnTo?: string }> }) {
  const [{ locale }, session, {returnTo}] = await Promise.all([presentationParams(params),webSchoolSession(),searchParams]);
  if (!session) redirect(`/${locale}/account/sign-in`);
  const [settings,mayManageStudents] = await Promise.allSettled([schoolPreferences(session,locale),mayUse(session,"students.manage")]);
  if(settings.status!=="fulfilled"||mayManageStudents.status!=="fulfilled"){
    const denied=[settings,mayManageStudents].some(result=>result.status==="rejected"&&result.reason instanceof ApiError&&["unauthenticated","forbidden","not_found"].includes(result.reason.code));
    const text=dictionary(locale);
    return <main className="public-page profile-route-recovery" dir={locale==="ar"?"rtl":"ltr"}>
      <header className="security-task-header"><Link className="plain-button" href={profileReturn(locale,returnTo??null)}><Icon name="back"/>{text.back}</Link>
        <h1>{locale==="ar"?"إعدادات التطبيق":"App-Einstellungen"}</h1></header>
      <RouteReadFailure locale={locale} denied={denied}/>
    </main>;
  }
  return <SchoolShell actor={{accountId:session.accountId,sessionId:session.sessionId,persona:session.activePersona,expiresAt:session.expiresAt}} locale={locale}
    personas={session.personas} theme={settings.value.theme} mayManageStudents={mayManageStudents.value}>
    <AccountPreferences locale={locale} initial={{...settings.value,uiLocale:locale}} session={session} returnTo={profileReturn(locale,returnTo??null)} />
  </SchoolShell>;
}

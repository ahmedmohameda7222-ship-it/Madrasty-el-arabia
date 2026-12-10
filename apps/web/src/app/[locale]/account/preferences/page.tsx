import { presentationParams } from "@/server/identity/ui-locale";
import { redirect } from "next/navigation";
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
  if (session.activePersona === "admin" && session.assurance !== "aal2") redirect(`/${locale}/account/security`);
  const [settings,mayManageStudents] = await Promise.all([schoolPreferences(session,locale),mayUse(session,"students.manage")]);
  return <SchoolShell actor={{accountId:session.accountId,sessionId:session.sessionId,persona:session.activePersona,expiresAt:session.expiresAt}} locale={locale}
    personas={session.personas} theme={settings.theme} mayManageStudents={mayManageStudents}>
    <AccountPreferences locale={locale} initial={{...settings,uiLocale:locale}} session={session} returnTo={profileReturn(locale,returnTo??null)} />
  </SchoolShell>;
}

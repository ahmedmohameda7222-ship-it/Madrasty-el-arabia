import { presentationParams } from "@/server/identity/ui-locale";
import { redirect } from "next/navigation";
import type { Locale } from "@madrasty/contracts";
import { webSchoolSession } from "@/server/identity/web-session";
import { SchoolHeader } from "@/ui/Shell";
import { dictionary } from "@/i18n";
import {profileReturn} from "@/ui/contextual-back";
import { Icon } from "@/ui/Icon";
import { SessionControls } from "@/features/identity/SessionControls";
import { AccountSecurity } from "@/features/identity/SecurityForms";

export default async function SecurityPage({ params, searchParams }: { params: Promise<{ locale: Locale }>; searchParams: Promise<{action?: string;returnTo?:string}> }) {
  const [{ locale }, session] = await Promise.all([presentationParams(params), webSchoolSession()]);
  const search=await searchParams;
  const selected=search.action;
  const returnTo=profileReturn(locale,search.returnTo??null);
  const profileHref=`/${locale}/account/profile?returnTo=${encodeURIComponent(returnTo)}`;
  const action=selected==="email"||selected==="password"?selected:undefined;
  if (!session) redirect(`/${locale}/account/sign-in`);
  return (
    <main className="public-page"><SchoolHeader locale={locale} profileHref={session.activePersona==="admin"&&session.assurance!=="aal2"?undefined:profileHref} />
      {/* This standalone security document is outside the stateful school shell.
          Return by document navigation so an interrupted RSC transition cannot strand the user.
          The destination still performs its full server-side session and MFA checks. */}
      {(session.activePersona !== "admin" || session.assurance === "aal2") &&
        <a className="plain-button more-back-link" href={profileHref}><Icon name="back" />{dictionary(locale).back}</a>}
      {session.activePersona === "admin" && session.assurance !== "aal2" && session.personas.length > 1 && <SessionControls locale={locale} session={session} />}
      <AccountSecurity locale={locale} persona={session.activePersona} assured={session.assurance === "aal2"} action={action} returnTo={search.returnTo?returnTo:undefined} />
    </main>
  );
}

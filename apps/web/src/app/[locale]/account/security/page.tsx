import { presentationParams } from "@/server/identity/ui-locale";
import { redirect } from "next/navigation";
import type { Locale } from "@madrasty/contracts";
import { webSchoolSession } from "@/server/identity/web-session";
import { SchoolHeader } from "@/ui/Shell";
import { dictionary } from "@/i18n";
import {profileReturn} from "@/ui/contextual-back";
import { Icon } from "@/ui/Icon";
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
    <main className="public-page"><SchoolHeader locale={locale} profileHref={profileHref} />
      <a className="plain-button more-back-link" href={profileHref}><Icon name="back" />{dictionary(locale).back}</a>
      <AccountSecurity locale={locale} persona={session.activePersona} action={action} />
    </main>
  );
}

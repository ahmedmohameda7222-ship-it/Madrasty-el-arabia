import { presentationParams } from "@/server/identity/ui-locale";
import { redirect } from "next/navigation";
import type { Locale } from "@madrasty/contracts";
import { webSchoolSession } from "@/server/identity/web-session";
import {profileReturn} from "@/ui/contextual-back";
import {parseProfileCredentialReturn,profileCredentialReturnParams} from "@/features/identity/profile-navigation";
import { AccountSecurity } from "@/features/identity/SecurityForms";

export default async function SecurityPage({ params, searchParams }: { params: Promise<{ locale: Locale }>; searchParams: Promise<{action?: string;returnTo?:string;profileOrigin?:string;profileOffset?:string;profileChildReturn?:string}> }) {
  const [{ locale }, session] = await Promise.all([presentationParams(params), webSchoolSession()]);
  const search=await searchParams;
  const selected=search.action;
  const returnTo=profileReturn(locale,search.returnTo??null);
  const action=selected==="email"||selected==="password"?selected:undefined;
  const origin=parseProfileCredentialReturn(search.profileOrigin,search.profileOffset,search.profileChildReturn);
  const profileHref=`/${locale}/account/profile?returnTo=${encodeURIComponent(returnTo)}`+(origin?.action===action&&origin?`&${profileCredentialReturnParams(origin)}`:"");
  if (!session) redirect(`/${locale}/account/sign-in`);
  return (
    <main className="public-page">
      <AccountSecurity locale={locale} persona={session.activePersona} action={action} backHref={profileHref} />
    </main>
  );
}

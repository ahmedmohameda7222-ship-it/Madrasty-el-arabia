import { presentationParams } from "@/server/identity/ui-locale";
import { redirect } from "next/navigation";
import type { Locale } from "@madrasty/contracts";
import { webSchoolSession } from "@/server/identity/web-session";
import { schoolPreferences } from "@/server/identity/preferences";
import { schoolProfile } from "@/server/identity/profile";
import { mayUse,mayProvisionAdmin } from "@/server/access/capabilities";
import { ApiError } from "@/server/http";
import { SchoolShell } from "@/ui/Shell";
import {profileReturn} from "@/ui/contextual-back";
import { ProfileEditor,ProfileRouteFrame } from "@/features/identity/ProfileEditor";

export default async function ProfilePage({params,searchParams}:{params:Promise<{locale:Locale}>;searchParams:Promise<{returnTo?:string}>}){
  const [{locale},session]=await Promise.all([presentationParams(params),webSchoolSession()]);
  if(!session)redirect(`/${locale}/account/sign-in`);
  const [settings,profile,mayManageStudents,rootAuthority]=await Promise.allSettled([schoolPreferences(session,locale),schoolProfile(session).then(value=>({value,confirmedAt:new Date().toISOString()})),mayUse(session,"students.manage"),mayProvisionAdmin(session)]);
  const backHref=profileReturn(locale,(await searchParams).returnTo??null);
  if(settings.status!=="fulfilled"||profile.status!=="fulfilled"||mayManageStudents.status!=="fulfilled"){
    const denied=[settings,profile,mayManageStudents].some(result=>result.status==="rejected"&&result.reason instanceof ApiError&&["unauthenticated","forbidden","not_found"].includes(result.reason.code));
    const failure=denied?"forbidden":"error";
    // Do not mount a shell with invented rights or theme, or serialize any
    // partially read private record into the recovery branch.
    return <ProfileRouteFrame locale={locale} failure={failure} backHref={backHref}/>;
  }
  return <ProfileRouteFrame locale={locale} backHref={backHref}>
    <SchoolShell actor={{accountId:session.accountId,sessionId:session.sessionId,persona:session.activePersona,expiresAt:session.expiresAt}}
      locale={locale} personas={session.personas} theme={settings.value.theme} themeRevision={settings.value.revision} mayManageStudents={mayManageStudents.value}>
      <ProfileEditor locale={locale} initial={profile.value.value} initialConfirmedAt={profile.value.confirmedAt} staffSettings={{initial:{...settings.value,uiLocale:locale},session,returnTo:backHref}} adminRole={session.activePersona==="admin"&&rootAuthority.status==="fulfilled"?(rootAuthority.value?"root":"admin"):undefined}/>
    </SchoolShell>
  </ProfileRouteFrame>;
}

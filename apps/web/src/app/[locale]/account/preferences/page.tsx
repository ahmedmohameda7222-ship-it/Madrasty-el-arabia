import { presentationParams } from "@/server/identity/ui-locale";
import { redirect } from "next/navigation";
import type { Locale } from "@madrasty/contracts";
import { webSchoolSession } from "@/server/identity/web-session";
import { profileReturn } from "@/ui/contextual-back";
export default async function PreferencesPage({params,searchParams}:{params:Promise<{locale:Locale}>;searchParams:Promise<{returnTo?:string}>}){
 const [{locale},session,{returnTo}]=await Promise.all([presentationParams(params),webSchoolSession(),searchParams]);
 if(!session)redirect(`/${locale}/account/sign-in`);
 redirect(`/${locale}/account/profile?returnTo=${encodeURIComponent(profileReturn(locale,returnTo??null))}`);
}

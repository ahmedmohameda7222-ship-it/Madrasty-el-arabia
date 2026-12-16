import { presentationParams } from "@/server/identity/ui-locale";
import { redirect } from "next/navigation";
import type { Locale } from "@madrasty/contracts";
import { Exams } from "@/features/academics/Exams";
import { webSchoolSession } from "@/server/identity/web-session";

export default async function ExamPage({params}:{params:Promise<{locale:Locale}>}){
  const [{locale},session]=await Promise.all([presentationParams(params),webSchoolSession()]);
  if(!session)redirect(`/${locale}/account/sign-in`);
  // Admin academic monitoring has a dedicated published-only read view.
  if(session.activePersona==="admin")redirect(`/${locale}/school/more/oversight`);
  return <Exams locale={locale}/>;
}

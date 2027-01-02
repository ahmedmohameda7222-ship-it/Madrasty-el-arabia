import {presentationParams} from "@/server/identity/ui-locale";
import {notFound,redirect} from "next/navigation";
import type {Locale} from "@madrasty/contracts";
import {TeacherUnterricht} from "@/features/academics/TeacherUnterricht";
import {webSchoolSession} from "@/server/identity/web-session";
export default async function TeacherUnterrichtPage({params}:{params:Promise<{locale:Locale}>}){
 const [{locale},session]=await Promise.all([presentationParams(params),webSchoolSession()]);
 if(!session)redirect(`/${locale}/account/sign-in`);
 if(session.activePersona!=="teacher")notFound();
 return <TeacherUnterricht locale={locale}/>;
}

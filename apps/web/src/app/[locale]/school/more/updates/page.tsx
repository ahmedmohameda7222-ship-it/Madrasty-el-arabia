import {presentationParams} from "@/server/identity/ui-locale";
import type {Locale} from "@madrasty/contracts";
import {CommunicationFeed} from "@/features/comms/CommunicationHub";
export default async function UpdatesPage({params}:{params:Promise<{locale:Locale}>}){
 const {locale}=await presentationParams(params);
 return <CommunicationFeed locale={locale}/>;
}

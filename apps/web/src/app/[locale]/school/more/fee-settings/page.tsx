import {FinanceNavigation} from "@/features/finance/FinanceNavigation";
import { presentationParams } from "@/server/identity/ui-locale";
import {notFound,redirect} from "next/navigation";
import {z} from "zod";
import {billingMonth,financeFamilyKey,type Locale} from "@madrasty/contracts";
import css from "@/features/finance/FinanceWorkspace.module.css";
import {FeeSettings,FeeSettingsHeading} from "@/features/finance/FeeSettings";
import { mayUseMany} from "@/server/access/capabilities";
import {webSchoolSession} from "@/server/identity/web-session";

export default async function FeeSettingsPage({params,searchParams}:{
  params:Promise<{locale:Locale}>;searchParams:Promise<{student?:string;family?:string;period?:string}>;
}){
  const [{locale},query,session]=await Promise.all([presentationParams(params),searchParams,webSchoolSession()]);
  if(!session)redirect(`/${locale}/account/sign-in`);
  const [billing,bank,read,post]=await mayUseMany(session,["finance.issue","bank.configure","finance.read","finance.post"]);
  if(!billing&&!bank)notFound();
  const student=z.uuid().safeParse(query.student).data;
  if(query.student&&(!student||!billing))notFound();
  const family=financeFamilyKey.safeParse(query.family).data,period=billingMonth.safeParse(query.period).data;
  const payerReturnHref=student&&family?`/${locale}/school/more/invoices?view=families&family=${family}${period?"&period="+period:""}`:undefined;
  return <><FinanceNavigation locale={locale} section="settings" read={read} post={post} issue={billing} bank={bank}/><div className={`${css.workspace} ${css.narrowForm} auth-form`}>
    <FeeSettingsHeading locale={locale} bank={bank}/>
    {billing&&<FeeSettings key={query.student??"settings"} locale={locale} student={student} payerReturnHref={payerReturnHref}/>}
  </div></>;
}

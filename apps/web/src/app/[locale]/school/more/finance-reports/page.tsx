import {withActor} from "@/server/db/scoped";
import { presentationParams } from "@/server/identity/ui-locale";
import {notFound,redirect} from "next/navigation";
import {z} from "zod";
import {billingMonth,financeReportStatus,schoolDateSchema,type Locale} from "@madrasty/contracts";
import {FinanceReports} from "@/features/finance/FinanceReports";
import { mayUseMany} from "@/server/access/capabilities";
import {webSchoolSession} from "@/server/identity/web-session";

export default async function FinanceReportsPage({params,searchParams}:{
  params:Promise<{locale:Locale}>;searchParams:Promise<{student?:string;period?:string;status?:string;asOf?:string}>;
}){
  const [{locale},query,session]=await Promise.all([presentationParams(params),searchParams,webSchoolSession()]);
  if(!session)redirect(`/${locale}/account/sign-in`);
  const staff=session.activePersona==="admin";
  let canPost=false,canIssue=false,canBank=false;
  if(session.activePersona!=="guardian"){
    const [read,post,issue,bank]=await mayUseMany(session,["finance.read","finance.post","finance.issue","bank.configure"]);
    if(!read&&!post)notFound();
    canPost=post;canIssue=issue;canBank=bank;
  }
  const schoolMonth=staff?await withActor({requestId:crypto.randomUUID(),accountId:session.accountId,sessionId:session.sessionId,persona:session.activePersona,assurance:session.assurance},async tx=>{
    const [row]=await tx<{month:string|null}[]>`select to_char(app.billing_school_month(),'YYYY-MM') as month`;return row?.month??undefined;
  }):undefined;
  return <><FinanceReports locale={locale} staff={staff} canPost={canPost} canIssue={canIssue} canBank={canBank} schoolMonth={schoolMonth} initial={{
    studentId:z.uuid().safeParse(query.student).data,period:billingMonth.safeParse(query.period).data??schoolMonth,
    status:financeReportStatus.safeParse(query.status).data,asOf:schoolDateSchema.safeParse(query.asOf).data,
  }}/></>;
}

import {FamilyFinance} from "@/features/finance/FamilyFinance";
import {withActor} from "@/server/db/scoped";
import {FinanceNavigation} from "@/features/finance/FinanceNavigation";
import { presentationParams } from "@/server/identity/ui-locale";
import {notFound,redirect} from "next/navigation";
import {z} from "zod";
import {billingMonth,financeFamilyKey,type Locale} from "@madrasty/contracts";
import {InvoiceDetails} from "@/features/finance/InvoiceDetails";
import { mayUseMany} from "@/server/access/capabilities";
import {webSchoolSession} from "@/server/identity/web-session";

export default async function InvoicesPage({params,searchParams}:{
  params:Promise<{locale:Locale}>;searchParams:Promise<{invoice?:string;student?:string;period?:string;state?:string;q?:string;family?:string;view?:string;childCursor?:string;returnChild?:string;returnFamily?:string;from?:string}>;
}){
  const [{locale},query,session]=await Promise.all([presentationParams(params),searchParams,webSchoolSession()]);
  if(!session)redirect(`/${locale}/account/sign-in`);
  if(session.activePersona==="guardian"&&query.invoice&&!z.uuid().safeParse(query.invoice).success)notFound();
  if(session.activePersona==="guardian"&&!query.invoice){
    const back=new URLSearchParams();
    const student=z.uuid().safeParse(query.student).data,period=billingMonth.safeParse(query.period).data,child=z.uuid().safeParse(query.returnChild).data;
    if(student)back.set("student",student);if(period)back.set("period",period);if(child)back.set("returnChild",child);
    if(query.returnFamily==="1")back.set("returnFamily","1");if(query.from==="home")back.set("from","home");
    if(["finance-history","finance-home-history","finance-home"].includes(query.view??""))back.set("view",query.view!);
    else if(query.state==="history"||query.state==="paid"||query.state==="cancelled")back.set("view",query.from==="home"?"finance-home-history":"finance-history");
    redirect(`/${locale}/school/more/finance-reports${back.size?"?"+back:""}`);
  }
  const [canPost,canIssue,read,bank]=await mayUseMany(session,["finance.post","finance.issue","finance.read","bank.configure"]);
  if(session.activePersona!=="guardian"&&!read&&!canIssue&&!canPost)notFound();
  const family=financeFamilyKey.safeParse(query.family).data;
  const period=billingMonth.safeParse(query.period).data;
  const staff=session.activePersona==="admin";
  const defaultFamily=staff&&!query.invoice&&!query.student&&query.view!=="all"&&(query.view==="families"||!!family);
  const schoolMonth=period??(staff&&!query.invoice?await withActor({requestId:crypto.randomUUID(),accountId:session.accountId,sessionId:session.sessionId,persona:session.activePersona,assurance:session.assurance},async tx=>{
    const [row]=await tx<{month:string|null}[]>`select to_char(app.billing_school_month(),'YYYY-MM') as month`;
    return row?.month??null;
  }):null);
  if(staff&&!query.invoice&&!schoolMonth)notFound();
  return <>{session.activePersona!=="guardian"&&<FinanceNavigation locale={locale} section="invoices" read={read} post={canPost} issue={canIssue} bank={bank}/>}{defaultFamily?<FamilyFinance key={family??"families"} locale={locale} family={family} period={period} schoolMonth={schoolMonth!} canIssue={canIssue} initialChildCursor={z.uuid().safeParse(query.childCursor).data} initialState={query.state} initialQuery={typeof query.q==="string"?query.q:""}/>:<InvoiceDetails family={staff?family:undefined} key={JSON.stringify([query.invoice,query.student,query.period,query.state,query.q])} locale={locale} staff={session.activePersona!=="guardian"} canPost={canPost} canIssue={canIssue} invoice={z.uuid().safeParse(query.invoice).data}
    student={z.uuid().safeParse(query.student).data} period={period??(staff&&!query.invoice?schoolMonth??undefined:undefined)} initialState={query.state} initialQuery={typeof query.q==="string"?query.q:""}/>}</>;
}

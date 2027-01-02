import {FinanceNavigation} from "@/features/finance/FinanceNavigation";
import { presentationParams } from "@/server/identity/ui-locale";
import {notFound,redirect} from "next/navigation";
import {z} from "zod";
import {billingMonth,invoiceState,type Locale} from "@madrasty/contracts";
import {Cashbook} from "@/features/finance/Cashbook";
import {ReceiptDetails} from "@/features/finance/ReceiptDetails";
import { mayUseMany} from "@/server/access/capabilities";
import {webSchoolSession} from "@/server/identity/web-session";

export default async function ReceiptsPage({params,searchParams}:{
  params:Promise<{locale:Locale}>;searchParams:Promise<{account?:string;receipt?:string;state?:string;view?:string;month?:string;invoice?:string;period?:string;q?:string;student?:string;listState?:string;receiptRows?:string;returnFinanceOverview?:string;returnChild?:string;returnFamily?:string;returnCashbook?:string;from?:string}>;
}){
  const [{locale},query,session]=await Promise.all([presentationParams(params),searchParams,webSchoolSession()]);
  if(!session)redirect(`/${locale}/account/sign-in`);
  const id=z.uuid().safeParse(query.receipt).data;
  const invoice=z.uuid().safeParse(query.invoice).data,back=new URLSearchParams();
  if(invoice){back.set("invoice",invoice);const period=billingMonth.safeParse(query.period).data,student=z.uuid().safeParse(query.student).data;if(period)back.set("period",period);if(student)back.set("student",student);if(query.state==="open"||query.state==="applied"||invoiceState.safeParse(query.state).success)back.set("state",query.state!);if(typeof query.q==="string")back.set("q",query.q.slice(0,100));}
  const returnHref=invoice?`/${locale}/school/more/invoices?${back.toString()}`:undefined;
  if(session.activePersona==="guardian"&&id){
    const overview=new URLSearchParams();
    const period=billingMonth.safeParse(query.period).data,student=z.uuid().safeParse(query.student).data,child=z.uuid().safeParse(query.returnChild).data;
    if(period)overview.set("period",period);
    if(student)overview.set("student",student);
    if(child)overview.set("returnChild",child);
    if(query.returnFamily==="1")overview.set("returnFamily","1");
    if(["finance-history","finance-home-history","finance-home"].includes(query.view??""))overview.set("view",query.view!);if(query.from==="home")overview.set("from","home");
    // Invoice links carry the exact caller. The overview flag belongs to that
    // invoice's own Back action; a receipt must not skip the open invoice.
    if(invoice){
      if(child)back.set("returnChild",child);
      if(query.returnFamily==="1")back.set("returnFamily","1");
      if(query.returnFinanceOverview==="1")back.set("returnFinanceOverview","1");
      if(["finance-history","finance-home-history","finance-home"].includes(query.view??""))back.set("view",query.view!);if(query.from==="home")back.set("from","home");
    }
    const guardianReturn=invoice?`/${locale}/school/more/invoices?${back.toString()}`
      :query.returnFinanceOverview==="1"?`/${locale}/school/more/finance-reports${overview.size?"?"+overview.toString():""}`:undefined;
    return <ReceiptDetails locale={locale} id={id} staff={false} returnHref={guardianReturn}/>;
  }
  const [read,post,issue,bank]=await mayUseMany(session,["finance.read","finance.post","finance.issue","bank.configure"]);
  if(!read&&!post)notFound();
  const cashbookReturnMonth=billingMonth.safeParse(query.month).data;
  const account=query.account==="cash"||query.account==="bank"?query.account:undefined;
  const cashbookReturn=`/${locale}/school/more/receipts?view=cashbook${cashbookReturnMonth?"&month="+cashbookReturnMonth:""}${account?"&account="+account:""}`;
  if(id)return <><FinanceNavigation locale={locale} section="cash" read={read} post={post} issue={issue} bank={bank}/><ReceiptDetails locale={locale} id={id} staff returnHref={returnHref??cashbookReturn}/></>;
  if(query.view!=="cashbook")redirect(cashbookReturn);
  return <><FinanceNavigation locale={locale} section="cash" read={read} post={post} issue={issue} bank={bank}/><Cashbook locale={locale} initialMonth={cashbookReturnMonth} initialAccount={account==="bank"?"bank":"cash"}/></>;
}

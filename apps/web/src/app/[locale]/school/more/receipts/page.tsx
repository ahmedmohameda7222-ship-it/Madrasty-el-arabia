import {CashBrowseTabs,FinanceNavigation} from "@/features/finance/FinanceNavigation";
import { presentationParams } from "@/server/identity/ui-locale";
import {notFound,redirect} from "next/navigation";
import {z} from "zod";
import {billingMonth,invoiceState,receiptState,type Locale} from "@madrasty/contracts";
import {Cashbook} from "@/features/finance/Cashbook";
import {Reconciliation} from "@/features/finance/Reconciliation";
import {ReceiptDetails} from "@/features/finance/ReceiptDetails";
import { mayUseMany} from "@/server/access/capabilities";
import {webSchoolSession} from "@/server/identity/web-session";

export default async function ReceiptsPage({params,searchParams}:{
  params:Promise<{locale:Locale}>;searchParams:Promise<{receipt?:string;state?:string;view?:string;month?:string;invoice?:string;period?:string;q?:string;student?:string;listState?:string;receiptRows?:string;returnFinanceOverview?:string;returnChild?:string;returnFamily?:string;returnCashbook?:string}>;
}){
  const [{locale},query,session]=await Promise.all([presentationParams(params),searchParams,webSchoolSession()]);
  if(!session)redirect(`/${locale}/account/sign-in`);
  const id=z.uuid().safeParse(query.receipt).data;
  const invoice=z.uuid().safeParse(query.invoice).data,back=new URLSearchParams();
  if(invoice){back.set("invoice",invoice);const period=billingMonth.safeParse(query.period).data,student=z.uuid().safeParse(query.student).data;if(period)back.set("period",period);if(student)back.set("student",student);if(query.state==="open"||invoiceState.safeParse(query.state).success)back.set("state",query.state!);if(typeof query.q==="string")back.set("q",query.q.slice(0,100));}
  const returnHref=invoice?`/${locale}/school/more/invoices?${back.toString()}`:undefined;
  if(session.activePersona==="guardian"&&id){
    const overview=new URLSearchParams();
    const period=billingMonth.safeParse(query.period).data,student=z.uuid().safeParse(query.student).data,child=z.uuid().safeParse(query.returnChild).data;
    if(period)overview.set("period",period);
    if(student)overview.set("student",student);
    if(child)overview.set("returnChild",child);
    if(query.returnFamily==="1")overview.set("returnFamily","1");
    // Invoice links carry the exact caller. The overview flag belongs to that
    // invoice's own Back action; a receipt must not skip the open invoice.
    if(invoice){
      if(child)back.set("returnChild",child);
      if(query.returnFamily==="1")back.set("returnFamily","1");
      if(query.returnFinanceOverview==="1")back.set("returnFinanceOverview","1");
    }
    const guardianReturn=invoice?`/${locale}/school/more/invoices?${back.toString()}`
      :query.returnFinanceOverview==="1"?`/${locale}/school/more/finance-reports${overview.size?"?"+overview.toString():""}`:undefined;
    return <ReceiptDetails locale={locale} id={id} staff={false} returnHref={guardianReturn}/>;
  }
  const [read,post,issue,bank]=await mayUseMany(session,["finance.read","finance.post","finance.issue","bank.configure"]);
  if(!read&&!post)notFound();
  const receiptBack=new URLSearchParams();
  const listState=receiptState.safeParse(query.listState).data;
  if(listState)receiptBack.set("state",listState);
  if(id&&query.receiptRows&&/^(?:[1-9][0-9]?|100)$/.test(query.receiptRows)){
    receiptBack.set("focusReceipt",id);receiptBack.set("receiptRows",query.receiptRows);
  }
  const receiptBrowseReturn=`/${locale}/school/more/receipts${receiptBack.size?"?"+receiptBack:""}`;
  const cashbookReturnMonth=billingMonth.safeParse(query.month).data;
  const cashbookReturn=query.returnCashbook==="1"&&cashbookReturnMonth?`/${locale}/school/more/receipts?view=cashbook&month=${cashbookReturnMonth}`:undefined;
  if(id)return <><FinanceNavigation locale={locale} section="cash" read={read} post={post} issue={issue} bank={bank}/><ReceiptDetails locale={locale} id={id} staff returnHref={returnHref??cashbookReturn??receiptBrowseReturn}/></>;
  const cash=query.view==="cashbook";
  return <><FinanceNavigation locale={locale} section="cash" read={read} post={post} issue={issue} bank={bank}/><div className="auth-form">
    <CashBrowseTabs locale={locale} cash={cash}/>
    {cash?<Cashbook locale={locale} initialMonth={billingMonth.safeParse(query.month).data}/>:<Reconciliation locale={locale} enabled={post} initialState={receiptState.safeParse(query.state).data}/>}
  </div></>;
}

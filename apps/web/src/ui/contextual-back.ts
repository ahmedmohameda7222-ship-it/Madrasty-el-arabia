export type BackContext = {
  locale: "ar" | "de";
  guardianFallback?: boolean;
  child?: string;
  schoolClass?: { year: string; id: string };
  communication?: "chat" | "feed" | "calendar" | "home";
};

export function contextualBack(context: BackContext, search: Pick<URLSearchParams, "get">) {
  const {locale, child, schoolClass, communication}=context;
  const base=`/${locale}/school`;
  const reportYear=search.get("returnReportYear"),reportChild=search.get("returnReportChild");
  const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  if(reportYear&&reportChild&&uuid.test(reportYear)&&uuid.test(reportChild))return {kind:"report",href:base+"/more/reports?child="+reportChild+"&yearId="+reportYear} as const;
  if(child)return {kind:"child" as const,href:`${base}/children?child=${child}`};
  if(search.get("returnFamily")==="1")return {kind:"family" as const,href:`${base}/children`};
  if(communication==="home")return {kind:"home" as const,href:`${base}/home`};
  if(communication==="feed")return {kind:"updates" as const,href:`${base}/more/updates`};
  if(communication) {
    const params=new URLSearchParams();
    if(communication==="calendar") {
      for(const key of ["month","day","classId","view"]) {
        const value=search.get(key);
        if(value)params.set(key,value);
      }
    } else params.set("section",communication);
    return {kind:communication==="calendar"?"calendar" as const:"communication" as const,href:`${base}/${communication==="calendar"?"calendar":"messages"}${params.size?"?"+params:""}`};
  }
  if(schoolClass)return {kind:"class" as const,href:`${base}/more/classes?year=${schoolClass.year}&class=${schoolClass.id}`};
  if(context.guardianFallback)return {kind:"family" as const,href:`${base}/children`};
  return {kind:"more" as const,href:`${base}/more`};
}

const returnKeys=new Set(["asOf","guardian","student","link","child","class","date","thread","section","announcement","yearId","returnReportYear","returnReportChild","month","day","weekOf","weekDay","classId","view","item","add","batchId","invite","year","returnChild","returnFamily","returnToClass","id","period","receipt","status","q","from","notice","page","fromFamily","studentQuery","guardianQuery","family","returnStudent","kind"]);
/** Only same-school authenticated routes; never return to auth, callback or an external URL. */
export function profileReturn(locale:"ar"|"de",value:string|null):string{
 const home=`/${locale}/school/home`;
 if(!value||value.length>2400||!/^\/(ar|de)\/(school\/[a-zA-Z0-9/-]+|directory|staff\/(access|invitations))(?:\?|$)/.test(value))return home;
 try{
  const url=new URL(value,"https://school.invalid");
  if(url.origin!=="https://school.invalid"||url.hash||url.pathname.includes("//")||value.includes("\\"))return home;
  const path=url.pathname.replace(/^\/(ar|de)\//,`/${locale}/`);
  if(!/^\/(ar|de)\/(school\/[a-zA-Z0-9/-]+|directory|staff\/(access|invitations))$/.test(path))return home;
  const params=new URLSearchParams();
  const invoiceContext=path===`/${locale}/school/more/invoices`;
  const dateContext=path===`/${locale}/school/more/reports`||path===`/${locale}/school/more/attendance`||new RegExp(`^/${locale}/school/children/[a-fA-F0-9-]{36}/attendance$`).test(path);
  const inboxContext=path===`/${locale}/school/messages`;
  for(const [key,val] of url.searchParams)if((returnKeys.has(key)||invoiceContext&&["invoice","state","returnFinanceOverview"].includes(key)||dateContext&&key==="to"||inboxContext&&["archived","filter"].includes(key))&&val.length<=256)params.append(key,val);
  return path+(params.size?"?"+params:"");
 }catch{return home}
}

/** Detail back is an internal invoice-list route; never copy arbitrary redirect destinations. */
export function invoiceListReturn(locale: "ar" | "de", search: Pick<URLSearchParams, "get">): string {
  const params = new URLSearchParams();
  for (const key of ["student", "period", "state", "q", "returnChild", "returnFamily", "family", "view"]) {
    const value = search.get(key);
    if (value) params.set(key, value);
  }
  const overview=search.get("returnFinanceOverview")==="1";
  if(overview){params.delete("state");params.delete("q");}
  return `/${locale}/school/more/${overview?"finance-reports":"invoices"}${params.size ? "?" + params.toString() : ""}`;
}

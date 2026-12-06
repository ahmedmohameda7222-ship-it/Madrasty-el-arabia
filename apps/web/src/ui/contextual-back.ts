export type BackContext = {
  locale: "ar" | "de";
  child?: string;
  schoolClass?: { year: string; id: string };
  communication?: "chat" | "feed" | "calendar";
};

export function contextualBack(context: BackContext, search: Pick<URLSearchParams, "get">) {
  const {locale, child, schoolClass, communication}=context;
  const base=`/${locale}/school`;
  if(child)return {kind:"child" as const,href:`${base}/children?child=${child}`};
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
  return {kind:"more" as const,href:`${base}/more`};
}

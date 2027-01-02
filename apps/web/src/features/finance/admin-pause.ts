import type {EnrollmentStop,Locale} from "@madrasty/contracts";
export const adminPauseLabels={de:{current:"Dieser Monat",next:"Nächster Monat",history:"Verlauf",pause:"Pause",resume:"Wiederaufnahme ab",recordedResume:"Erfasster Wiederaufnahmemonat",indefinite:"Unbefristet",legacy:"Älterer Antrag · Klärung erforderlich",legacyOnly:"Älterer Antrag",approved:"Pause erfasst",withdrawn:"Zurückgezogen",rejected:"Abgelehnt",empty:"Keine erfassten Teilnahmepausen",unknown:"Nicht bestätigt"},ar:{current:"هذا الشهر",next:"الشهر القادم",history:"السجل",pause:"التوقف",resume:"استئناف المشاركة من",recordedResume:"شهر الاستئناف المسجّل",indefinite:"لأجل غير محدد",legacy:"طلب سابق يحتاج إلى قرار",legacyOnly:"طلب سابق",approved:"توقف مسجّل",withdrawn:"تم السحب",rejected:"مرفوض",empty:"لا توجد فترات توقف مسجّلة",unknown:"غير مؤكد"}} as const;
export function monthLabel(month:string,locale:Locale){return new Intl.DateTimeFormat(locale==="ar"?"ar-EG":"de-DE",{month:"long",year:"numeric",timeZone:"UTC"}).format(new Date(month+"-01T12:00:00Z"));}
function next(month:string){const [year,m]=month.split("-").map(Number);return m===12?(year<9999?String(year+1).padStart(4,"0")+"-01":undefined):String(year).padStart(4,"0")+"-"+String(m+1).padStart(2,"0");}
export function pauseStatus(item:EnrollmentStop,locale:Locale){const labels=adminPauseLabels[locale];return item.state==="pending"?(item.canDecide?labels.legacy:labels.legacyOnly):labels[item.state];}
export function resumeFact(item:EnrollmentStop,locale:Locale){
  const labels=adminPauseLabels[locale];
  if(item.state!=="approved")return undefined;
  if(!item.endMonthExclusive)return {label:labels.resume,value:labels.indefinite};
  if(item.duration==="one_month"&&next(item.startMonth)===item.endMonthExclusive)return {label:labels.resume,value:new Intl.DateTimeFormat(locale==="ar"?"ar-EG":"de-DE",{day:"2-digit",month:"2-digit",year:"numeric",timeZone:"UTC"}).format(new Date(item.endMonthExclusive+"-01T12:00:00Z"))};
  return {label:labels.recordedResume,value:monthLabel(item.endMonthExclusive,locale)};
}
export function groupPauseRows(items:EnrollmentStop[],month?:string){
  const uniq=[...new Map(items.map(item=>[item.id,item])).values()];const groups=new Map<string,EnrollmentStop[]>();
  for(const item of uniq){const key=month??item.startMonth;const group=groups.get(key)??[];group.push(item);groups.set(key,group);}
  return [...groups.entries()].sort(([a],[b])=>b.localeCompare(a));
}

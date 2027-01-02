"use client";

import {type EnrollmentStop,type Locale} from "@madrasty/contracts";
import {ConfirmedAt} from "@/ui/RecordValues";
import css from "./FinanceWorkspace.module.css";

export const stopCopy={
  ar:{
    filterStatus:"عرض",nextMonth:"توقفات الشهر القادم",history:"كل السجلات",allStudents:"كل الطلاب",loading:"جارٍ التحميل",more:"عرض المزيد",discardEdit:"تجاهل التغييرات؟",keepEditing:"متابعة التعديل",discardChanges:"تجاهل التغييرات",childUnavailable:"اختار طالب من القائمة المتاحة.",
    title:"التوقف المؤقت",staffTitle:"فترات التوقف",newRequest:"تسجيل توقف مؤقت",child:"الطالب",last:"آخر شهر حضور",
    start:"يبدأ الوقف من",end:"القيد يستأنف من",indefinite:"لأجل غير محدد",one_month:"شهر واحد",duration:"مدة الوقف",
    reason:"سبب الطلب",note:"ملاحظة القرار",preview:"مراجعة",edit:"تعديل",submit:"إبلاغ المدرسة بالتوقف",withdraw:"سحب الطلب",
    confirm:"تأكيد",all:"كل الحالات",pending:"بانتظار القرار",withdrawn:"تم سحب الطلب",approved:"تم تسجيل التوقف",rejected:"تم رفض الطلب",
    approve:"الموافقة على الطلب",reject:"رفض الطلب",back:"عودة",choose:"اختار طالب",review:"المراجعة المالية",
    open:"مفتوحة",waived:"اتسوت الرسوم",retained:"الرسوم مستمرة",reviewTitle:"تسويات وقف القيد",
    original:"الرسوم وقت الإصدار",collectible:"الرسوم المستحقة",originalPaid:"المخصص وقت الموافقة",activePaid:"المخصص الآن",
    waiver:"تسوية الرسوم بالكامل",keep:"استمرار الرسوم الإضافية",reasonFinance:"سبب التسوية",confirmResolution:"اعتماد التسوية",
    refund:"تسجيل مبلغ مرتجع بالفعل",refundDate:"تاريخ رد المبلغ",refundRef:"مرجع إثبات رد المبلغ",refundAmount:"المبلغ المرتجع",
    verifyRefund:"أكدت رد المبلغ خارج التطبيق",refundHint:"سجّل رد المبلغ بعد تنفيذه وتأكيده خارج التطبيق.",
    originalReceipt:"الإيصال الأصلي",funds:"المبالغ المستلمة",unapplyFirst:"افتح الإيصال لفك التخصيص الأصلي قبل التسوية.",
    unallocated:"المتاح للتسوية",evidence:"إثبات التصرف في المبلغ",reallocation:"إعادة تخصيص مثبتة",refundProof:"إثبات رد المبلغ",
    saved:"تم الحفظ",pauseSaved:"تم تسجيل التوقف المؤقت",stale:"تغيّر الطلب أو الرصيد. راجع البيانات المحدّثة.",adjustment:"تم تسجيل تسوية مرتبطة بالفاتورة",
    refundSaved:"تم تسجيل رد المبلغ خارجيًا",dismiss:"إغلاق",missingEvidence:"راجع كل إيصال وأضف إثبات للمبلغ المخصص منه بالكامل.",
  },
  de:{
    filterStatus:"Ansicht",nextMonth:"Pausen im nächsten Monat",history:"Alle Einträge",allStudents:"Alle Schüler",loading:"Wird geladen",more:"Weitere anzeigen",discardEdit:"Änderung verwerfen?",keepEditing:"Weiter bearbeiten",discardChanges:"Änderung verwerfen",childUnavailable:"Wähle einen Schüler aus der verfügbaren Liste.",
    title:"Teilnahmepause",staffTitle:"Teilnahmepausen",newRequest:"Teilnahme pausieren",child:"Schüler",
    last:"Letzter Teilnahmemonat",start:"Beginn der Pause",end:"Wiederaufnahme ab",indefinite:"Unbefristet",one_month:"Ein Monat",
    duration:"Dauer der Pause",reason:"Begründung",note:"Vermerk zur Entscheidung",preview:"Prüfen",edit:"Bearbeiten",
    submit:"Pause mitteilen",withdraw:"Antrag zurückziehen",confirm:"Bestätigen",all:"Alle Status",pending:"Entscheidung ausstehend",
    withdrawn:"Zurückgezogen",approved:"Pause erfasst",rejected:"Abgelehnt",approve:"Antrag genehmigen",reject:"Antrag ablehnen",
    back:"Zurück",choose:"Schüler auswählen",review:"Finanzielle Klärung",open:"Offen",waived:"Gebühren aufgehoben",
    retained:"Gebühren bleiben bestehen",reviewTitle:"Gebühren bei Teilnahmepausen",original:"Gebühren bei Ausstellung",
    collectible:"Einziehbare Gebühren",originalPaid:"Zuordnung bei Genehmigung",activePaid:"Aktuelle Zuordnung",
    waiver:"Gebühren vollständig aufheben",keep:"Zusatzgebühren beibehalten",reasonFinance:"Begründung der Klärung",
    confirmResolution:"Klärung bestätigen",refund:"Bereits erfolgte Erstattung erfassen",refundDate:"Erstattungsdatum",
    refundRef:"Referenz des Erstattungsnachweises",refundAmount:"Erstatteter Betrag",verifyRefund:"Externe Erstattung bestätigt",
    refundHint:"Erfassen Sie die Erstattung nach dem extern bestätigten Geldeingang beim Empfänger.",
    originalReceipt:"Ursprünglicher Beleg",funds:"Erhaltene Beträge",unapplyFirst:"Öffnen Sie den Beleg und lösen Sie die ursprüngliche Zuordnung.",
    unallocated:"Verfügbarer Betrag",evidence:"Nachweis der Mittelverwendung",reallocation:"Belegte Neuzuordnung",
    refundProof:"Erstattungsnachweis",saved:"Gespeichert",pauseSaved:"Teilnahmepause erfasst",stale:"Antrag oder Saldo hat sich geändert. Bitte erneut prüfen.",
    adjustment:"Gebührenkorrektur zur Rechnung erfasst",refundSaved:"Externe Erstattung erfasst",dismiss:"Schließen",
    missingEvidence:"Für jeden Beleg den gesamten zugeordneten Betrag nachweisen.",
  },
};

export function nextBillingMonth(month:string){
  const [year,part]=month.split("-").map(Number);
  if(part===12)return year<9999?String(year+1).padStart(4,"0")+"-01":undefined;
  return String(year).padStart(4,"0")+"-"+String(part+1).padStart(2,"0");
}

export function StopMonths({locale,last,start,end,grouped=false}:{locale:Locale;last:string;start:string;end:string|null;grouped?:boolean}){
  const text=stopCopy[locale];
  if(grouped)return <dl className="guardian-stop-months">
    <div><dt>{text.last}</dt><dd><bdi>{last}</bdi></dd></div>
    <div><dt>{text.start}</dt><dd><bdi>{start}</bdi></dd></div>
    <div><dt>{text.duration}</dt><dd>{end?text.one_month:text.indefinite}</dd></div>
    {end&&<div><dt>{text.end}</dt><dd><bdi>{end}</bdi></dd></div>}
  </dl>;
  return <dl className="account-values">
    <dt>{text.last}</dt><dd><bdi>{last}</bdi></dd>
    <dt>{text.start}</dt><dd><bdi>{start}</bdi></dd>
    <dt>{text.duration}</dt><dd>{end?text.one_month:text.indefinite}</dd>
    {end&&<><dt>{text.end}</dt><dd><bdi>{end}</bdi></dd></>}
  </dl>;
}

export function StopFacts({locale,item,grouped=false}:{locale:Locale;item:EnrollmentStop;grouped?:boolean}){
  const text=stopCopy[locale];
  return <>
    <header className={css.stopDetailIdentity}>
      <h2 id="stop-detail-student" tabIndex={-1}><bdi>{item.studentName}</bdi></h2>
      <small><bdi>{item.studentNumber}</bdi></small>
      <span className={css.stopQueueStatus}>{text[item.state]}</span>
    </header>
    <StopMonths locale={locale} last={item.lastAttendanceMonth} start={item.startMonth} end={item.endMonthExclusive} grouped={grouped}/>
    <p>{text.reason} · <bdi>{item.reason}</bdi></p>
    {item.note&&<p>{text.note} · <bdi>{item.note}</bdi></p>}
    <ConfirmedAt locale={locale} value={item.resolvedAt??item.createdAt}/>
  </>;
}

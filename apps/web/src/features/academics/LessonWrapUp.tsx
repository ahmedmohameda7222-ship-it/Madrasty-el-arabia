"use client";
import {useEffect,useState,type ReactNode} from "react";
import Link from "next/link";
import {activityEntry,attendanceClasses,attendanceSheetSchema,homeworkEntry,schoolDateSchema,teachingEntry,timetableTodaySchema,type CurriculumOffering,type Locale} from "@madrasty/contracts";
import {NativeButton} from "@/ui/NativeControls";
import {useTimetableRead} from "@/features/school/timetable/shared";
import {useAcademicPage,guardianAcademicDate} from "./shared";
import {lessonDaySlice} from "./lesson-day-summary";

const teaching=teachingEntry.array(),activities=activityEntry.array(),homework=homeworkEntry.array();
const copy={ar:{title:"متابعة إنهاء الحصة",date:"تاريخ السجلات",attendance:"الحضور اليومي للفصل",teaching:"سجل الشرح",activity:"الأنشطة",homework:"الواجبات",notes:"ملاحظات المعلم (داخل المدرسة)",family:"معاينة ما يمكن للأسرة رؤيته",linkedPublication:"العنوان المنشور المرتبط بسجل الحصة؛ قد يعرض حساب الأسرة إصدارًا أحدث.",maximum:"الدرجة القصوى",unknown:"لا يمكن التحقق من هذا الجزء الآن.",loading:"جارٍ تحميل هذا الجزء",unavailable:"غير متاح لهذا الحساب في هذا التاريخ",partial:"تم تحميل جزء من السجلات؛ العدد المعروض ليس إجماليًا.",records:"سجلات مؤكدة لهذا التاريخ",none:"لا توجد سجلات لهذا التاريخ في النطاق المخوّل",more:"تحميل المزيد لهذا التاريخ",retry:"إعادة المحاولة",refresh:"تحديث الملخص",closed:"ليس يومًا دراسيًا للفصل",approved:"كشف معتمد",open:"كشف مفتوح",unstarted:"الكشف لم يبدأ",unmarked:"غير مسجل",present:"حاضر",late:"متأخر",absent:"غائب",attendanceOpen:"راجع كشف الحضور",private:"محتوى الشرح داخلي. يمكن للأسرة المخوّلة رؤية تاريخ الحصة وعنوان الدرس المنشور، إن وجد. لا تُعرض الملاحظات الداخلية.",titleUnavailable:"عنوان منشور مؤكد غير متاح في هذا السجل",activityFamily:"تظهر نتيجة النشاط للأسرة المخوّلة فقط بعد تسجيل نتيجتها للطالب.",homeworkFamily:"عنوان وتعليمات الواجب وتاريخ التسليم تظهر للأسرة المخوّلة من تاريخ التكليف أو الانضمام اللاحق.",independent:"ملخص حسب الفصل والمادة والتاريخ، وليس إغلاقًا جماعيًا. الحضور يومي للفصل وليس لهذه الحصة وحدها. النشاط والواجب اختياريان ويُحفظ كل جزء بشكل مستقل.",dateRequired:"اختر تاريخًا صحيحًا"},de:{title:"Unterricht nachbereiten",date:"Datum der Einträge",attendance:"Tagesanwesenheit der Klasse",teaching:"Unterrichtsdokumentation",activity:"Aktivitäten",homework:"Hausaufgaben",notes:"Lehrkraftnotizen (schulintern)",family:"Vorschau der für Familien sichtbaren Angaben",linkedPublication:"Veröffentlichter Titel zum Unterrichtseintrag; Familien können eine neuere veröffentlichte Fassung sehen.",maximum:"Höchstpunktzahl",unknown:"Dieser Teil kann derzeit nicht bestätigt werden.",loading:"Dieser Teil wird geladen",unavailable:"Für dieses Konto an diesem Datum nicht verfügbar",partial:"Nur ein Teil der Liste ist geladen; die Anzahl ist nicht vollständig.",records:"Bestätigte Einträge an diesem Datum",none:"Keine Einträge an diesem Datum im berechtigten Umfang",more:"Weitere Einträge für dieses Datum laden",retry:"Erneut versuchen",refresh:"Übersicht aktualisieren",closed:"Kein Unterrichtstag für diese Klasse",approved:"Bestätigte Anwesenheit",open:"Offene Anwesenheitsliste",unstarted:"Anwesenheitsliste nicht begonnen",unmarked:"Nicht erfasst",present:"Anwesend",late:"Verspätet",absent:"Abwesend",attendanceOpen:"Anwesenheitsliste ansehen",private:"Unterrichtsnotizen sind schulintern. Berechtigte Familien können das Unterrichtsdatum und gegebenenfalls den veröffentlichten Titel sehen, nicht die internen Notizen.",titleUnavailable:"Kein eindeutig bestätigter veröffentlichter Titel in diesem Eintrag",activityFamily:"Die berechtigte Familie sieht das Ergebnis einer Aktivität erst, wenn es für das Kind erfasst wurde.",homeworkFamily:"Berechtigte Familien sehen Titel, Aufgabe und Abgabetermin ab dem Ausgabedatum bzw. späteren Klasseneintritt.",independent:"Übersicht nach Klasse, Fach und Datum, kein gemeinsamer Abschluss. Anwesenheit gilt für den ganzen Klassentag, nicht für diese einzelne Stunde. Aktivität und Hausaufgabe sind optional; jeder Teil wird getrennt gespeichert.",dateRequired:"Gültiges Datum auswählen"}} as const;

type DatedRow={id:string;offeringId:string};
function Records<T extends DatedRow>({locale,title,page,offering,day,date,version,available,render,scopeProof=()=>true}:{locale:Locale;title:string;page:ReturnType<typeof useAcademicPage<T>>;offering:string;day:string;date:(row:T)=>string;version:number;available:boolean;render:(row:T)=>ReactNode;scopeProof?:(row:T)=>boolean}){
 const t=copy[locale],value=page.visible;
 const current=available&&!!value&&value.refresh===version&&!value.error&&!page.busy&&page.notice===undefined;
 const result=current&&value.items?.every(scopeProof)?lessonDaySlice(value.items,offering,day,value.cursor,date):undefined;
 const denied=value?.error!==undefined&&typeof value.error==="object"&&value.error!==null&&"status" in value.error&&[401,403,404].includes(Number(value.error.status));
 return <section className="native-surface auth-form" aria-label={title}><h3>{title}</h3>
  {!available?<p>{t.unavailable}</p>:value?.error||page.notice!==undefined||current&&!result?<><p role="status">{denied?t.unavailable:t.unknown}</p>{!denied&&<NativeButton onClick={page.retry} disabled={page.busy}>{t.retry}</NativeButton>}</>:
  !current||!result?<p role="status">{t.loading}</p>:<>
    <p>{result.complete&&result.matches.length===0?t.none:`${t.records}: ${new Intl.NumberFormat(locale).format(result.matches.length)}`}</p>
    {result.matches.map(row=><div key={row.id}>{render(row)}</div>)}
    {!result.complete&&<><p>{t.partial}</p><NativeButton disabled={page.busy} onClick={()=>void page.more()}>{t.more}</NativeButton></>}
  </>}
 </section>;
}
export function LessonWrapUp({locale,offering,scopeReady,revision,blocked=false,initialDate}:{locale:Locale;offering:CurriculumOffering;scopeReady:boolean;revision:number;blocked?:boolean;initialDate?:string}){
 const t=copy[locale],id=offering.id;
 const validInitial=schoolDateSchema.safeParse(initialDate).success&&!!initialDate&&initialDate>=offering.yearStart&&initialDate<offering.yearEnd?initialDate:undefined;
 const [opened,setOpened]=useState(!!validInitial),[selected,setSelected]=useState<string|undefined>(validInitial),[refresh,setRefresh]=useState(0);
 const version=revision+refresh;
 // The official school clock supplies the initial date. Subsequent record
 // refreshes belong to that selected day: they must not temporarily clear the
 // date and abort every independently revalidating record request.
 const schoolDay=useTimetableRead(opened&&scopeReady?"/school/timetable?view=today":null,timetableTodaySchema,revision);
 const today=!schoolDay.pending&&!schoolDay.value?.error&&schoolDay.value?.readRevision===revision?schoolDay.value?.data?.date??undefined:undefined;
 useEffect(()=>{
  if(opened&&scopeReady&&selected===undefined&&today&&today>=offering.yearStart&&today<offering.yearEnd)setSelected(today);
 },[opened,scopeReady,selected,today,offering.yearStart,offering.yearEnd]);
 const day=selected??today;
 const valid=schoolDateSchema.safeParse(day).success&&!!day&&day>=offering.yearStart&&day<offering.yearEnd;
 const permitted=opened&&scopeReady&&valid;
 const base=`?offeringId=${encodeURIComponent(id)}&limit=25`;
 const logs=useAcademicPage(permitted&&offering.canLog?`/academics/teaching-log${base}`:null,teaching,version,true,true);
 const acts=useAcademicPage(permitted&&offering.canGrade?`/academics/activities${base}`:null,activities,version,true,true);
 const works=useAcademicPage(permitted&&(offering.canPlan||offering.canGrade)?`/academics/homework${base}`:null,homework,version,true,true);
 const classes=useTimetableRead(permitted?`/attendance/classes?date=${day}`:null,attendanceClasses,version);
 const catalog=classes.value?.data;
 const catalogCurrent=permitted&&!classes.pending&&!classes.value?.error&&classes.value?.readRevision===version&&!!catalog&&catalog.date===day&&new Set(catalog.classes.map(row=>row.id)).size===catalog.classes.length;
 const classAllowed=catalogCurrent&&!!catalog&&catalog.classes.some(row=>row.id===offering.classId);
 const attendance=useTimetableRead(classAllowed?`/attendance/classes/${offering.classId}/days/${day}`:null,attendanceSheetSchema,version);
 const sheet=attendance.value?.data;
 const currentSheet=classAllowed&&!attendance.pending&&!attendance.value?.error&&attendance.value?.readRevision===version&&!!sheet&&sheet.classroom.id===offering.classId&&sheet.yearId===offering.yearId&&sheet.schoolDate===day&&new Set(sheet.rows.map(r=>r.id)).size===sheet.rows.length&&Object.values(sheet.counts).reduce((sum,n)=>sum+n,0)===sheet.rows.length;
 const labelDate=(value:string)=>guardianAcademicDate(locale,value);
 const number=(n:number)=>new Intl.NumberFormat(locale).format(n);
 return <section className="auth-card auth-form" data-lesson-wrap-up data-lesson-wrap-version={version}><NativeButton aria-expanded={opened} disabled={blocked} onClick={()=>setOpened(value=>!value)}>{t.title}</NativeButton>
 {!opened?null:<><p><bdi>{offering.classCode} · {locale==="ar"?offering.classNameAr:offering.classNameDe}</bdi></p>
  <label>{t.date}<input aria-label={t.date} type="date" min={offering.yearStart} max={offering.yearEnd} value={day??""} disabled={blocked} onChange={event=>setSelected(event.target.value)}/></label>
  <NativeButton disabled={blocked} onClick={()=>setRefresh(n=>n+1)}>{t.refresh}</NativeButton>
  <details><summary>{locale==="ar"?"كيف يتم حفظ المتابعة؟":"Wie wird die Nachbereitung gespeichert?"}</summary><p>{t.independent}</p></details>
  {!scopeReady?<p>{t.unknown}</p>:!valid||!day?<p>{t.dateRequired}</p>:<>
   <section className="native-surface auth-form" aria-label={t.attendance}><h3>{t.attendance}</h3>
    {classes.value?.error||attendance.value?.error||(!classes.pending&&!!catalog&&!catalogCurrent)||(!attendance.pending&&!!sheet&&!currentSheet)?<><p role="status">{t.unknown}</p><NativeButton disabled={blocked} onClick={()=>setRefresh(n=>n+1)}>{t.retry}</NativeButton></>:
      !catalogCurrent?<p>{t.loading}</p>:!classAllowed?<p>{t.unavailable}</p>:!currentSheet||!sheet?<p>{t.loading}</p>:<>
       <p>{!sheet.teachingDay?t.closed:t[sheet.state]}</p>
       {sheet.id&&<p>{t.unmarked}: {number(sheet.counts.unmarked)} · {t.present}: {number(sheet.counts.present)} · {t.late}: {number(sheet.counts.late)} · {t.absent}: {number(sheet.counts.absent_unexcused+sheet.counts.absent_excused)}</p>}
       {!blocked&&<Link className="plain-button native-button" href={`/${locale}/school/attendance?class=${offering.classId}&date=${day}`}>{t.attendanceOpen}</Link>}
      </>}
   </section>
   <Records locale={locale} title={t.teaching} page={logs} offering={id} day={day} date={row=>row.actualDate} version={version} available={offering.canLog} render={row=><><p>{t.family}: <bdi>{labelDate(row.actualDate)}</bdi> · <bdi>{row.lessonVersionId?(locale==="ar"?row.planTitleAr||row.planTitleDe:row.planTitleDe||row.planTitleAr)||t.titleUnavailable:t.titleUnavailable}</bdi></p>{row.lessonVersionId&&<p>{t.linkedPublication}</p>}<details><summary>{t.notes}</summary><p dir="auto" style={{whiteSpace:"pre-wrap",overflowWrap:"anywhere"}}>{row.deliveredNotes}</p></details></>}/>
   <p>{t.private}</p>
   <Records locale={locale} title={t.activity} page={acts} offering={id} day={day} date={row=>row.date} version={version} available={offering.canGrade} scopeProof={row=>row.classId===offering.classId} render={row=><div><p dir="auto">{row.title}</p><p>{t.maximum}: <bdi>{new Intl.NumberFormat(locale,{maximumFractionDigits:4}).format(row.maxScore)}</bdi></p></div>}/><p>{t.activityFamily}</p>
   <Records locale={locale} title={t.homework} page={works} offering={id} day={day} date={row=>row.issuedOn} version={version} available={offering.canPlan||offering.canGrade} scopeProof={row=>row.classId===offering.classId&&row.yearId===offering.yearId} render={row=><><p><bdi>{row.title}</bdi> · <bdi>{labelDate(row.dueOn)}</bdi></p><details><summary>{t.family}</summary><p dir="auto" style={{whiteSpace:"pre-wrap",overflowWrap:"anywhere"}}>{row.instructions}</p></details></>}/><p>{t.homeworkFamily}</p>
  </>}
 </>}
 </section>;
}

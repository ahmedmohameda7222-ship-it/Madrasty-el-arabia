"use client";

import {useCallback,useEffect,useLayoutEffect,useRef,useState,type FormEvent,type RefObject} from "react";
import {useSearchParams} from "next/navigation";
import {z} from "zod";
import {unterrichtDay,unterrichtWorkspace,unterrichtSave,unterrichtReceipt,lessonAttendanceDay,attendanceSheetSchema,attendanceClasses,schoolDateSchema,type Locale} from "@madrasty/contracts";
import {ApiResponseError,requestApi} from "@/api/client";
import {useSchoolCommand} from "@/api/commands";
import {useAccountScope} from "@/ui/AccountScope";
import {NativeButton,NativeActionGroup,NativeScopeSelect,NativeSurface} from "@/ui/NativeControls";
import {AsyncSurface} from "@/ui/AsyncSurface";
import {ActiveTask} from "@/ui/ScreenMode";
import {SchoolLink} from "@/ui/SchoolLink";
import {dictionary} from "@/i18n";
import {TimetableRead,useTimetableRead,timetableError,minutes} from "@/features/school/timetable/shared";
import {useAcademicDraftExit,type AcademicDraftExitGate} from "./shared";
import {dayValid,exactOccurrence,exactPlan,occurrenceKey,planKey,receiptIdentity,sameOccurrence} from "./unterricht-model";
import css from "./TeacherUnterricht.module.css";

type Day=z.infer<typeof unterrichtDay>;type Workspace=z.infer<typeof unterrichtWorkspace>;type Occurrence=Day["occurrences"][number];type Save=z.infer<typeof unterrichtSave>;
const words={de:{heading:"Unterricht",today:"Heute",planning:"Planung",day:"Unterrichtstag",show:"Anzeigen",noLessons:"Für diesen Tag sind keine berechtigten Unterrichtsstunden verfügbar.",back:"Alle Unterrichtsstunden",empty:"Noch nicht geplant",planned:"Geplant",delivered:"Unterricht dokumentiert",title:"Titel für Familien",body:"Unterrichtsinhalt für Familien",language:"Originalsprache",translation:"Übersetzung hinzufügen",internal:"Interne Notiz (optional)",privateNote:"Nur für berechtigte Lehrkräfte und Verwaltung. Nicht für Familien.",plan:"Plan veröffentlichen",deliver:"Unterricht bestätigen",correct:"Unterricht korrigieren",review:"Angaben prüfen",confirm:"Bestätigen",edit:"Angaben ändern",cancel:"Abbrechen",existing:"Vorhandenen Unterrichtsplan verwenden",newPlan:"Neuen Inhalt erstellen",attendance:"Anwesenheit",attendanceOpen:"Anwesenheit öffnen",historic:"Frühere tägliche Anwesenheit",homework:"Hausaufgabe anlegen",history:"Frühere Unterrichtseinträge",activities:"Frühere Aktivitäten",unavailable:"Dieser Eintrag ist derzeit nicht verfügbar.",refresh:"Erneut laden",saved:"Unterricht gespeichert.",changed:"Der Unterrichtseintrag wurde geändert. Bitte laden Sie den aktuellen Stand."},ar:{heading:"التدريس",today:"اليوم",planning:"التخطيط",day:"اليوم الدراسي",show:"عرض",noLessons:"لا توجد حصص متاحة لهذا اليوم ضمن صلاحياتك.",back:"كل الحصص",empty:"غير مخطط",planned:"مخطط",delivered:"تم توثيق الحصة",title:"العنوان للأسرة",body:"محتوى الدرس للأسرة",language:"لغة النص الأصلي",translation:"إضافة ترجمة",internal:"ملاحظة داخلية (اختيارية)",privateNote:"للمعلمين المخولين والإدارة فقط. لا تظهر للأسرة.",plan:"نشر الخطة",deliver:"تأكيد تدريس الحصة",correct:"تصحيح سجل التدريس",review:"مراجعة البيانات",confirm:"تأكيد",edit:"تعديل البيانات",cancel:"إلغاء",existing:"استخدام خطة درس موجودة",newPlan:"إنشاء محتوى جديد",attendance:"الحضور",attendanceOpen:"فتح الحضور",historic:"سجل الحضور اليومي السابق",homework:"إضافة واجب",history:"سجلات التدريس السابقة",activities:"الأنشطة السابقة",unavailable:"هذا السجل غير متاح حاليًا.",refresh:"إعادة التحميل",saved:"تم حفظ التدريس.",changed:"تغير سجل الحصة. يرجى تحميل البيانات الحالية."}} as const;
const dates=(locale:Locale,date:string)=>new Intl.DateTimeFormat(locale==="de"?"de-DE":"ar-EG",{dateStyle:"full",timeZone:"UTC"}).format(new Date(date+"T12:00:00Z"));
const subject=(locale:Locale,row:Occurrence)=>locale==="ar"?row.subjectNameAr:row.subjectNameDe;
const period=(row:Occurrence)=>`${minutes(row.start)}–${minutes(row.end)}`;
function routeChange(changes:Record<string,string|undefined>){const query=new URLSearchParams(location.search);for(const [key,value] of Object.entries(changes))if(value)query.set(key,value);else query.delete(key);window.history.replaceState(null,"",location.pathname+(query.size?"?"+query:""));}
const readError=(message:string)=>new ApiResponseError(422,"unavailable",message);
export function TeacherUnterricht({locale}:{locale:Locale}){
 const actor=useAccountScope(),t=words[locale],query=useSearchParams(),gate=useRef<AcademicDraftExitGate|null>(null);
 const dateParam=query.get("date"),slotParam=query.get("slot"),date=schoolDateSchema.safeParse(dateParam).data,slot=z.uuid().safeParse(slotParam).data;
 const invalid=!!dateParam&&!date||slotParam!==null&&(!slot||!date);
 const planning=query.get("view")==="plan";
 const [refresh,setRefresh]=useState(0),[draftDate,setDraftDate]=useState<string>(),[notice,setNotice]=useState("");
 useEffect(()=>setDraftDate(undefined),[date,planning]);
 useEffect(()=>{const reload=()=>{if(!gate.current?.dirty&&!gate.current?.pending)setRefresh(n=>n+1)};window.addEventListener("focus",reload);window.addEventListener("online",reload);return()=>{window.removeEventListener("focus",reload);window.removeEventListener("online",reload)}},[]);
 const validate=useCallback(async(path:`/${string}`,read:(path:`/${string}`)=>ReturnType<typeof requestApi<Day>>)=>{const {data}=await read(path);if(!dayValid(data,date))throw readError("error.unavailable");return data;},[date]);
 const result=useTimetableRead(!invalid&&actor.persona==="teacher"?`/academics/unterricht${date?`?date=${encodeURIComponent(date)}`:""}`:null,unterrichtDay,refresh,validate);
 const current=!!result.value?.data&&!result.pending&&!result.value.error&&result.value.readRevision===refresh;
 function navigate(changes:Record<string,string|undefined>,origin?:HTMLElement){const go=()=>{setNotice("");routeChange(changes)};if(gate.current)gate.current.requestExit(go,origin);else go();}
 if(actor.persona!=="teacher"||invalid)return <AsyncSurface locale={locale} state={{kind:"forbidden"}}/>;
 return <section className={css.root} data-teacher-unterricht><h1>{t.heading}</h1>{notice&&<p role="status">{notice}</p>}
  <TimetableRead locale={locale} result={result} showRefresh shape="roster">{data=>{
   const selected=slot?exactOccurrence(data.occurrences,slot,data.date):undefined;
   if(slot)return <>{selected?<>{query.get("from")==="timetable"?<SchoolLink className="plain-button native-button" href={`/${locale}/school/more/timetable?weekOf=${selected.date}`}>{locale==="ar"?"العودة إلى الجدول الأسبوعي":"Zurück zum Wochenplan"}</SchoolLink>:<NativeButton onClick={event=>navigate({slot:undefined,from:undefined,view:data.date!==data.schoolDate?"plan":planning?"plan":undefined},event.currentTarget)}>{t.back}</NativeButton>}<UnterrichtDetail key={occurrenceKey(selected)} locale={locale} occurrence={selected} authority={current} gate={gate} version={refresh} saved={()=>{setNotice(t.saved);setRefresh(n=>n+1)}}/></>:current?<AsyncSurface locale={locale} state={{kind:"forbidden"}}/>:<AsyncSurface locale={locale} state={{kind:"initialLoading",shape:"detail"}}/>}</>;
   return <><NativeActionGroup className={css.tabs}><NativeButton variant={!planning?"primary":"secondary"} aria-pressed={!planning} disabled={!current} onClick={event=>navigate({view:undefined,date:undefined,slot:undefined,from:undefined},event.currentTarget)}>{t.today}</NativeButton><NativeButton variant={planning?"primary":"secondary"} aria-pressed={planning} disabled={!current} onClick={event=>navigate({view:"plan",date:data.date,slot:undefined,from:undefined},event.currentTarget)}>{t.planning}</NativeButton></NativeActionGroup>
    {planning?<form className={css.date} onSubmit={event=>{event.preventDefault();const valid=schoolDateSchema.safeParse(draftDate??data.date);if(valid.success&&current)navigate({date:valid.data,view:"plan",slot:undefined},event.currentTarget)}}><label>{t.day}<input aria-label={t.day} type="date" value={draftDate??data.date} onChange={event=>setDraftDate(event.target.value)} required/></label><NativeButton type="submit" disabled={!current}>{t.show}</NativeButton></form>:<time dateTime={data.date}>{dates(locale,data.date)}</time>}
    {data.occurrences.length?<ul className="group-list" data-unterricht-occurrences>{[...data.occurrences].sort((a,b)=>a.start-b.start||a.slotId.localeCompare(b.slotId)).map(row=><li key={occurrenceKey(row)}><button type="button" className={css.row} aria-disabled={!current||undefined} onClick={event=>{if(current)navigate({date:row.date,slot:row.slotId,view:planning?"plan":undefined},event.currentTarget)}}><span><strong><bdi>{subject(locale,row)}</bdi></strong><small><bdi dir="ltr">{period(row)}</bdi> · <bdi>{row.classCode} · {row.roomCode}</bdi></small><span className={css.status} data-state={row.state}>{t[row.state]}</span></span><span aria-hidden="true">{locale==="ar"?"‹":"›"}</span></button></li>)}</ul>:<AsyncSurface locale={locale} state={{kind:"empty",message:t.noLessons}}/>}
    {current&&<details className={css.legacy}><summary>{t.history}</summary><div className={css.links}><SchoolLink className="plain-button native-button" href={`/${locale}/school/more/curriculum?legacy=1`}>{t.history}</SchoolLink><SchoolLink className="plain-button native-button" href={`/${locale}/school/more/academics?legacy=1`}>{t.activities}</SchoolLink></div></details>}
   </>;
  }}</TimetableRead>
 </section>;
}
function UnterrichtDetail({locale,occurrence,authority,version,gate,saved}:{locale:Locale;occurrence:Occurrence;authority:boolean;version:number;gate:RefObject<AcademicDraftExitGate|null>;saved:()=>void}){
 const t=words[locale],[retry,setRetry]=useState(0),[editing,setEditing]=useState(false);
 const validate=useCallback(async(path:`/${string}`,read:(path:`/${string}`)=>ReturnType<typeof requestApi<Workspace>>)=>{const {data}=await read(path);if(!sameOccurrence(data.occurrence,occurrence)||new Set(data.attachablePlans.map(planKey)).size!==data.attachablePlans.length)throw readError("error.unavailable");return data;},[occurrence.slotId,occurrence.date,occurrence.offeringId,occurrence.assignmentId,occurrence.classId]);
 const result=useTimetableRead(`/academics/unterricht/${occurrence.slotId}?date=${occurrence.date}`,unterrichtWorkspace,version+retry,validate,false,!authority);
 const current=authority&&!result.pending&&!result.value?.error&&result.value?.readRevision===version+retry&&!!result.value.data;
 return <section className={css.detail} data-unterricht-detail={occurrence.slotId}>
  <h2><bdi>{subject(locale,occurrence)}</bdi></h2><p className={css.support}><time dateTime={occurrence.date}>{dates(locale,occurrence.date)}</time> · <bdi dir="ltr">{period(occurrence)}</bdi> · <bdi>{occurrence.classCode} · {occurrence.roomCode} · {occurrence.teacherName}</bdi></p>
  <TimetableRead locale={locale} result={result} shape="detail" showRefresh>{workspace=><>
   <span className={css.status} data-state={workspace.occurrence.state}>{t[workspace.occurrence.state]}</span>
   {!editing&&<LessonAttendanceLink locale={locale} occurrence={workspace.occurrence} authority={current} version={version+retry}/>}
   <UnterrichtEditor key={occurrenceKey(workspace.occurrence)} locale={locale} workspace={workspace} current={current} gate={gate} onEditing={setEditing} reload={()=>{setRetry(n=>n+1)}} saved={saved}/>
   {!editing&&current&&(workspace.occurrence.canPlan||workspace.occurrence.canEditContent)&&<SchoolLink className="plain-button native-button" href={`/${locale}/school/more/homework?${new URLSearchParams({offering:workspace.occurrence.offeringId,date:workspace.occurrence.date,create:"1",...(workspace.content?{lesson:workspace.content.lessonId}:{})})}`}>{t.homework}</SchoolLink>}
  </>}</TimetableRead>
 </section>;
}
function LessonAttendanceLink({locale,occurrence,authority,version}:{locale:Locale;occurrence:Occurrence;authority:boolean;version:number}){
 const t=words[locale],validate=useCallback(async(path:`/${string}`,read:(path:`/${string}`)=>ReturnType<typeof requestApi<z.infer<typeof lessonAttendanceDay>>>)=>{const{data}=await read(path);if(data.schoolDate!==occurrence.date||data.lessons.some(row=>row.schoolDate!==occurrence.date))throw readError("error.unavailable");return data;},[occurrence.date]);
 const mode=useTimetableRead(authority?`/attendance/lesson-day?date=${occurrence.date}`:null,lessonAttendanceDay,version,validate);
 const ready=authority&&!mode.pending&&!mode.value?.error&&mode.value?.readRevision===version&&!!mode.value.data;
 const data=ready?mode.value?.data:undefined,old=data?.active===false,history=!!data?.active&&!!data.cutoverDate&&occurrence.date<data.cutoverDate;
 const oldSheet=useTimetableRead(old?`/attendance/classes/${occurrence.classId}/days/${occurrence.date}`:null,attendanceSheetSchema,version);
 const oldReady=old&&!oldSheet.pending&&!oldSheet.value?.error&&oldSheet.value?.readRevision===version&&oldSheet.value.data?.classroom.id===occurrence.classId&&oldSheet.value.data.schoolDate===occurrence.date;
 const historicalClasses=useTimetableRead(history?`/attendance/classes?date=${occurrence.date}`:null,attendanceClasses,version);
 const historyReady=history&&!historicalClasses.pending&&!historicalClasses.value?.error&&historicalClasses.value?.readRevision===version&&historicalClasses.value.data?.date===occurrence.date&&historicalClasses.value.data.classes.some(row=>row.id===occurrence.classId);
 const lesson=data?.active&&!history?data.lessons.find(row=>row.slotId===occurrence.slotId&&row.classId===occurrence.classId&&row.schoolDate===occurrence.date&&row.teaching&&row.state!=="cancelled"):undefined;
 const state=lesson?.state??(oldReady?oldSheet.value?.data?.state:undefined);
 const stateLabel=state?({de:{unstarted:"Nicht erfasst",open:"Offen",approved:"Bestätigt",cancelled:"Ausgefallen"},ar:{unstarted:"غير مسجل",open:"مفتوح",approved:"معتمد",cancelled:"ملغاة"}}[locale][state]):undefined;
 const href=lesson?`/${locale}/school/attendance?class=${occurrence.classId}&date=${occurrence.date}&slot=${occurrence.slotId}`:oldReady?`/${locale}/school/attendance?class=${occurrence.classId}&date=${occurrence.date}`:historyReady?`/${locale}/school/more/attendance/history?class=${occurrence.classId}&from=${occurrence.date}&to=${occurrence.date}`:undefined;
 return <div className={css.summaryRow} data-unterricht-attendance><span><strong>{t.attendance}</strong>{stateLabel&&<span className={css.status} data-state={state}>{stateLabel}</span>}{historyReady&&<small>{t.historic}</small>}</span>
  {href?<SchoolLink className="plain-button native-button" href={href}>{historyReady?t.historic:t.attendanceOpen}</SchoolLink>:<small className={css.support}>{!ready&&!mode.value?.error?dictionary(locale).loading:t.unavailable}</small>}
  {mode.value?.error!==undefined&&!(mode.value.error instanceof ApiResponseError&&[401,403,404].includes(mode.value.error.status))&&<NativeButton onClick={mode.retry}>{t.refresh}</NativeButton>}
 </div>;
}

type EditorFields={sourceLanguage:"ar"|"de";titleAr:string;bodyAr:string;titleDe:string;bodyDe:string;internalNote:string};
function contentFields(locale:Locale,content?:Workspace["content"]|Workspace["attachablePlans"][number]|null):EditorFields{
 return {sourceLanguage:content?.sourceLanguage??locale,titleAr:content?.titleAr??"",bodyAr:content?.bodyAr??"",titleDe:content?.titleDe??"",bodyDe:content?.bodyDe??"",internalNote:content&&"internalNote" in content?content.internalNote:""};
}
function PublicContent({locale,fields}:{locale:Locale;fields:EditorFields}){
 const localized=locale==="ar"?{title:fields.titleAr,body:fields.bodyAr}:{title:fields.titleDe,body:fields.bodyDe};
 const original=fields.sourceLanguage==="ar"?{title:fields.titleAr,body:fields.bodyAr}:{title:fields.titleDe,body:fields.bodyDe};
 const content=localized.title&&localized.body?localized:original;
 return <><h3 dir="auto">{content.title}</h3><p className={css.publicBody} dir="auto">{content.body}</p></>;
}
function UnterrichtEditor({locale,workspace,current,gate,reload,saved,onEditing}:{locale:Locale;workspace:Workspace;current:boolean;gate:RefObject<AcademicDraftExitGate|null>;reload:()=>void;saved:()=>void;onEditing:(editing:boolean)=>void}){
 const actor=useAccountScope(),t=words[locale],labels=dictionary(locale),command=useSchoolCommand(actor.persona);
 const [task,setTask]=useState<{mode:"plan"|"deliver";base:Workspace}>(),[fields,setFields]=useState<EditorFields>(()=>contentFields(locale,workspace.content)),[attach,setAttach]=useState(""),[review,setReview]=useState<Save>(),[busy,setBusy]=useState(false),[error,setError]=useState("");
 const flight=useRef(false),heading=useRef<HTMLHeadingElement>(null),identity=`${actor.accountId}:${actor.sessionId}:${actor.persona}`,live=useRef({identity,current,workspace});live.current={identity,current,workspace};
 const initial=task?contentFields(locale,task.base.content):contentFields(locale,workspace.content);
 const dirty=!!task&&(!!review||!!attach||Object.keys(initial).some(key=>initial[key as keyof EditorFields]!==fields[key as keyof EditorFields]));
 const {requestExit,dialog,asking}=useAcademicDraftExit({locale,gate,active:!!task,dirty,busy,flight,pendingNote:()=>setError(labels.pending)});
 const chosen=task&&!task.base.content?exactPlan(task.base.attachablePlans,attach):undefined;
 const base=task?.base.occurrence,allowed=!!base&&current&&sameOccurrence(base,workspace.occurrence)&&base.revision===workspace.occurrence.revision&&
   (task?.mode==="plan"?workspace.occurrence.canPlan&&workspace.occurrence.state!=="delivered":workspace.occurrence.canDeliver);
 const canEdit=!!task?.base.occurrence.canEditContent;
 const chosenCurrent=!attach||!!chosen&&workspace.attachablePlans.some(plan=>planKey(plan)===planKey(chosen));
 const parsed=task&&unterrichtSave.safeParse({date:base!.date,revision:base!.revision,mode:task.mode,...fields,...(chosen?{existingLessonId:chosen.lessonId,existingPublicationId:chosen.publicationId}:{})});
 const ready=!!parsed&&parsed.success&&allowed&&chosenCurrent;
 useLayoutEffect(()=>{onEditing(!!task)},[!!task,onEditing]);
 useLayoutEffect(()=>{if(task)heading.current?.focus({preventScroll:true})},[!!task,!!review]);
 function begin(mode:"plan"|"deliver"){
  if(!current||actor.persona!=="teacher"||!(mode==="plan"?workspace.occurrence.canPlan&&workspace.occurrence.state!=="delivered":workspace.occurrence.canDeliver))return;
  setTask({mode,base:workspace});setFields(contentFields(locale,workspace.content));setAttach("");setReview(undefined);setError("");
 }
 function close(){setTask(undefined);setAttach("");setReview(undefined);setError("")}
 function choose(key:string){if(!task||!canEdit||!allowed||task.base.content)return;const plan=exactPlan(task.base.attachablePlans,key);if(key&&!plan)return;setAttach(key);setFields(contentFields(locale,plan));}
 async function submit(event:FormEvent){
  event.preventDefault();if(!task||!base||flight.current||asking||actor.persona!=="teacher"||!ready||!parsed?.success)return;
  if(!review){setReview(parsed.data);setError("");return;}
  if(JSON.stringify(review)!==JSON.stringify(parsed.data)||!live.current.current||live.current.identity!==identity||live.current.workspace.occurrence.revision!==base.revision)return;
  const expectedLesson=task.base.content?.lessonId??chosen?.lessonId;
  const linked=task.base.content??chosen;
  const samePublic=!!linked&&(["sourceLanguage","titleAr","bodyAr","titleDe","bodyDe"] as const).every(key=>review[key]===linked[key]);
  const expectedPublication=samePublic?linked?.publicationId:undefined;
  const allowUnchanged=!!task.base.content&&samePublic&&review.internalNote===task.base.content.internalNote&&base.state===(task.mode==="plan"?"planned":"delivered");
  flight.current=true;if(gate.current)gate.current.pending=true;setBusy(true);setError("");
  try{await command(`/academics/unterricht/${base.slotId}`,"POST",review,unterrichtReceipt.refine(receipt=>receiptIdentity({slotId:base.slotId,date:base.date,revision:base.revision,lessonId:expectedLesson,state:task.mode==="plan"?"planned":"delivered",allowUnchanged},receipt)&&(!expectedPublication||receipt.publicationId===expectedPublication)));
   if(live.current.identity===identity){close();saved();}
  }catch(problem){if(live.current.identity===identity){setError(timetableError(locale,problem));if(problem instanceof ApiResponseError&&[401,403,404,409].includes(problem.status))reload();}}
  finally{flight.current=false;setBusy(false);}
 }
 if(!task)return <section className={css.group}>
  {workspace.content&&<NativeSurface variant="content" className={css.review}><PublicContent locale={locale} fields={contentFields(locale,workspace.content)}/>{workspace.content.internalNote&&<section className={css.privateNote}><strong>{t.internal}</strong><p className={css.publicBody} dir="auto">{workspace.content.internalNote}</p></section>}</NativeSurface>}
  <NativeActionGroup className={css.links}>
   {workspace.occurrence.canDeliver&&<NativeButton variant="primary" disabled={!current} onClick={()=>begin("deliver")}>{workspace.occurrence.state==="delivered"?t.correct:t.deliver}</NativeButton>}
   {workspace.occurrence.canPlan&&workspace.occurrence.state!=="delivered"&&<NativeButton variant={workspace.occurrence.canDeliver?"secondary":"primary"} disabled={!current} onClick={()=>begin("plan")}>{t.plan}</NativeButton>}
  </NativeActionGroup>
 </section>;
 const language=fields.sourceLanguage,translation=language==="de"?"ar":"de",titleKey=language==="de"?"titleDe":"titleAr",bodyKey=language==="de"?"bodyDe":"bodyAr",otherTitle=translation==="de"?"titleDe":"titleAr",otherBody=translation==="de"?"bodyDe":"bodyAr";
 return <form className={css.form} onSubmit={submit} noValidate data-unterricht-editor>
  <ActiveTask/><h3 ref={heading} tabIndex={-1}>{review?t.review:task.mode==="plan"?t.plan:base?.state==="delivered"?t.correct:t.deliver}</h3>
  {review?<NativeSurface variant="content" className={css.review} data-unterricht-review><PublicContent locale={fields.sourceLanguage} fields={fields}/>{fields.titleAr&&fields.bodyAr&&fields.titleDe&&fields.bodyDe&&<><h4>{fields.sourceLanguage==="de"?"العربية":"Deutsch"}</h4><PublicContent locale={fields.sourceLanguage==="de"?"ar":"de"} fields={fields}/></>}{fields.internalNote&&<section className={css.privateNote}><strong>{t.internal}</strong><p className={css.publicBody} dir="auto">{fields.internalNote}</p><small>{t.privateNote}</small></section>}</NativeSurface>:<>
   {!task.base.content&&task.base.attachablePlans.length>0&&canEdit&&<label>{t.existing}<NativeScopeSelect aria-label={t.existing} value={attach} disabled={busy||!allowed} onChange={event=>choose(event.target.value)}><option value="">{t.newPlan}</option>{task.base.attachablePlans.map(plan=><option key={planKey(plan)} value={planKey(plan)}>{locale==="ar"?(plan.titleAr||plan.titleDe):(plan.titleDe||plan.titleAr)}</option>)}</NativeScopeSelect></label>}
   {canEdit?<><label>{t.language}<NativeScopeSelect aria-label={t.language} value={language} disabled={busy||!allowed} onChange={event=>setFields({...fields,sourceLanguage:event.target.value as Locale})}><option value="de">Deutsch</option><option value="ar">العربية</option></NativeScopeSelect></label>
    <label>{t.title}<input aria-label={t.title} dir="auto" required maxLength={200} disabled={busy||!allowed} value={fields[titleKey]} onChange={event=>setFields({...fields,[titleKey]:event.target.value})}/></label>
    <label>{t.body}<textarea aria-label={t.body} dir="auto" required maxLength={12000} disabled={busy||!allowed} value={fields[bodyKey]} onChange={event=>setFields({...fields,[bodyKey]:event.target.value})}/></label>
    <details open={fields[otherTitle]||fields[otherBody]?true:undefined}><summary>{t.translation} · {translation==="de"?"Deutsch":"العربية"}</summary><label>{t.title} · {translation==="de"?"Deutsch":"العربية"}<input aria-label={`${t.title} (${translation==="de"?"Deutsch":"العربية"})`} dir="auto" maxLength={200} disabled={busy||!allowed} value={fields[otherTitle]} onChange={event=>setFields({...fields,[otherTitle]:event.target.value})}/></label><label>{t.body} · {translation==="de"?"Deutsch":"العربية"}<textarea aria-label={`${t.body} (${translation==="de"?"Deutsch":"العربية"})`} dir="auto" maxLength={12000} disabled={busy||!allowed} value={fields[otherBody]} onChange={event=>setFields({...fields,[otherBody]:event.target.value})}/></label></details>
   </>:<NativeSurface variant="content" className={css.review}><PublicContent locale={locale} fields={fields}/><p className={css.support}>{labels.readOnly}</p></NativeSurface>}
   {task.mode==="deliver"&&<label className={css.privateNote}>{t.internal}<textarea aria-label={t.internal} dir="auto" maxLength={12000} disabled={busy||!allowed} value={fields.internalNote} onChange={event=>setFields({...fields,internalNote:event.target.value})}/><small>{t.privateNote}</small></label>}
  </>}
  {!allowed&&<p role="alert">{t.changed}</p>}{error&&<p role="alert">{error}</p>}
  <NativeActionGroup className={css.links}><NativeButton type="submit" variant="primary" busy={busy} disabled={!ready||busy}>{review?(task.mode==="plan"?t.plan:base?.state==="delivered"?t.correct:t.deliver):t.review}</NativeButton>{review&&<NativeButton disabled={busy} onClick={()=>setReview(undefined)}>{t.edit}</NativeButton>}<NativeButton disabled={busy} onClick={event=>requestExit(close,event.currentTarget)}>{t.cancel}</NativeButton></NativeActionGroup>{dialog}
 </form>;
}

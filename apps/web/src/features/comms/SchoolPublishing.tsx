"use client";

import calendarStyles from "../school/Calendar.module.css";
import guardianNewsStyles from "./GuardianNews.module.css";
import { AsyncRegion,type AsyncState } from "@/ui/AsyncSurface";
import { ActiveTask } from "../../ui/ScreenMode";
import { NativeActionGroup, NativeButton, NativeIconButton,NativeScopeSelect,NativeChoiceRow } from "../../ui/NativeControls";
import Link from "next/link";
import {z} from "zod";
import {useRouter,useSearchParams} from "next/navigation";
import {useEffect,useLayoutEffect,useRef,useState,type FormEvent} from "react";
import {NativeOverlay} from "@/ui/NativeOverlays";
import confirmationStyles from "./PublishingConfirmation.module.css";
import {guardHistoryExit} from "@/ui/history-exit";
import {
  eventDraft,newsDraft,publishingOptions,schoolPublishingEntry,schoolNewsEntry,communicationCalendarDay,schoolMonth,schoolDateSchema,calendarWorkspaceSchema,
  type Locale,type PublishingContent,type PublishingEntry,type PublishingOptions,type CalendarWorkspace,
} from "@madrasty/contracts";
import {useSchoolCommand} from "@/api/commands";
import {ApiResponseError} from "@/api/client";
import {PublicationDocument} from "./PublicationDocument";
import {resolveCalendarFilters} from "@/features/school/calendar-model";
import {AcademicPageItems,AcademicReadError,useAcademicPage} from "@/features/academics/shared";
import {TimetableRead,timetableError,useTimetableRead} from "@/features/school/timetable/shared";
import {useAccountScope} from "@/ui/AccountScope";
import {AsyncSurface} from "@/ui/AsyncSurface";
import {Icon} from "@/ui/Icon";
import {useNewsBrowse} from "@/ui/Shell";
import {asExclusiveEnd,asInclusiveEnd,publicationCalendarLocation,calendarMonthCells} from "@/features/school/calendar-model";

const words={
  ar:{news:"أخبار المدرسة",event:"تقويم الأحداث",write:"خبر جديد",writeEvent:"حدث جديد",managed:"إدارة المنشورات",
    feed:"المنشورات المنشورة",draft:"مسودة",published:"منشور",withdrawn:"مسحوب",school:"المدرسة كلها",class:"الفصل",
    allClasses:"كل الفصول",audience:"الجمهور",original:"لغة النص الأصلي",ar:"العربية",de:"الألمانية",title:"العنوان",body:"النص",
    start:"البداية",end:"النهاية",allDay:"طوال اليوم",reminder:"تذكير قبل الحدث",endDate:"آخر يوم",endOptional:"إضافة نهاية",
    preview:"معاينة",edit:"تعديل",save:"حفظ",publish:"نشر",withdraw:"سحب من العرض",back:"عودة",open:"عرض التفاصيل",
    saved:"حُفظ التعديل.",publishedDone:"تم النشر.",withdrawnDone:"أُزيل من العرض.",busy:"جارٍ الحفظ",
    previous:"الشهر السابق",next:"الشهر التالي",month:"كل أحداث الشهر",today:"اليوم",emptyDay:"لا توجد أحداث في هذا اليوم.",
    discardQuestion:"تجاهل التغييرات غير المحفوظة؟",keepDraft:"متابعة التعديل",discardDraft:"تجاهل التغييرات",withdrawQuestion:"تحب تسحب المنشور من العرض؟",noAudience:"لا توجد صلاحية نشر حالية.",allDayLabel:"طوال اليوم"},
  de:{news:"Schulnachrichten",event:"Veranstaltungskalender",write:"Neue Nachricht",writeEvent:"Neue Veranstaltung",managed:"Beiträge verwalten",
    feed:"Veröffentlichte Beiträge",draft:"Entwurf",published:"Veröffentlicht",withdrawn:"Zurückgezogen",school:"Ganze Schule",class:"Klasse",
    allClasses:"Alle Klassen",audience:"Zielgruppe",original:"Originalsprache",ar:"Arabisch",de:"Deutsch",title:"Titel",body:"Text",
    start:"Beginn",end:"Ende",allDay:"Ganztägig",reminder:"Vor dem Termin erinnern",endDate:"Letzter Tag",endOptional:"Ende hinzufügen",
    preview:"Vorschau",edit:"Bearbeiten",save:"Speichern",publish:"Veröffentlichen",withdraw:"Zurückziehen",back:"Zurück",open:"Details öffnen",
    saved:"Änderung gespeichert.",publishedDone:"Veröffentlicht.",withdrawnDone:"Zurückgezogen.",busy:"Wird gespeichert",
    previous:"Vorheriger Monat",next:"Nächster Monat",month:"Alle Veranstaltungen des Monats",today:"Heute",emptyDay:"An diesem Tag gibt es keine Veranstaltungen.",
    discardQuestion:"Nicht gespeicherte Änderungen verwerfen?",keepDraft:"Weiter bearbeiten",discardDraft:"Änderungen verwerfen",withdrawQuestion:"Soll der Beitrag zurückgezogen werden?",noAudience:"Derzeit fehlt die Berechtigung zum Veröffentlichen.",allDayLabel:"Ganztägig"},
} as const;
type Kind="news"|"event";
const records=schoolPublishingEntry.array();
const guardianNewsRecords=schoolNewsEntry.refine(record=>record.state==="published"&&record.publishedAt!==null&&!record.canEdit&&!!record.copy[record.sourceLocale]).array();
const calendarDays=communicationCalendarDay.array();
const originalLocales=["ar","de"] as const;
const endpoint=(kind:Kind)=>kind==="news"?"/news" as const:"/events" as const;
const href=(locale:Locale,kind:Kind)=>kind==="event"?`/${locale}/school/calendar`:`/${locale}/school/more/news`;
const intl=(locale:Locale)=>locale==="de"?"de-DE":"ar";
const shortDate=(locale:Locale,day:string)=>new Intl.DateTimeFormat(intl(locale),{
  dateStyle:"medium",timeZone:"UTC",calendar:"gregory",
}).format(new Date(day+"T12:00:00Z"));
function monthStart(month:string){return new Date(month+"-01T12:00:00Z");}
function shiftMonth(month:string,value:number){
  const date=monthStart(month);
  date.setUTCMonth(date.getUTCMonth()+value);
  const text=date.toISOString().slice(0,7);
  return /^\d{4}-\d{2}$/.test(text)&&!text.startsWith("0000")?text:month;
}
function localized(entry:PublishingEntry,locale:Locale){return entry.copy[locale]??entry.copy[entry.sourceLocale]!;}
function activeOn(entry:PublishingEntry,day:string){
  if(entry.kind!=="event")return false;
  const {start,end,allDay}=entry.timing;
  if(start.date===day)return true;
  if(!end||day<start.date)return false;
  return day<end.date||day===end.date&&!allDay&&end.time!=="00:00";
}

type PublishingProps={locale:Locale;kind:Kind;selected?:string;create?:boolean;embedded?:boolean};
type WorkspaceRead={data?:CalendarWorkspace;error?:unknown;pending:boolean;confirmedAt?:string;retry:()=>void;reload:()=>void};

function calendarFilters(params:Pick<URLSearchParams,"get">){
  return {
    month:schoolMonth.safeParse(params.get("month")).data,
    day:schoolDateSchema.safeParse(params.get("day")).data,
    classId:z.uuid().safeParse(params.get("classId")).data,
    view:params.get("view")==="managed"?"managed" as const:"feed" as const,
  };
}

export function SchoolPublishing(props:PublishingProps){
  return props.kind==="event"&&!props.selected&&!props.create
    ? <CalendarPublishing locale={props.locale} embedded={props.embedded}/>
    : <PublishingWithOptions {...props}/>;
}

function CalendarPublishing({locale,embedded}:{locale:Locale;embedded?:boolean}){
  const actor=useAccountScope(),params=useSearchParams();
  const requested=calendarFilters(params);
  // Teacher calendar is an event feed only; legacy managed/filter bookmarks
  // cannot request a teacher draft or change the scoped authoritative feed.
  if(actor.persona==="teacher"||actor.persona==="admin"){requested.view="feed";requested.classId=undefined;}
  const query=new URLSearchParams({projection:"workspace"});
  for(const [key,value] of Object.entries(requested))if(value)query.set(key,value);
  const [refresh,setRefresh]=useState(0);
  const result=useTimetableRead(`/comms/calendar?${query}`,calendarWorkspaceSchema,refresh);
  const data=result.value?.data;
  const pending=result.pending||result.value===undefined;
  const [lastOptions,setLastOptions]=useState<PublishingOptions>();
  // The account-scoped provider remounts on account/session/persona changes.
  // Keep only controls while a different month/day is loading, never its records.
  useEffect(()=>{
    if(data&&!result.pending&&result.value?.error===undefined)setLastOptions(data.options);
    else if(result.value?.error instanceof ApiResponseError&&[401,403,404].includes(result.value.error.status))setLastOptions(undefined);
  },[data,result.pending,result.value?.error]);
  const options=data?.options??lastOptions;
  const error=result.value?.error;
  if(error instanceof ApiResponseError&&[401,403,404].includes(error.status))
    return <section data-events-state="denied"><AcademicReadError locale={locale} error={error} retry={result.retry}/></section>;
  if(!options)return <section data-events-state={error!==undefined?"unavailable":"loading"}><AsyncSurface locale={locale} state={
    error!==undefined?{kind:typeof navigator!=="undefined"&&!navigator.onLine?"offline":"error",retry:result.retry}:{kind:"initialLoading",shape:"month"}
  }/></section>;
  return <PublishingPanel locale={locale} kind="event" embedded={embedded} options={options}
    workspace={{data,error,pending,confirmedAt:result.value?.confirmedAt,retry:result.retry,reload:()=>setRefresh(value=>value+1)}}/>;
}

function PublishingWithOptions({locale,kind,selected,create,embedded}:PublishingProps){
  const options=useTimetableRead("/school/publishing-options",publishingOptions);
  return <TimetableRead locale={locale} result={options}>{(value)=><PublishingPanel key={`${kind}:${selected}:${create}`}
    locale={locale} kind={kind} selected={selected} create={create} options={value} embedded={embedded} allowCreate={!options.pending&&!options.value?.error}
    optionsProblem={options.value?.error}/>}</TimetableRead>;
}
function PublishingPanel({locale,kind,selected,create,options,embedded,workspace,allowCreate=true,optionsProblem}:PublishingProps&{options:PublishingOptions;workspace?:WorkspaceRead;allowCreate?:boolean;optionsProblem?:unknown}){
  const text=words[locale],url=endpoint(kind),actor=useAccountScope(),navigation=useRouter();
  const adminNews=kind==="news"&&actor.persona==="admin";
  const guardianNews=kind==="news"&&actor.persona==="guardian";
  const teacherCalendar=kind==="event"&&actor.persona==="teacher";
  const teacherNews=kind==="news"&&actor.persona==="teacher";
  const guardianCalendar=kind==="event"&&actor.persona==="guardian";
  const adminCalendar=kind==="event"&&actor.persona==="admin";
  const compactCalendar=guardianCalendar||teacherCalendar||adminCalendar;
  const canWrite=!teacherCalendar&&!teacherNews&&(options.schoolWide||options.classes.some((item)=>item.canWrite));
  const readyWorkspace=!workspace||!!workspace.data&&!workspace.pending&&workspace.error===undefined;
  const canManage=canWrite&&readyWorkspace&&allowCreate;
  const params=useSearchParams();
  const requested=calendarFilters(params);
  if(teacherCalendar||adminCalendar){requested.view="feed";requested.classId=undefined;}
  const filters=resolveCalendarFilters(options,requested);
  const {view,month,day}=filters,classId=guardianNews&&options.classes.length<=1?"":filters.classId??"";
  const [refresh,setRefresh]=useState(0);
  const [restoreNewsCreate,setRestoreNewsCreate]=useState(false);
  const [restoreEventCreate,setRestoreEventCreate]=useState(false);
  const [eventNotice,setEventNotice]=useState(false);
  const [editor,setEditor]=useState<"new"|"edit"|undefined>(create&&!selected&&canWrite?"new":undefined);
  const actualNewsRoot=kind==="news"&&!selected&&!create&&!editor;
  const newsOptionsConfirmed=actualNewsRoot&&allowCreate;
  const newsOptionsFailed=actualNewsRoot&&optionsProblem!==undefined;
  const newsBrowse=useNewsBrowse();
  const source=params.get("from");
  const fromHub=kind==="news"&&(source==="updates"||source==="hub");
  const homeChild=guardianNews&&source==="updates"?z.uuid().safeParse(params.get("child")).data:undefined;
  const returnChild=z.uuid().safeParse(params.get("returnChild")).data;
  const newsScope=JSON.stringify(["school-news",view,classId,fromHub?source:null,returnChild??null]);
  const [initialNewsDepth]=useState(()=>({scope:newsScope,depth:newsBrowse?.peek(newsScope)?.loadedCount??0}));
  function patch(changes:Record<string,string|undefined>){
    const next=publicationCalendarLocation(window.location.href,changes);
    if(next)window.history.replaceState(null,"",next);
  }
  const setView=(value:"feed"|"managed")=>patch({view:value==="managed"?value:undefined});
  const setClass=(value:string)=>patch({classId:value||undefined});
  const setDay=(value?:string)=>patch({day:value});
  const query=`${url}?limit=${guardianNews?20:60}&view=${view}${classId?"&classId="+classId:""}${kind==="event"?"&month="+month+(day?"&day="+day:""):""}` as const;
  const days=useTimetableRead(kind==="event"&&!workspace&&!selected&&!editor?`/comms/calendar?month=${month}&view=${view}${classId?"&classId="+classId:""}`:null,calendarDays,refresh);
  const page=useAcademicPage<PublishingEntry>(!selected&&!editor&&(!actualNewsRoot||newsOptionsConfirmed)?query:null,guardianNews?guardianNewsRecords:records,refresh,
    actualNewsRoot,actualNewsRoot,workspace?workspace.data??null:undefined,actualNewsRoot&&initialNewsDepth.scope===newsScope?initialNewsDepth.depth:0);
  const newsRecord=page.visible;
  const newsIssue=newsRecord?.error??page.notice;
  const newsDenied=actualNewsRoot&&newsIssue instanceof ApiResponseError&&[401,403,404].includes(newsIssue.status);
  const newsReady=newsOptionsConfirmed&&!!newsRecord?.items&&!page.refreshing&&!newsIssue&&newsRecord.refresh===refresh;
  useLayoutEffect(()=>{
    if(!actualNewsRoot)return;
    if(newsDenied){newsBrowse?.forget(newsScope);return;}
    if(newsReady&&newsRecord?.items)newsBrowse?.remember(newsScope,{status:view,loadedCount:newsRecord.items.length});
  },[actualNewsRoot,newsBrowse,newsDenied,newsReady,newsRecord,newsScope,view]);
  const detail=useTimetableRead(selected?`${url}/${selected}`:null,schoolPublishingEntry,refresh);
  useLayoutEffect(()=>{
    if(restoreNewsCreate&&actualNewsRoot&&canManage&&!newsDenied){
      document.getElementById("news-new-publication")?.focus({preventScroll:true});
      setRestoreNewsCreate(false);
    }
  },[actualNewsRoot,canManage,newsDenied,restoreNewsCreate]);
  useLayoutEffect(()=>{
    if(restoreEventCreate&&adminCalendar&&!editor&&readyWorkspace){
      document.getElementById("calendar-new-event")?.focus({preventScroll:true});setRestoreEventCreate(false);
    }
  },[restoreEventCreate,adminCalendar,editor,readyWorkspace]);
  const [newsEditReadAt,setNewsEditReadAt]=useState<string>();
  const [restoreNewsEdit,setRestoreNewsEdit]=useState(false);
  function currentNewsEditor(record:PublishingEntry){
    return kind==="news"&&record.kind==="news"&&record.id===selected&&record.canEdit&&canManage
      &&!detail.pending&&detail.value?.error===undefined&&detail.value?.confirmedAt!==newsEditReadAt;
  }
  function finishArticleEditor(saved?:boolean){
    if(adminCalendar&&saved)setEventNotice(true);
    if(kind==="news")setNewsEditReadAt(detail.value?.confirmedAt);
    setEditor(undefined);setRefresh(value=>value+1);
  }
  function currentEventEditor(record:PublishingEntry){
    return kind==="event"&&adminCalendar&&record.kind==="event"&&record.id===selected&&record.canEdit&&!detail.pending&&detail.value?.error===undefined;
  }
  function goMonth(next:string){patch({month:next,day:undefined});}
  const selectToday=()=>patch({month:options.schoolDate.slice(0,7),day:options.schoolDate});
  const base=href(locale,kind);
  const context=new URLSearchParams();
  if(returnChild&&(kind==="news"||actor.persona==="guardian"))context.set("returnChild",returnChild);
  if(kind==="event"){context.set("month",month);if(day)context.set("day",day);}
  if(classId)context.set("classId",classId);
  if(view==="managed")context.set("view",view);
  const returnParams=new URLSearchParams(context);
  if(fromHub&&source)returnParams.set("from",source);
  const returnBase=adminNews?`/${locale}/school/more/updates`:teacherNews?`/${locale}/school/more/updates`:base;
  const returnHref=guardianNews&&source==="updates"&&!returnChild?`/${locale}/school/more/updates${homeChild?"?child="+encodeURIComponent(homeChild):""}`:!teacherNews&&!adminNews&&returnParams.size?`${returnBase}?${returnParams}`:returnBase;
  function detailHref(id:string){const next=new URLSearchParams(context);next.set("item",id);if(fromHub&&source)next.set("from",source);return `${base}?${next}`;}
  const actualEventsRoot=kind==="event"&&!selected&&!editor&&!!workspace;
  const stateLabel=workspace?.error!==undefined&&!workspace.data?"unavailable":readyWorkspace?"ready":workspace?.pending?"loading":"unavailable";
  const agendaStatus:AsyncState=workspace?.pending&&workspace.data?{kind:"refreshing",content:null,lastConfirmed:workspace.confirmedAt}
    :workspace?.error!==undefined&&workspace.data&&workspace.confirmedAt?{kind:"stale",content:null,lastConfirmed:workspace.confirmedAt,retry:workspace.retry}
    :workspace?.error!==undefined?{kind:typeof navigator!=="undefined"&&!navigator.onLine?"offline":"error",retry:workspace.retry}
    :{kind:"ready",content:null};
  const newsEntries=newsRecord?.items?.filter((record)=>record.kind==="news");
  // A repeated page can only repeat the same immutable identity. Do not
  // collapse genuinely distinct school articles with identical titles.
  const seenNews=new Set<string>();
  const guardianEntries=guardianNews&&newsEntries?newsEntries.filter(record=>!seenNews.has(record.id)&&(seenNews.add(record.id),true)):newsEntries;
  const newsContent=<>
    {guardianEntries?.length?<ul className={`comms-news-list${guardianNews?" "+guardianNewsStyles.list:""}`}>
      {guardianEntries.map(record=><li key={record.id}>
        {guardianNews?<GuardianNewsCard locale={locale} timezone={options.timezone} record={record} actions={newsReady?
          record.document?<PublicationDocument key={`${record.document.id}:${record.revision}`} locale={locale} record={record} compact/>:
          record.document===undefined?<Link id={`news-card-${record.id}`} className={guardianNewsStyles.action}
            aria-label={`${locale==="ar"?"التفاصيل":"Details"}: ${localized(record,locale).title}`}
            href={detailHref(record.id)}>{locale==="ar"?"التفاصيل":"Details"}</Link>:undefined:undefined}/>
          :<ContentCard locale={locale} record={record} actions={newsReady?<Link id={`news-card-${record.id}`} className="plain-button"
          aria-label={`${text.open}: ${localized(record,locale).title}`} href={detailHref(record.id)}>{text.open}</Link>:undefined}/>}
      </li>)}
    </ul>:<AsyncSurface locale={locale} state={{kind:"empty",filtered:!!classId||view==="managed",message:view==="managed"
      ?locale==="ar"?"لا توجد منشورات لإدارتها هنا.":"Hier gibt es keine Beiträge zu verwalten."
      :locale==="ar"?"لا توجد أخبار منشورة.":"Keine Neuigkeiten.",
      action:classId?<NativeButton onClick={()=>setClass("")}>{text.allClasses}</NativeButton>:undefined}}/>}
    {newsRecord?.cursor&&<NativeButton busy={page.busy} busyLabel={text.busy} disabled={!newsReady}
      onClick={()=>void page.more()}>{locale==="ar"?"عرض المزيد":"Weitere anzeigen"}</NativeButton>}
  </>;
  const newsState:AsyncState=newsDenied?{kind:"forbidden"}:newsOptionsFailed?{kind:"ready",content:null}:!newsOptionsConfirmed?{kind:"initialLoading",shape:"card"}:
    !guardianNews&&newsIssue&&newsRecord?.items&&newsRecord.confirmedAt?{kind:"stale",content:newsContent,lastConfirmed:newsRecord.confirmedAt,retry:page.retry}:
    newsIssue?typeof navigator!=="undefined"&&!navigator.onLine?{kind:"offline",retry:page.retry}:{kind:"error",message:timetableError(locale,newsIssue),retry:page.retry}:
    !newsRecord?.items?{kind:"initialLoading",shape:"card"}:page.refreshing?{kind:"refreshing",content:newsContent,lastConfirmed:newsRecord.confirmedAt}:
    {kind:"ready",content:newsContent};
  return <section className={`${guardianNews?"comms-news-workspace":actualNewsRoot?"comms-news-workspace":"auth-card"} auth-form comms-publications${kind==="event"?" comms-calendar":""}${compactCalendar?` ${calendarStyles.guardianCalendar}`:""}`}
    data-events-state={actualEventsRoot?stateLabel:undefined}
    data-events-ready={actualEventsRoot&&readyWorkspace||undefined}
    data-events-scope={actualEventsRoot&&readyWorkspace?JSON.stringify([month,day??"",classId,view,returnChild??""]):undefined}
    data-events-back-href={actualEventsRoot&&readyWorkspace?returnHref:undefined}
    data-news-state={actualNewsRoot?newsDenied?"denied":newsReady?"ready":newsIssue||newsOptionsFailed?"error":"loading":undefined}
    data-news-scope={newsReady?newsScope:undefined}>
    {!embedded&&<h1 id={actualNewsRoot?"news-heading":undefined} tabIndex={actualNewsRoot?-1:undefined}>{compactCalendar?(locale==="ar"?"التقويم":"Kalender"):kind==="event"&&locale==="de"?"Kalender":text[kind]}</h1>}
    {adminCalendar&&eventNotice&&!editor&&<p role="status" className={calendarStyles.eventConfirmed}>{text.publishedDone}</p>}
    {editor==="new"&&<PublishingEditor locale={locale} kind={kind} options={options} initialDate={day} allowCreate={canManage}
      dismiss={(saved)=>{if(adminNews){navigation.push(returnHref+"?focusNewsCreate=1");return;}if(kind==="news")setRestoreNewsCreate(true);else {setRestoreEventCreate(true);if(saved)setEventNotice(true);}setEditor(undefined);patch({...((kind!=="event"||saved&&!adminCalendar)?{view:"managed"}:{}),add:undefined,create:undefined});setRefresh((value)=>value+1);workspace?.reload();}}/>}
    {create&&!selected&&!editor&&!canWrite&&<AsyncSurface locale={locale} state={{kind:"forbidden"}}/>}
    {selected&&<>{(kind!=="news"||editor!=="edit")&&<Link className="plain-button" id={kind==="news"?"news-detail-back":undefined} href={returnHref}>{kind==="event"
      ?(locale==="ar"?"العودة إلى التقويم":"Zurück zum Kalender")
      :(locale==="ar"?"العودة إلى الأخبار":"Zurück zu den Nachrichten")}</Link>}
      {editor!=="edit"?kind==="event"?<EventDetailRegion guardian={compactCalendar} teacherReadOnly={teacherCalendar} locale={locale} selected={selected} result={detail} edit={()=>setEditor("edit")}/>
        :<NewsDetailRegion locale={locale} selected={selected} result={detail} guardian={guardianNews||teacherNews} timezone={options.timezone} currentNewsEditor={currentNewsEditor}
          newsDetailBack={returnHref} restoreNewsEdit={restoreNewsEdit} restorationComplete={()=>setRestoreNewsEdit(false)}
          settled={!detail.pending&&(!!detail.value?.error||detail.value?.confirmedAt!==newsEditReadAt)}
          edit={()=>{setRestoreNewsEdit(true);setEditor("edit");}}/>
      :<AsyncRegion shape="detail"><TimetableRead locale={locale} result={detail}>{(record)=>
        (record.id!==selected||record.kind!==kind)?<AsyncSurface locale={locale} state={{kind:"forbidden"}}/>:
        <PublishingEditor locale={locale} kind={kind} options={options} record={record}
          allowEdit={kind==="news"?currentNewsEditor(record):currentEventEditor(record)} dismiss={finishArticleEditor}/>}
      </TimetableRead></AsyncRegion>}
    </>}
    {!selected&&!editor&&<>
      {canWrite&&(!actualNewsRoot||!newsDenied)&&(kind==="event"?<NativeButton id="calendar-new-event" variant="primary" disabled={!canManage} onClick={()=>{setEventNotice(false);setEditor("new");}}><Icon name="plus"/>{locale==="ar"?"حدث جديد":"Veranstaltung"}</NativeButton>:<><div className="comms-segments" role="group" aria-label={text.managed}>
        <button type="button" aria-label={text.feed} aria-pressed={view==="feed"} disabled={!canManage||newsDenied} onClick={()=>setView("feed")}>{locale==="ar"?"المنشورة":"Beiträge"}</button>
        <button type="button" aria-label={text.managed} aria-pressed={view==="managed"} disabled={!canManage||newsDenied} onClick={()=>setView("managed")}>{locale==="ar"?"إدارة":"Verwalten"}</button>
      </div><NativeButton id="news-new-publication" variant="primary" disabled={!canManage||newsDenied} onClick={()=>setEditor("new")}>{text.write}</NativeButton></>)}
      {!teacherCalendar&&!adminCalendar&&options.classes.length>0&&(!guardianNews||options.classes.length>1)&&(!guardianCalendar||!!classId||options.classes.length>1)&&(!actualNewsRoot||!newsDenied)&&<label className={kind==="event"?"comms-calendar-class":undefined}>{text.class}<NativeScopeSelect
        id={actualNewsRoot?"news-class-filter":undefined} disabled={actualNewsRoot&&(!newsOptionsConfirmed||newsDenied)} value={classId} onChange={(event)=>setClass(event.target.value)}>
        <option value="">{text.allClasses}</option>
        {options.classes.map((choice)=><option key={choice.id} value={choice.id}>{choice.code} · {locale==="ar"?choice.nameAr:choice.nameDe}</option>)}
      </NativeScopeSelect></label>}
      {kind==="event"&&<MonthPicker guardian={compactCalendar} locale={locale} month={month} go={goMonth} day={day} choose={setDay}
        today={options.schoolDate} selectToday={selectToday} loading={workspace?workspace.pending:days.value===undefined} summary={workspace?workspace.data?.days:days.value?.data}/>}
      {kind==="event"&&days.value?.error!==undefined&&<AcademicReadError locale={locale} error={days.value.error} retry={days.retry}/>}
      {workspace&&<AsyncSurface locale={locale} state={agendaStatus}/>}
      {kind==="event"&&<h2 id="event-agenda-heading" tabIndex={-1} className="calendar-agenda-title">{day?shortDate(locale,day):text.month}</h2>}
      {actualNewsRoot&&<AsyncSurface locale={locale} state={newsState}/>}
      {!actualNewsRoot&&(workspace?.error===undefined||!!workspace?.data)&&<AsyncRegion shape="card"><AcademicPageItems locale={locale} page={page} moreDisabled={!readyWorkspace} emptyMessage={kind==="event"?(day?text.emptyDay:(locale==="ar"?"لا توجد أحداث في هذا الشهر.":"In diesem Monat gibt es keine Veranstaltungen.")):(locale==="ar"?"لا توجد أخبار منشورة.":"Keine Neuigkeiten.")}>{(entries)=>{
        const visible=kind==="event"&&day?entries.filter((entry)=>activeOn(entry,day)):entries;
        if(!visible.length)return <p>{kind==="event"?text.emptyDay:locale==="ar"?"لا توجد أخبار منشورة.":"Keine Neuigkeiten."}</p>;
        if(kind==="event"){
          const events=visible.flatMap(record=>record.kind==="event"&&(!compactCalendar||record.state==="published"&&record.publishedAt!==null)?[record]:[]);
          const groups=new Map<string,typeof events>();
          for(const record of events){
            const date=day??(record.timing.start.date<month+"-01"?month+"-01":record.timing.start.date);
            groups.set(date,[...(groups.get(date)??[]),record]);
          }
          return <div className="auth-form calendar-agenda-groups">{[...groups.entries()].sort(([a],[b])=>a.localeCompare(b)).map(([date,records])=><section key={date}>{(!compactCalendar||!day)&&<h3>{shortDate(locale,date)}</h3>}<ul className="group-list">{records.sort((a,b)=>(a.timing.start.time??"").localeCompare(b.timing.start.time??"")).map(record=>{
            const timing=record.timing,end=timing.end,final=end?(timing.allDay?asInclusiveEnd(end.date):end.date):timing.start.date;
            const range=timing.start.date!==final?shortDate(locale,timing.start.date)+" – "+shortDate(locale,final):"";
            const time=timing.allDay?text.allDayLabel:[timing.start.time,end?.time].filter(Boolean).join(" – ");
            const row=<span data-calendar-event-kind="event"><strong dir="auto">{localized(record,locale).title}</strong><small>{!compactCalendar&&<>{locale==="ar"?"حدث":"Veranstaltung"} · {record.audience.kind==="school"?text.school:<bdi>{locale==="ar"?record.classAr:record.classDe}</bdi>} · </>}{compactCalendar&&record.audience.kind==="class"&&<><bdi>{locale==="ar"?record.classAr:record.classDe}</bdi> · </>}<bdi>{[range,time].filter(Boolean).join(" · ")}</bdi></small>{!compactCalendar&&record.state!=="published"&&<small>{text[record.state]}</small>}</span>;
            return <li key={record.id}>{readyWorkspace
              ?<Link id={`event-agenda-${record.id}`} className="group-row calendar-agenda-row" href={detailHref(record.id)}>{row}<Icon name="chevron"/></Link>
              :<span className="group-row calendar-agenda-row" aria-disabled="true">{row}</span>}</li>;
          })}</ul></section>)}</div>;
        }
        return <ul className="group-list">
          {visible.map((record)=><li key={record.id}>
            <ContentCard locale={locale} record={record}/>
            <Link className="plain-button" href={detailHref(record.id)}>{text.open}</Link>
          </li>)}
        </ul>;
      }}</AcademicPageItems></AsyncRegion>}
    </>}
  </section>;
}

function MonthPicker({guardian=false,locale,month,go,day,choose,today,selectToday,loading,summary}:{
  guardian?:boolean;
  locale:Locale;month:string;go:(month:string)=>void;day?:string;choose:(day?:string)=>void;today:string;selectToday:()=>void;loading:boolean;summary?:ReturnType<typeof calendarDays.parse>;
}){
  const text=words[locale],first=monthStart(month);
  const cells=calendarMonthCells(first.getUTCFullYear(),first.getUTCMonth()+1);
  const weekday=new Intl.DateTimeFormat(intl(locale),{weekday:"long",timeZone:"UTC"});
  const compactWeekdays=locale==="ar"?["اثنين","ثلاثاء","أربعاء","خميس","جمعة","سبت","أحد"]:["Mo","Di","Mi","Do","Fr","Sa","So"];
  const number=new Intl.NumberFormat(locale);
  const grid=useRef<HTMLDivElement>(null),eventFocus=useRef(false);
  useLayoutEffect(()=>{
    if(eventFocus.current){
      eventFocus.current=false;
      grid.current?.querySelector<HTMLButtonElement>('[aria-pressed="true"]')?.focus({preventScroll:true});
    }
  },[day]);
  return <div className={`auth-form comms-month-picker ${calendarStyles.publicationMonth}${guardian?` ${calendarStyles.guardianPublicationMonth}`:""}`}>
    <div className="comms-month-heading">
      <NativeIconButton disabled={month==="0001-01"} aria-label={text.previous} onClick={()=>go(shiftMonth(month,-1))}><span aria-hidden="true">{locale==="ar"?"›":"‹"}</span></NativeIconButton>
      <h2>{new Intl.DateTimeFormat(intl(locale),{month:"long",year:"numeric",timeZone:"UTC",calendar:"gregory"}).format(first)}</h2>
      <NativeIconButton disabled={month==="9999-12"} aria-label={text.next} onClick={()=>go(shiftMonth(month,1))}><span aria-hidden="true">{locale==="ar"?"‹":"›"}</span></NativeIconButton>
    </div>
    <label className={calendarStyles.publicationDateFallback}>{locale==="ar"?"اختيار اليوم":"Tag auswählen"}
      <input type="date" dir="ltr" value={day??""} min={month+"-01"} max={cells.filter(Boolean).at(-1)??undefined}
        onChange={event=>{
          const date=schoolDateSchema.safeParse(event.target.value).data;
          if(date?.startsWith(month+"-"))choose(date);
        }}/>
    </label>
    <div ref={grid} className={`school-month-grid ${calendarStyles.publicationGrid}`} data-calendar-ready={summary!==undefined} aria-busy={loading} data-month={month}
      role="group" aria-label={text.event} onKeyDown={event=>{
        if(event.defaultPrevented||event.ctrlKey||event.metaKey||event.altKey||!(event.target instanceof HTMLButtonElement))return;
        const dayCell=event.target.dataset.dayCell;
        if(!dayCell)return;
        const shift=event.key==="ArrowRight"?(locale==="ar"?-1:1):event.key==="ArrowLeft"?(locale==="ar"?1:-1)
          :event.key==="ArrowDown"?7:event.key==="ArrowUp"?-7:0;
        if(!shift)return;
        event.preventDefault();
        const target=cells[cells.indexOf(dayCell)+shift];
        if(target)grid.current?.querySelector<HTMLButtonElement>(`[data-day-cell="${target}"]`)?.focus();
      }}>
      {compactWeekdays.map((name,index)=><small key={index} className="comms-weekday" aria-label={weekday.format(new Date(Date.UTC(2024,0,index+1,12)))}>{name}</small>)}
      {cells.map((dayId,index)=>{
        if(!dayId)return <span key={`blank-${index}`} aria-hidden="true"/>;
        const info=summary?.find(item=>item.date===dayId);
        const total=info?.events;
        const teaching=guardian?undefined:info?.teaching;
        return <button type="button" key={dayId} className="plain-button" aria-pressed={day===dayId} aria-current={dayId===today?"date":undefined}
          data-day-cell={dayId} data-today-marker={dayId===today||undefined}
          data-teaching={teaching===true?"yes":teaching===false?"no":undefined} aria-label={shortDate(locale,dayId)+(teaching===true?(locale==="ar"?" · يوم دراسي":" · Unterricht"):teaching===false?(locale==="ar"?" · عطلة":" · Unterrichtsfrei"):"")+(total?` · ${number.format(total)}`:"")} onClick={event=>{eventFocus.current=event.detail===0&&day!==dayId;choose(dayId);}}>
          {number.format(Number(dayId.slice(-2)))}{(total??0)>0&&<span aria-hidden="true" className="school-month-dot">●</span>}
        </button>;
      })}
    </div>
    {!guardian&&<div className="calendar-legend"><span><i data-teaching="yes"/>{locale==="ar"?"يوم دراسي":"Unterricht"}</span><span><i data-teaching="no"/>{locale==="ar"?"عطلة":"Unterrichtsfrei"}</span><span><i className="comms-event-indicator"/>{locale==="ar"?"حدث":"Termin"}</span></div>}
    <div className="header-actions comms-calendar-day-actions">
      {day&&<button type="button" className="plain-button" onClick={()=>choose()}>{text.month}</button>}
      <button type="button" className="plain-button" onClick={selectToday}>{text.today}</button>
    </div>
  </div>;
}

function EventDetailRegion({guardian=false,teacherReadOnly=false,locale,selected,result,edit}:{
  guardian?:boolean;teacherReadOnly?:boolean;
  locale:Locale;selected:string;result:ReturnType<typeof useTimetableRead<PublishingEntry>>;edit:()=>void;
}){
  const entry=result.value?.data;
  const record=entry?.id===selected&&entry.kind==="event"&&(!teacherReadOnly||entry.state==="published"&&entry.publishedAt!==null)?entry:undefined;
  const error=result.value?.error;
  const refused=(error instanceof ApiResponseError&&[401,403,404].includes(error.status))||!!entry&&!record;
  const ready=!!record&&!result.pending&&!error&&!refused;
  const heading=useRef<HTMLHeadingElement>(null),lastFocused=useRef<string|undefined>(undefined);
  useLayoutEffect(()=>{
    if(!ready||!record||lastFocused.current===record.id)return;
    lastFocused.current=record.id;
    heading.current?.focus({preventScroll:true});
  },[ready,record?.id]);
  const content=record?<div className="comms-event-detail" data-event-detail-ready={ready||undefined}>
    <ContentCard locale={locale} record={record} detail heading={heading} guardianEvent={guardian}/>
    {ready&&record.document&&<PublicationDocument locale={locale} record={record}/>}
    {ready&&!teacherReadOnly&&record.canEdit&&<NativeButton onClick={edit}>{words[locale].edit}</NativeButton>}
  </div>:null;
  const state:AsyncState=refused?{kind:"forbidden"}
    :error&&record&&result.value?.confirmedAt?{kind:"stale",content,lastConfirmed:result.value.confirmedAt,retry:result.retry}
    :error?{kind:typeof navigator!=="undefined"&&!navigator.onLine?"offline":"error",retry:result.retry}
    :result.pending&&record?{kind:"refreshing",content,lastConfirmed:result.value?.confirmedAt}
    :!record?{kind:"initialLoading",shape:"detail"}
    :{kind:"ready",content};
  return <AsyncSurface locale={locale} state={state}/>;
}

function NewsDetailRegion({locale,selected,result,guardian,timezone,currentNewsEditor,edit,newsDetailBack,restoreNewsEdit,restorationComplete,settled}:{
  locale:Locale;selected:string;result:ReturnType<typeof useTimetableRead<PublishingEntry>>;
  guardian:boolean;timezone:string;currentNewsEditor:(entry:PublishingEntry)=>boolean;edit:()=>void;newsDetailBack:string;
  restoreNewsEdit:boolean;restorationComplete:()=>void;settled:boolean;
}){
  const entry=result.value?.data;
  const record=entry?.id===selected&&entry.kind==="news"&&(!guardian||entry.state==="published"&&entry.publishedAt!==null&&!entry.canEdit&&!!entry.copy[entry.sourceLocale])?entry:undefined;
  const error=result.value?.error;
  const refused=(error instanceof ApiResponseError&&[401,403,404].includes(error.status))||!!entry&&!record;
  const ready=!!record&&!result.pending&&!error&&!refused;
  const canEdit=!!record&&ready&&currentNewsEditor(record);
  const heading=useRef<HTMLHeadingElement>(null),lastFocused=useRef<string|undefined>(undefined);
  useLayoutEffect(()=>{
    if(!record||refused)return;
    if(restoreNewsEdit&&settled){
      (canEdit?document.getElementById("news-detail-edit")??heading.current:heading.current)?.focus({preventScroll:true});
      lastFocused.current=record.id;
      restorationComplete();
    }else if(ready&&!restoreNewsEdit&&lastFocused.current!==record.id){
      lastFocused.current=record.id;heading.current?.focus({preventScroll:true});
    }
  },[canEdit,ready,record?.id,refused,restorationComplete,restoreNewsEdit,settled]);
  const content=record?<section className="comms-news-detail" data-news-detail-ready={ready||undefined}>
    {guardian?<GuardianNewsCard locale={locale} timezone={timezone} record={record} heading={heading}
      actions={ready&&record.document?<PublicationDocument key={`${record.document.id}:${record.revision}`} locale={locale} record={record} compact/>:undefined}/>
      :<><ContentCard locale={locale} record={record} detail heading={heading}/>
      {ready&&record.document&&<PublicationDocument locale={locale} record={record}/>}</>}
    {canEdit&&<NativeButton id="news-detail-edit" onClick={()=>{if(currentNewsEditor(record))edit();}}>{words[locale].edit}</NativeButton>}
  </section>:null;
  const state:AsyncState=refused?{kind:"forbidden"}
    :!guardian&&error&&record&&result.value?.confirmedAt?{kind:"stale",content,lastConfirmed:result.value.confirmedAt,retry:result.retry}
    :error?{kind:typeof navigator!=="undefined"&&!navigator.onLine?"offline":"error",retry:result.retry}
    :result.pending&&record?{kind:"refreshing",content,lastConfirmed:result.value?.confirmedAt}
    :!record?{kind:"initialLoading",shape:"detail"}
    :{kind:"ready",content};
  return <section data-news-detail-caller={newsDetailBack}><AsyncSurface locale={locale} state={state}/></section>;
}

function GuardianNewsCard({locale,timezone,record,heading,actions}:{locale:Locale;timezone:string;record:PublishingEntry;heading?:React.RefObject<HTMLHeadingElement|null>;actions?:React.ReactNode}){
  const copy=localized(record,locale);
  if(record.kind!=="news"||record.state!=="published"||!record.publishedAt||record.canEdit)return null;
  const className=record.audience.kind==="class"?(locale==="ar"?record.classAr??record.classDe:record.classDe??record.classAr):null;
  let day:string;
  try{day=new Intl.DateTimeFormat(locale,{dateStyle:"medium",timeZone:timezone}).format(new Date(record.publishedAt));}
  catch{day=new Intl.DateTimeFormat(locale,{dateStyle:"medium",timeZone:"UTC"}).format(new Date(record.publishedAt));}
  return <article className={guardianNewsStyles.card} data-parent-news-card={record.id}>
    <h2 dir="auto" id={heading?"news-detail-heading":undefined} tabIndex={heading?-1:undefined} ref={heading}>{copy.title}</h2>
    <time dateTime={record.publishedAt}><bdi>{day}</bdi></time>
    {className&&<small className={guardianNewsStyles.audience}><bdi>{className}</bdi></small>}
    <p dir="auto">{copy.body}</p>
    {actions}
  </article>;
}

function ContentCard({locale,record,detail=false,heading,actions,guardianEvent=false}:{locale:Locale;record:PublishingEntry;detail?:boolean;guardianEvent?:boolean;heading?:React.RefObject<HTMLHeadingElement|null>;actions?:React.ReactNode}){
  const text=words[locale],body=localized(record,locale);
  return <article className="timetable-day native-surface comms-publication-card" data-surface="content">
    <h2 dir="auto" id={heading?(record.kind==="news"?"news-detail-heading":"event-detail-heading"):undefined} tabIndex={heading?-1:undefined} ref={heading}>{body.title}</h2>
    {(!guardianEvent||record.audience.kind==="class")&&<p>{record.audience.kind==="school"?text.school:<bdi>{locale==="ar"?record.classAr:record.classDe}</bdi>}
      {!guardianEvent&&(record.state!=="published"||detail&&record.kind==="news")&&<> · <span className="comms-publication-state" data-state={record.state}>{record.kind==="news"&&record.state==="draft"?(locale==="ar"?"غير منشور":"Nicht veröffentlicht"):text[record.state]}</span></>}</p>}
    {record.kind==="event"&&<EventDate locale={locale} timing={record.timing} zone={record.timezone} guardian={guardianEvent}/>}
    {record.kind==="news"&&record.publishedAt&&<small><bdi>{new Date(record.publishedAt).toLocaleDateString(intl(locale))}</bdi></small>}
    {detail&&<p dir="auto" style={{whiteSpace:"pre-wrap",overflowWrap:"anywhere"}}>{body.body}</p>}
    {actions&&<div className="comms-news-actions">{actions}</div>}
  </article>;
}
function EventDate({locale,timing,zone,guardian=false}:{guardian?:boolean;locale:Locale;timing:Extract<PublishingContent,{timing:unknown}>["timing"];zone:string}){
  const moment=(value:typeof timing.start)=>shortDate(locale,value.date)+(value.time?" · "+value.time:"");
  return <p><bdi>{moment(timing.start)}</bdi>{timing.end&&<> – <bdi>{moment(timing.allDay?{...timing.end,date:asInclusiveEnd(timing.end.date)}:timing.end)}</bdi></>}
    {timing.allDay?<> · {words[locale].allDayLabel}</>:!guardian?<> · <bdi>{zone}</bdi></>:null}</p>;
}


function PublishingEditor({locale,kind,options,record,dismiss,initialDate,allowCreate=true,allowEdit=true}:{
  locale:Locale;kind:Kind;options:PublishingOptions;record?:PublishingEntry;dismiss:(saved?:boolean)=>void;initialDate?:string;allowCreate?:boolean;allowEdit?:boolean;
}){
  const {persona}=useAccountScope(),command=useSchoolCommand(persona),text=words[locale],url=endpoint(kind);
  const router=useRouter(),creatingEvent=kind==="event"&&!record,eventEditor=kind==="event";
  const creatingNews=kind==="news"&&!record;
  const editingNews=kind==="news"&&!!record;
  const newsEditor=creatingNews||editingNews;
  const guidedTask=eventEditor||newsEditor;
  const newsReviewSnapshot=useRef<string|undefined>(undefined);
  const eventReviewSnapshot=useRef<string|undefined>(undefined);
  const newsTitleFocus=useRef<HTMLInputElement>(null),newsBodyFocus=useRef<HTMLTextAreaElement>(null);
  const [newsFieldError,setNewsFieldError]=useState<{locale:Locale;field:"title"|"body"}>();
  const [newsAuthorDenied,setNewsAuthorDenied]=useState(false),[newsAuthorConflict,setNewsAuthorConflict]=useState(false);
  const flight=useRef(false),active=useRef(true),focusPreview=useRef<HTMLHeadingElement>(null);
  const formHeading=useRef<HTMLHeadingElement>(null),publicationReceipt=useRef<HTMLParagraphElement>(null),publicationError=useRef<HTMLParagraphElement>(null);
  useEffect(()=>{active.current=true;return()=>{active.current=false;};},[]);
  const backButton=useRef<HTMLButtonElement>(null);
  const discardTrigger=useRef<HTMLElement>(null),withdrawTrigger=useRef<HTMLButtonElement>(null);
  const [withdrawOpen,setWithdrawOpen]=useState(false);
  const [discardAction,setDiscardAction]=useState<"editor"|{href:string}>();
  const [selected,setSelected]=useState<PublishingEntry|undefined>(record);
  const [language,setLanguage]=useState<Locale>(record?.sourceLocale??locale);
  const [editingLanguage,setEditingLanguage]=useState<Locale>(eventEditor?(record?.sourceLocale??locale):locale);
  const classes=options.classes.filter((choice)=>choice.canWrite);
  const existingClass=record?.audience.kind==="class"?record.audience.classId:undefined;
  const [classId,setClassId]=useState(existingClass??(record?.audience.kind==="school"?"school":""));
  const [copy,setCopy]=useState({ar:record?.copy.ar??{title:"",body:""},de:record?.copy.de??{title:"",body:""}});
  const originalTiming=record?.kind==="event"?record.timing:undefined;
  const [startDate,setStartDate]=useState(originalTiming?.start.date??initialDate??options.schoolDate);
  const [startTime,setStartTime]=useState(originalTiming?.start.time??"09:00");
  const [endDate,setEndDate]=useState(originalTiming?.end?(originalTiming.allDay?asInclusiveEnd(originalTiming.end.date):originalTiming.end.date):"");
  const [endTime,setEndTime]=useState(originalTiming?.end?.time??"10:00");
  const [allDay,setAllDay]=useState(originalTiming?.allDay??true);
  const [reminderEnabled,setReminderEnabled]=useState(originalTiming?.reminderEnabled??false);
  const [hasEnd,setHasEnd]=useState(!!originalTiming?.end);
  const [review,setReview]=useState<PublishingContent>(),[signed,setSigned]=useState(false);
  const [attachmentPending,setAttachmentPending]=useState(false);
  const [newsUncertain,setNewsUncertain]=useState(false),[newsPublished,setNewsPublished]=useState(false);
  const newsAttempt=useRef<{body:unknown;key:string;expected?:string}|undefined>(undefined);
  const [busy,setBusy]=useState(false),[error,setError]=useState(""),[notice,setNotice]=useState("");
  const existingAudience=!!record?.canEdit&&(record.audience.kind==="school"?classId==="school":classId===record.audience.classId);
  const audienceAllowed=(classId==="school"?options.schoolWide:classes.some(choice=>choice.id===classId))||(eventEditor||editingNews)&&existingAudience;
  const newsRevisionChanged=editingNews&&!!record&&!!selected&&record.revision>selected.revision;
  const authority=eventEditor?(creatingEvent?allowCreate&&selected?.canEdit!==false:allowEdit&&selected?.canEdit===true)
    :creatingNews?allowCreate&&!newsAuthorDenied&&!newsAuthorConflict&&(!selected||selected.canEdit)
    :allowEdit&&selected?.canEdit===true&&!newsRevisionChanged&&!newsAuthorDenied&&!newsAuthorConflict;
  const authoringAllowed=authority&&(!guidedTask||audienceAllowed);
  const authoringLocked=busy||newsUncertain||guidedTask&&!authority;
  const editConflict=locale==="ar"?"تغيّر الحدث من مكان آخر. احتفظ بتعديلاتك، أو عُد وافتح أحدث نسخة قبل الحفظ.":"Die Veranstaltung wurde geändert. Behalten Sie Ihre Eingaben oder öffnen Sie vor dem Speichern die aktuelle Version.";
  const writeProblem=(problem:unknown)=>eventEditor&&problem instanceof ApiResponseError&&problem.status===409?editConflict:timetableError(locale,problem);
  const newsConflictText=locale==="ar"?"تغيّر المنشور. احتفظ بتعديلاتك، أو عُد وافتح أحدث نسخة قبل الحفظ.":"Der Beitrag wurde geändert. Behalte deine Eingaben oder öffne vor dem Speichern die aktuelle Version.";
  const effectiveError=editingNews&&(newsRevisionChanged||newsAuthorConflict)?newsConflictText:error;
  function newsWriteProblem(problem:unknown){
    if(newsEditor&&problem instanceof ApiResponseError){
      if([401,403,404].includes(problem.status)){setNewsAuthorDenied(true);return text.noAudience;}
      if(problem.status===409)setNewsAuthorConflict(true);
      if(problem.status===409)return newsConflictText;
    }
    return writeProblem(problem);
  }
  const candidate={
    audience:classId==="school"?{kind:"school"}:{kind:"class",classId},sourceLocale:language,
    copy:Object.fromEntries(originalLocales.filter((key)=>copy[key].title.trim()||copy[key].body.trim()).map((key)=>[key,copy[key]])),
  };
  const timing=kind==="event"?{start:{date:startDate,time:allDay?null:startTime},
    end:hasEnd?{date:allDay&&schoolDateSchema.safeParse(endDate).success?asExclusiveEnd(endDate):endDate,time:allDay?null:endTime}:null,
    allDay,reminderEnabled}:undefined;
  const draft=kind==="news"?newsDraft.safeParse(candidate):eventDraft.safeParse({...candidate,timing});
  const editorState=JSON.stringify([classId,language,copy,timing]);
  const savedState=useRef(editorState);
  const dirty=savedState.current!==editorState;

  useLayoutEffect(()=>{if(guidedTask)(review?focusPreview.current:formHeading.current)?.focus({preventScroll:true});},[guidedTask,review]);
  useLayoutEffect(()=>{
    if(guidedTask&&!busy){
      if(newsEditor&&newsFieldError&&newsFieldError.locale===editingLanguage)
        (newsFieldError.field==="title"?newsTitleFocus.current:newsBodyFocus.current)?.focus();
      else if(effectiveError)publicationError.current?.focus();
      else if(notice)publicationReceipt.current?.focus({preventScroll:true});
    }
  },[guidedTask,busy,effectiveError,notice,newsEditor,newsFieldError,editingLanguage]);
  function requestExit(){
    if(flight.current||busy||newsUncertain)return;
    if(!dirty){dismiss(eventEditor?false:!!selected);return;}
    discardTrigger.current=backButton.current;
    setDiscardAction("editor");
  }
  function reloadNewsVersion(){requestExit();}
  useEffect(()=>{
    if(!dirty&&!busy&&!newsUncertain)return;
    const unload=(event:BeforeUnloadEvent)=>{event.preventDefault();event.returnValue="";};
    const link=(event:MouseEvent)=>{
      if(event.defaultPrevented||event.button!==0||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey||!(event.target instanceof Element))return;
      const anchor=event.target.closest<HTMLAnchorElement>("a[href]");
      if(!anchor||anchor.target&&anchor.target!=="_self"||anchor.hasAttribute("download")||anchor.getAttribute("href")?.startsWith("#"))return;
      const target=new URL(anchor.href);
      if(target.origin!==window.location.origin)return;
      event.preventDefault();event.stopPropagation();
      if(busy||flight.current||newsUncertain)return;
      discardTrigger.current=anchor;
      setDiscardAction({href:target.pathname+target.search+target.hash});
    };
    const stopHistory=guardHistoryExit((window as Window&{navigation?:EventTarget}).navigation,()=>{
      if(busy||flight.current||newsUncertain)return;
      discardTrigger.current=backButton.current;
      setDiscardAction("editor");
    });
    window.addEventListener("beforeunload",unload);
    document.addEventListener("click",link,true);
    return()=>{window.removeEventListener("beforeunload",unload);document.removeEventListener("click",link,true);stopHistory();};
  },[dirty,busy,newsUncertain]);
  function preview(event:FormEvent){
    event.preventDefault();
    if(flight.current||busy)return;
    if(newsEditor&&!authoringAllowed){setNewsFieldError(undefined);setError(text.noAudience);return;}
    if(newsEditor&&!draft.success){
      const missing=[language,...originalLocales.filter(key=>key!==language)].find(key=>
        (key===language||copy[key].title.trim()||copy[key].body.trim())&&(!copy[key].title.trim()||!copy[key].body.trim()));
      if(missing){
        setEditingLanguage(missing);
        setNewsFieldError({locale:missing,field:copy[missing].title.trim()?"body":"title"});
      }
      setError(locale==="ar"?"راجع العنوان والنص لكل لغة استخدمتها.":"Prüfe Titel und Text für jede verwendete Sprache.");
      return;
    }
    if(eventEditor&&(!authoringAllowed||!draft.success)){
      if(!authoringAllowed)setError(text.noAudience);
      else if(!copy[language].title.trim()||!copy[language].body.trim()){
        setEditingLanguage(language);
        setError(locale==="ar"?"اكتب العنوان والنص باللغة الأصلية.":"Geben Sie Titel und Text in der Originalsprache ein.");
      }else setError(locale==="ar"?"راجع النص وتوقيت البداية والنهاية.":"Prüfen Sie den Text und Beginn und Ende.");
      return;
    }
    if(!draft.success)return;
    if(newsEditor){newsReviewSnapshot.current=editorState;setNewsFieldError(undefined);}
    if(eventEditor)eventReviewSnapshot.current=editorState;
    setReview(draft.data);setError("");setNotice("");setSigned(!!(newsEditor&&selected?.state==="draft"&&selected.sourceLocale===draft.data.sourceLocale&&JSON.stringify(selected.audience)===JSON.stringify(draft.data.audience)&&originalLocales.every(key=>selected.copy[key]?.title===draft.data.copy[key]?.title&&selected.copy[key]?.body===draft.data.copy[key]?.body)));
  }
  async function save(){
    if(!review||busy||flight.current||newsUncertain||!authoringAllowed)return;
    if(newsEditor&&newsReviewSnapshot.current!==editorState||eventEditor&&eventReviewSnapshot.current!==editorState)return;
    flight.current=true;setBusy(true);setError("");
    try{
      const result=selected
        ?await command(`${url}/${selected.id}`,"PATCH",{...review,revision:selected.revision,action:"save"},schoolPublishingEntry)
        :await command(url,"POST",review,schoolPublishingEntry);
      if(!active.current)return;
      if(newsEditor&&(result.kind!=="news"||(!selected&&result.state!=="draft")||
        (selected&&(result.id!==selected.id||result.revision<selected.revision||result.revision===selected.revision&&(!originalLocales.every(key=>result.copy[key]?.title===review.copy[key]?.title&&result.copy[key]?.body===review.copy[key]?.body)||result.sourceLocale!==review.sourceLocale||JSON.stringify(result.audience)!==JSON.stringify(review.audience))))))throw new Error("Invalid News draft receipt");
      if(eventEditor&&(result.kind!=="event"||result.state!=="draft"||selected&&result.id!==selected.id))throw new Error("Invalid private attachment staging receipt");
      if(!eventEditor)savedState.current=editorState;
      setSelected(result);setSigned(true);setNotice(newsEditor||eventEditor?"":text.saved);
    }catch(problem){if(active.current)setError(newsWriteProblem(problem));}
    finally{flight.current=false;if(active.current)setBusy(false);}
  }
  async function publishEvent(){
    if(!eventEditor||!review||!("timing" in review)||eventReviewSnapshot.current!==editorState||!authoringAllowed||attachmentPending||busy||flight.current)return;
    const target=selected?{id:selected.id,revision:selected.revision}:undefined;
    const body={content:review,...(target?{target}:{})};
    const attempt=newsAttempt.current??{body,key:crypto.randomUUID(),expected:selected?.id};
    if(JSON.stringify(attempt.body)!==JSON.stringify(body))return;
    newsAttempt.current=attempt;
    flight.current=true;setBusy(true);setError("");
    try{
      const result=await command("/events/publish","POST",attempt.body,schoolPublishingEntry,attempt.key);
      if(!active.current)return;
      const actual=result.kind==="event"?eventDraft.safeParse({audience:result.audience,sourceLocale:result.sourceLocale,copy:result.copy,timing:result.timing}):null;
      if(result.kind!=="event"||result.state!=="published"||!result.publishedAt||
        target&&(result.id!==target.id||result.revision<target.revision)||!actual?.success||
        JSON.stringify(actual.data)!==JSON.stringify(review))throw new Error("Invalid event publication receipt");
      savedState.current=editorState;setSelected(result);setSigned(true);setNotice(text.publishedDone);setReview(undefined);setNewsUncertain(false);newsAttempt.current=undefined;
      dismiss(true);
    }catch(problem){if(active.current){if(problem instanceof ApiResponseError&&problem.status<500&&![408,429].includes(problem.status)&&!newsUncertain){newsAttempt.current=undefined;setError(writeProblem(problem));}else{setNewsUncertain(true);setError(locale==="ar"?"لم يصل تأكيد النشر. أعد العملية نفسها دون تكرار الحدث.":"Die Bestätigung fehlt. Wiederhole denselben Vorgang, ohne eine weitere Veranstaltung anzulegen.");}}}
    finally{flight.current=false;if(active.current)setBusy(false);}
  }
  async function publishNews(){
    if(!review||"timing" in review||!newsEditor||busy||flight.current||attachmentPending||!authoringAllowed||newsPublished||newsReviewSnapshot.current!==editorState)return;
    const body={content:review,...(selected?{target:{id:selected.id,revision:selected.revision}}:{})};
    const attempt=newsAttempt.current??{body,key:crypto.randomUUID(),expected:selected?.id};
    if(JSON.stringify(attempt.body)!==JSON.stringify(body))return;
    newsAttempt.current=attempt;flight.current=true;setBusy(true);setError("");
    try{
      const result=await command("/news/publish","POST",attempt.body,schoolPublishingEntry,attempt.key);
      if(!active.current)return;
      const sameCopy=originalLocales.every(key=>result.copy[key]?.title===review.copy[key]?.title&&result.copy[key]?.body===review.copy[key]?.body);
      const sameAudience=result.audience.kind===review.audience.kind&&(result.audience.kind!=="class"||review.audience.kind==="class"&&result.audience.classId===review.audience.classId);
      if(result.kind!=="news"||result.state!=="published"||!result.publishedAt||attempt.expected&&result.id!==attempt.expected||selected&&result.revision<selected.revision||!sameCopy||!sameAudience||result.sourceLocale!==review.sourceLocale)
        throw new Error("Unverified news publication receipt");
      savedState.current=editorState;setSelected(result);setSigned(true);setNewsPublished(true);setNewsUncertain(false);newsAttempt.current=undefined;setNotice(text.publishedDone);
    }catch(problem){
      if(!active.current)return;
      if(problem instanceof ApiResponseError&&problem.status<500&&![408,429].includes(problem.status)){
        if(newsUncertain){setError(locale==="ar"?"تعذر تأكيد العملية السابقة. لا تنشر خبرًا جديدًا بديلًا.":"Die frühere Veröffentlichung konnte nicht bestätigt werden. Lege keinen weiteren Beitrag an.");}
        else{setNewsUncertain(false);newsAttempt.current=undefined;setError(newsWriteProblem(problem));}
      }else{
        setNewsUncertain(true);setError(locale==="ar"?"لم يصل تأكيد النشر. أعد نفس العملية للتحقق دون تكرار المنشور.":"Die Bestätigung fehlt. Wiederhole denselben Vorgang, ohne einen weiteren Beitrag anzulegen.");
      }
    }finally{flight.current=false;if(active.current)setBusy(false);}
  }
  async function lifecycle(action:"publish"|"withdraw",confirmedWithdraw=false){
    if(!selected||busy||flight.current||newsUncertain||action==="publish"&&(!signed||attachmentPending)||!authoringAllowed)return;
    if(newsEditor&&(selected.kind!=="news"||action==="publish"&&newsReviewSnapshot.current!==editorState||action==="withdraw"&&selected.state!=="published"))return;
    if(action==="withdraw"&&!confirmedWithdraw){setWithdrawOpen(true);return;}
    setWithdrawOpen(false);
    flight.current=true;setBusy(true);setError("");
    try{
      const record=await command(`${url}/${selected.id}`,"PATCH",{revision:selected.revision,action},schoolPublishingEntry);
      if(!active.current)return;
      const expected=action==="publish"?"published":"withdrawn";
      if(newsEditor&&(record.kind!=="news"||record.id!==selected.id||record.state!==expected||record.revision<=selected.revision))
        throw new Error("Invalid News lifecycle receipt");
      setSelected(record);setNotice(action==="publish"?text.publishedDone:text.withdrawnDone);
    }catch(problem){if(active.current)setError(newsWriteProblem(problem));}
    finally{flight.current=false;if(active.current)setBusy(false);}
  }
  const choice=classes.find((item)=>item.id===classId);
  const reviewName=choice?(locale==="ar"?choice.nameAr:choice.nameDe):(locale==="ar"?record?.classAr:record?.classDe);
  const AudienceSelect=eventEditor?NativeScopeSelect:"select";
  return <div className={`auth-form${eventEditor?" comms-event-editor":newsEditor?" comms-news-editor":""}`} aria-busy={busy}>
    {effectiveError&&<p id={editingNews&&(newsRevisionChanged||newsAuthorConflict)?"news-edit-conflict":newsEditor?"news-publishing-error":undefined}
      ref={publicationError} tabIndex={-1} role="alert">{effectiveError}</p>}
    {editingNews&&(newsAuthorConflict||newsRevisionChanged)&&<NativeButton onClick={reloadNewsVersion}>{locale==="ar"?"اعرض آخر نسخة":"Aktuelle Version anzeigen"}</NativeButton>}
    {notice&&!(editingNews&&(newsAuthorConflict||newsRevisionChanged))&&<p ref={publicationReceipt} tabIndex={-1} role="status">{notice}</p>}
    <ActiveTask/>
    {guidedTask&&!review&&<h2 ref={formHeading} tabIndex={-1}>{creatingNews?text.write:creatingEvent?text.writeEvent:text.edit}</h2>}
    {selected&&!eventEditor&&(!newsEditor||selected.state!=="draft")&&<p>{text[selected.state]}</p>}
    {review?<section className="notice auth-form">
      <h2 ref={focusPreview} tabIndex={guidedTask?-1:undefined}>{text.preview}</h2>
      <p>{review.audience.kind==="school"?text.school:<bdi>{reviewName}</bdi>}</p>
      {"timing" in review&&<EventDate locale={locale} timing={review.timing} zone={options.timezone}/>}
      {eventEditor?<p>{locale==="ar"?"سيُعرض الحدث فور نشره.":"Die Veranstaltung wird nach Bestätigung sofort veröffentlicht."}</p>:!newsEditor?<><p>{locale==="ar"?"القناة: منشور مدرسي في التطبيق، بدون رد جماعي. يمكن إضافة مرفق خاص اختياري إلى المسودة.":"Kanal: Schulbeitrag in der App, ohne Gruppen-Antwort. Ein optionaler privater Anhang kann zum Entwurf hinzugefügt werden."}</p>
      <p>{selected?.state==="published"?(locale==="ar"?"حفظ تعديل منشور قائم يحدّثه فورًا.":"Speichern aktualisiert einen veröffentlichten Beitrag sofort."):(locale==="ar"?"حفظ المسودة لا ينشرها. النشر بعد التأكيد مباشرة؛ موعد الحدث ليس موعد النشر.":"Speichern bleibt privat. Veröffentlichung unmittelbar nach Bestätigung; der Veranstaltungstermin ist kein Veröffentlichungszeitpunkt.")}</p></>:null}
      {(()=>{
        const preview=options.notificationPreview;
        const count=preview?.counts.find(row=>row.classId===(review.audience.kind==="school"?null:review.audience.classId));
        return <p>{locale==="ar"?"مستلمو الإشعار المؤهلون عند تحميل الخيارات:":"Berechtigte Benachrichtigungsempfänger beim Laden der Optionen:"} {count?<bdi>{new Intl.NumberFormat(intl(locale)).format(count.eligibleCount)}</bdi>:(locale==="ar"?"غير متاح":"Nicht verfügbar")}. {locale==="ar"?"قد يتغير العدد؛ لا يعني التسليم.":"Die Anzahl kann sich ändern; keine Zustellbestätigung."}</p>;
      })()}

      {originalLocales.map((key)=>{
        const value=review.copy[key];
        return value&&<article className="timetable-day" lang={key} dir={key==="ar"?"rtl":"ltr"} key={key}>
          <h3 dir="auto">{value.title}</h3>
          <p dir="auto" style={{whiteSpace:"pre-wrap",overflowWrap:"anywhere"}}>{value.body}</p>
        </article>;
      })}
      {selected&&<PublicationDocument key={selected.id} locale={locale} record={selected} editable={signed&&selected.state==="draft"&&authoringAllowed&&!newsUncertain&&!newsPublished} disabled={busy||newsUncertain}
        onBusy={value=>{flight.current=value;setBusy(value);}} onPending={setAttachmentPending}
        onUpdated={value=>{if(active.current&&value.id===selected.id){setSelected(value);setSigned(true);setNotice(eventEditor?(locale==="ar"?"تم تعديل المرفق.":"Anhang geändert."):(locale==="ar"?"حُفظ تعديل المرفق. راجع المنشور قبل النشر.":"Anhang geändert. Prüfe den Beitrag vor dem Veröffentlichen."));}}}/>}
      {!selected&&!eventEditor&&!newsEditor&&<p>{locale==="ar"?"يمكن إضافة مرفق اختياري بعد حفظ المسودة.":"Ein optionaler Anhang kann nach dem Speichern des Entwurfs hinzugefügt werden."}</p>}
      {eventEditor&&!selected&&!newsUncertain&&<NativeButton disabled={!authoringAllowed||busy} onClick={()=>void save()}>{locale==="ar"?"إضافة مرفق (اختياري)":"Anhang hinzufügen (optional)"}</NativeButton>}
<NativeActionGroup>
        {eventEditor?<>
        {eventEditor&&<NativeButton variant="primary" busy={busy} busyLabel={text.busy} disabled={!authoringAllowed||attachmentPending} onClick={()=>void publishEvent()}>{newsUncertain?(locale==="ar"?"أعد تأكيد النشر":"Veröffentlichung erneut bestätigen"):selected?.state==="published"?text.save:text.publish}</NativeButton>}
          <NativeButton disabled={busy||attachmentPending||newsUncertain} onClick={()=>setReview(undefined)}>{text.edit}</NativeButton>
        </>:newsEditor?<>
          {!newsPublished&&<NativeButton variant="primary" busy={busy} busyLabel={text.busy} disabled={!authoringAllowed||attachmentPending} onClick={()=>void publishNews()}>{newsUncertain?(locale==="ar"?"أعد تأكيد النشر":"Veröffentlichung erneut bestätigen"):text.publish}</NativeButton>}
          {!newsPublished&&!newsUncertain&&(!selected||selected.state==="draft"&&!signed)&&<NativeButton disabled={busy||!authoringAllowed} onClick={()=>void save()}>{locale==="ar"?"إضافة مرفق (اختياري)":"Anhang hinzufügen (optional)"}</NativeButton>}
          {newsPublished?<NativeButton variant="primary" onClick={()=>dismiss(true)}>{locale==="ar"?"تم":"Fertig"}</NativeButton>:<NativeButton disabled={busy||attachmentPending||newsUncertain} onClick={()=>setReview(undefined)}>{text.edit}</NativeButton>}
        </>:<>
          {!signed&&<NativeButton variant="primary" busy={busy} busyLabel={text.busy} disabled={!authoringAllowed} onClick={()=>void save()}>{text.save}</NativeButton>}
          {signed&&selected?.state!=="published"&&<NativeButton variant="primary" busy={busy} busyLabel={text.busy} disabled={!authoringAllowed||attachmentPending} onClick={()=>void lifecycle("publish")}>{text.publish}</NativeButton>}
          <NativeButton disabled={busy||attachmentPending} onClick={()=>setReview(undefined)}>{text.edit}</NativeButton>
        </>}
      </NativeActionGroup>
    </section>:<form className="auth-form" onSubmit={preview} noValidate={guidedTask}>
      <label>{text.audience}<AudienceSelect value={classId} onChange={(event)=>{setClassId(event.target.value);if(newsEditor)setError("");}} disabled={authoringLocked}>
        <option value="">{locale==="ar"?"اختر المستلمين":"Empfänger auswählen"}</option>
        {(options.schoolWide||(eventEditor||editingNews)&&record?.canEdit&&record.audience.kind==="school")&&<option value="school">{text.school}</option>}
        {existingClass&&!classes.some((item)=>item.id===existingClass)&&<option value={existingClass}>{reviewName}</option>}
        {classes.map((item)=><option key={item.id} value={item.id}>{item.code} · {locale==="ar"?item.nameAr:item.nameDe}</option>)}
      </AudienceSelect></label>
      {!eventEditor&&<label>{text.original}<select value={language} onChange={(event)=>{setLanguage(event.target.value as Locale);if(newsEditor){setNewsFieldError(undefined);setError("");}}} disabled={authoringLocked}>
        {originalLocales.map((key)=><option key={key} value={key}>{text[key]}</option>)}
      </select></label>}
      <div className="comms-segments" role="group" aria-label={locale==="ar"?"لغة النص":"Textsprache"}>{originalLocales.map(key=><button type="button" key={key} aria-pressed={editingLanguage===key} disabled={authoringLocked} onClick={()=>{if(eventEditor&&!record&&!copy[language].title.trim()&&!copy[language].body.trim())setLanguage(key);setEditingLanguage(key);}}>{text[key]}{copy[key].title.trim()&&copy[key].body.trim()?" ✓":""}</button>)}</div>
      {[editingLanguage].map((key)=><fieldset className="auth-form" key={key} lang={key} disabled={authoringLocked}>
        <legend>{text[key]}</legend>
        <label>{text.title}<input dir={key==="ar"?"rtl":"ltr"} required={language===key} value={copy[key].title} maxLength={180}
          ref={newsEditor?newsTitleFocus:undefined}
          aria-invalid={newsEditor&&newsFieldError?.locale===key&&newsFieldError.field==="title"||undefined}
          aria-describedby={newsEditor&&newsFieldError?.locale===key&&newsFieldError.field==="title"?"news-publishing-error":undefined}
          onChange={event=>{setCopy({...copy,[key]:{...copy[key],title:event.target.value}});if(newsEditor&&newsFieldError){setNewsFieldError(undefined);setError("");}}}/></label>
        <label>{text.body}<textarea dir={key==="ar"?"rtl":"ltr"} required={language===key} value={copy[key].body} maxLength={4000} rows={4}
          ref={newsEditor?newsBodyFocus:undefined}
          aria-invalid={newsEditor&&newsFieldError?.locale===key&&newsFieldError.field==="body"||undefined}
          aria-describedby={newsEditor&&newsFieldError?.locale===key&&newsFieldError.field==="body"?"news-publishing-error":undefined}
          onChange={event=>{setCopy({...copy,[key]:{...copy[key],body:event.target.value}});if(newsEditor&&newsFieldError){setNewsFieldError(undefined);setError("");}}}/></label>
      </fieldset>)}
      {kind==="event"&&<fieldset className="auth-form" disabled={busy}>
        <legend>{options.timezone}</legend>
        <NativeChoiceRow checked={allDay} onChange={event=>setAllDay(event.target.checked)}>{text.allDay}</NativeChoiceRow>
        <NativeChoiceRow checked={reminderEnabled} onChange={event=>setReminderEnabled(event.target.checked)}>{text.reminder}</NativeChoiceRow>
        <label>{text.start}<input dir="ltr" type="date" required value={startDate} onChange={(event)=>setStartDate(event.target.value)}/></label>
        {!allDay&&<label>{text.start}<input dir="ltr" type="time" required value={startTime} onChange={(event)=>setStartTime(event.target.value)}/></label>}
        <NativeChoiceRow checked={hasEnd} onChange={event=>{setHasEnd(event.target.checked);
          if(event.target.checked&&!endDate)setEndDate(startDate);}}>{text.endOptional}</NativeChoiceRow>
        {hasEnd&&<label>{allDay?text.endDate:text.end}<input dir="ltr" type="date" required value={endDate}
          onChange={(event)=>setEndDate(event.target.value)}/></label>}
        {hasEnd&&!allDay&&<label>{text.end}<input dir="ltr" type="time" required value={endTime} onChange={(event)=>setEndTime(event.target.value)}/></label>}
      </fieldset>}
      <button type="submit" className="primary-button" disabled={busy||(!guidedTask&&!draft.success)||guidedTask&&!authority}>{text.preview}</button>
    </form>}
    <div className="header-actions">
      {selected?.state==="published"&&<button ref={withdrawTrigger} type="button" className="plain-button" disabled={busy||!authority||newsUncertain||newsPublished} onClick={()=>void lifecycle("withdraw")}>{text.withdraw}</button>}
      <button ref={backButton} type="button" className="plain-button" disabled={busy||newsUncertain} onClick={requestExit}>{text.back}</button>
    </div>
    <NativeOverlay open={withdrawOpen} trigger={withdrawTrigger} className={kind==="news"?confirmationStyles.discardConfirmation:undefined} aria-label={text.withdrawQuestion} onDismiss={()=>setWithdrawOpen(false)}>
      <h2>{text.withdrawQuestion}</h2>
      <NativeActionGroup><NativeButton autoFocus onClick={()=>setWithdrawOpen(false)}>{text.keepDraft}</NativeButton>
        <NativeButton variant="destructive" disabled={busy} onClick={()=>void lifecycle("withdraw",true)}>{text.withdraw}</NativeButton></NativeActionGroup>
    </NativeOverlay>
    <NativeOverlay open={!!discardAction} trigger={discardTrigger} className={kind==="news"?confirmationStyles.discardConfirmation:"scope-sheet"} aria-label={text.discardQuestion} onDismiss={()=>setDiscardAction(undefined)}>
      <h2>{text.discardQuestion}</h2>
      <NativeActionGroup>
        <NativeButton autoFocus onClick={()=>setDiscardAction(undefined)}>{text.keepDraft}</NativeButton>
        <NativeButton variant="destructive" disabled={busy} onClick={()=>{
          if(!discardAction||busy)return;
          savedState.current=editorState;
          setDiscardAction(undefined);
          if(discardAction==="editor")dismiss(eventEditor?false:!!selected);
          else router.push(discardAction.href);
        }}>{text.discardDraft}</NativeButton>
      </NativeActionGroup>
    </NativeOverlay>
  </div>;
}

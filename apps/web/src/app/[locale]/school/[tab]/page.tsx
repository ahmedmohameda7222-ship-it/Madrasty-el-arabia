import { presentationParams } from "@/server/identity/ui-locale";
import { notFound, redirect } from "next/navigation";
import { schoolDateSchema, type Locale } from "@madrasty/contracts";
import { z } from "zod";
import { SchoolHome } from "@/features/school/SchoolHome";
import { HomeGreeting } from "@/features/school/HomeGreeting";
import { resolveGuardianInvitationOwner } from "@/server/identity/invitation-owner";
import { schoolProfile } from "@/server/identity/profile";
import { webSchoolSession } from "@/server/identity/web-session";
import { schoolMenuAccess, schoolMenuKeys } from "@/server/access/capabilities";
import { DailyAttendance } from "@/features/attendance/DailySheet";
import { Children, StudentsDirectoryWorkspace } from "@/features/school/Families";
import { dictionary } from "@/i18n";
import { CommunicationHub } from "@/features/comms/CommunicationHub";
import { SchoolPublishing } from "@/features/comms/SchoolPublishing";
import { AsyncSurface,RouteReadFailure } from "@/ui/AsyncSurface";
import { ApiError } from "@/server/http";
import { MoreGroup, MoreLink } from "@/ui/MoreGroup";
import { AdminMoreMenu } from "@/features/school/AdminMoreMenu";
import { Icon } from "@/ui/Icon";

const tabs = ["home", "students", "attendance", "children", "messages", "calendar", "more"] as const;
type Tab = typeof tabs[number];

export default async function SchoolPage({ params, searchParams }: {
  params: Promise<{ locale: Locale; tab: string }>;
  searchParams: Promise<{ asOf?: string; guardian?: string; student?:string; link?: string; child?: string; class?:string; date?:string; thread?:string; section?:string; announcement?:string; month?:string; day?:string; classId?:string; view?:string; item?:string; add?:string; batchId?:string; invite?:string }>;
}) {
  const [{ locale, tab }, search, session] = await Promise.all([presentationParams(params), searchParams, webSchoolSession()]);
  if (!(tabs as readonly string[]).includes(tab)) notFound();
  if (!session) redirect(`/${locale}/account/sign-in?next=${encodeURIComponent(`/${locale}/school/${tab}`)}`);

  if (tab==="more" && session.activePersona==="guardian") redirect(`/${locale}/account/preferences`);
  const specific = { admin: "students", teacher: "attendance", guardian: "children" } as const;
  if (!["home", "messages", "calendar", "more", specific[session.activePersona]].includes(tab)) notFound();
  if (tab==="messages" && search.section==="broadcasts" && !search.thread) {
    const announcement=z.uuid().safeParse(search.announcement).data;
    redirect(announcement?`/${locale}/school/more/broadcasts?announcement=${announcement}`:`/${locale}/school/messages`);
  }
  if (tab==="messages" && search.section==="feed" && !search.thread) redirect(`/${locale}/school/more/updates`);
  if (tab==="messages" && search.section==="broadcast-compose" && !search.thread && session.activePersona==="admin") redirect(`/${locale}/school/more/updates`);
  if (tab==="messages" && search.section==="calendar" && !search.thread) {
    const query=new URLSearchParams();
    for (const key of ["month","day","classId","view","item","add"] as const) { const value=search[key]; if(typeof value==="string"&&value)query.set(key,value); }
    redirect(`/${locale}/school/calendar${query.size?"?"+query:""}`);
  }
  const text = dictionary(locale);
  let menu:Pick<Awaited<ReturnType<typeof schoolMenuAccess>>,"capabilities"|"moderation"|"stopManager">={capabilities:[],moderation:false,stopManager:false};
  if(tab==="more"||tab==="students"){
    try{menu=await schoolMenuAccess(session);}
    catch(error){
      const denied=error instanceof ApiError&&["unauthenticated","forbidden","not_found"].includes(error.code);
      return <><h1>{tab==="students"?text.students:text.more}</h1><RouteReadFailure locale={locale} denied={denied}/></>;
    }
  }
  // The existing request-scoped menu authorization is shared with the shell.
  // If it is unavailable on Home, omit the privileged shortcut rather than
  // inventing access or suppressing the otherwise independent dashboard read.
  if(tab==="home"&&session.activePersona==="admin")menu=await schoolMenuAccess(session).catch(()=>menu);
  const {capabilities,stopManager}=menu;
  const [, calendar, placement, teacherInvites, academic, attendance, bank, billing, finance, posting] = schoolMenuKeys.map(key => capabilities.some(capability=>capability===key));
  const showLearning=session.activePersona!=="admin"||calendar||academic||teacherInvites;
  const showAdmissions=placement||calendar||academic||session.activePersona==="guardian";
  const showFinance=session.activePersona!=="guardian"&&(finance||billing||posting||bank);
  const families = tab === "students" && placement;
  if (tab === "students" && !families) notFound();
  if(families&&(search.invite!==undefined||search.batchId!==undefined)){
    const invitation=z.uuid().safeParse(search.invite).data;
    if(!invitation)redirect(`/${locale}/school/students`);
    let guardian:string|null;
    try{guardian=await resolveGuardianInvitationOwner(session,invitation);}
    catch(error){const denied=error instanceof ApiError&&["unauthenticated","forbidden","not_found"].includes(error.code);return <RouteReadFailure locale={locale} denied={denied}/>;}
    if(!guardian)return <RouteReadFailure locale={locale} denied/>;
    redirect(`/${locale}/school/students?guardian=${guardian}`);
  }
  const familyAccess = families ? [billing, finance, posting, attendance, academic, stopManager] : [false,false,false,false,false,false];
  const welcome=tab==="home"?await schoolProfile(session).catch(()=>null):null;
  return (
    <>
      {tab === "home" ? <HomeGreeting locale={locale} name={welcome?.displayName} persona={session.personas.length>1?session.activePersona:undefined} /> : tab !== "messages" && tab !== "students" && (
        <h1>{tab === "calendar" ? (locale === "ar" ? "التقويم" : "Kalender") : text[tab as Exclude<Tab, "calendar">]}</h1>
      )}
      {tab==="messages"&&<CommunicationHub locale={locale} thread={z.uuid().safeParse(search.thread).data} section={search.section}/>}
      {tab==="calendar"&&<SchoolPublishing locale={locale} kind="event" embedded selected={z.uuid().safeParse(search.item).data} create={search.add==="1"}/>}
      {tab === "home" && <SchoolHome locale={locale} asOf={schoolDateSchema.safeParse(search.asOf).data} adminAccess={session.activePersona==="admin"?{students:placement,classes:calendar||placement||academic,teachers:calendar||academic,finance:finance||posting,invoices:finance||billing||posting,attendance:attendance&&academic,schedule:calendar||academic,pause:stopManager}:undefined} />}
      {families&&<StudentsDirectoryWorkspace locale={locale} access={{financeIssue:familyAccess[0],financeRead:familyAccess[0]||familyAccess[1]||familyAccess[2],oversight:familyAccess[3]&&familyAccess[4],stops:familyAccess[5]}}/>}
      {tab === "children" && <Children locale={locale} />}
      {tab === "attendance" && session.activePersona === "teacher" && <DailyAttendance locale={locale} initialClass={z.uuid().safeParse(search.class).data} initialDate={schoolDateSchema.safeParse(search.date).data} />}
      {tab === "more" && session.activePersona==="admin"&&<AdminMoreMenu locale={locale} access={{classes:calendar||placement||academic,staff:calendar||academic||teacherInvites,timetable:calendar||academic,calendar,finance:finance||posting}}/>}
      {tab === "more" && session.activePersona!=="admin"&&<div className="more-index">
        {!showLearning&&!showAdmissions&&!showFinance&&<AsyncSurface locale={locale} state={{kind:"empty"}}/>}
        {session.activePersona==="teacher"&&<MoreGroup group="teaching" title={<><Icon name="school"/>{locale==="ar"?"التدريس":"Unterricht"}</>}><div className="more-rows">
            <MoreLink href={`/${locale}/school/more/unterricht`}>{locale==="ar"?"التدريس":"Unterricht"}</MoreLink>
            {session.activePersona==="teacher"&&<MoreLink href={`/${locale}/school/more/homework`}>{locale==="ar"?"الواجبات":"Hausaufgaben"}</MoreLink>}
            {session.activePersona==="teacher"&&<MoreLink href={`/${locale}/school/more/exams`}>{locale==="ar"?"الامتحانات":"Prüfungen"}</MoreLink>}
            {session.activePersona==="teacher"&&<MoreLink href={`/${locale}/school/more/evaluations`}>{locale==="ar"?"التقييمات الدورية":"Regelmäßige Beurteilungen"}</MoreLink>}
        </div></MoreGroup>}
        {showLearning&&<MoreGroup group="learning" title={<><Icon name="school"/>{session.activePersona==="teacher"?(locale==="ar"?"إدارة الفصل والتقارير":"Klasse und Berichte"):(locale === "ar" ? "التعليم والحضور" : "Unterricht und Anwesenheit")}</>}>
          <div className="more-rows">
            {(calendar || academic || teacherInvites) && <MoreLink href={`/${locale}/school/more/assignments`}>{locale === "ar" ? "المعلمون والإدارة" : "Lehrkräfte und Verwaltung"}</MoreLink>}
            <MoreLink href={`/${locale}/school/more/timetable`}>{locale === "ar" ? "الجدول الأسبوعي" : "Wochenplan"}</MoreLink>
            {session.activePersona==="teacher" && <MoreLink href={`/${locale}/school/attendance`}>{locale === "ar" ? "مراجعة الحضور" : "Anwesenheit prüfen"}</MoreLink>}
          </div></MoreGroup>}
        {showAdmissions&&<MoreGroup group="admissions" title={<><Icon name="students"/>{locale==="ar"?"القيد وشؤون الطلبة":"Aufnahme und Schulverwaltung"}</>}><div className="more-rows">
            {(calendar || placement || academic) && <MoreLink href={`/${locale}/school/more/classes`}>{locale === "ar" ? "الفصول وقيد الطلبة" : "Klassen und Einschreibungen"}</MoreLink>}
            {calendar && <MoreLink href={`/${locale}/school/more/calendar`}>{locale === "ar" ? "السنة الدراسية والتقويم" : "Schuljahr und Kalender"}</MoreLink>}
            {session.activePersona==="guardian"&&<MoreLink href={`/${locale}/school/more/enrollment-stops`}>{locale==="ar"?"التوقف المؤقت":"Teilnahmepausen"}</MoreLink>}
          </div>
        </MoreGroup>}
        {showFinance&&<MoreGroup group="finance" title={<><Icon name="receipt"/>{locale==="ar"?"الحسابات":"Buchhaltung"}</>}>
          <div className="more-rows">
            {(finance||posting)&&<MoreLink href={`/${locale}/school/more/finance-reports`}>{locale==="ar"?"ملخص الحسابات":"Finanzübersicht"}</MoreLink>}
            {(finance||billing||posting)&&<MoreLink href={`/${locale}/school/more/invoices`}>{locale==="ar"?"الفواتير":"Rechnungen"}</MoreLink>}
            {(finance||posting)&&<MoreLink href={`/${locale}/school/more/receipts?view=cashbook`}>{locale==="ar"?"الخزنة والبنك":"Kasse & Bank"}</MoreLink>}
            {(billing||bank)&&<MoreLink href={`/${locale}/school/more/fee-settings`}>{locale==="ar"?"إعدادات الحسابات":"Einstellungen"}</MoreLink>}
          </div>
        </MoreGroup>}
      </div>}
    </>
  );
}

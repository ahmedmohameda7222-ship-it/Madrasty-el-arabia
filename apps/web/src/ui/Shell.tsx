"use client";

import { guardianHomeReturn,teacherLessonHomeReturn } from "@/features/school/guardian-home-return";

import {compactPillStep,nativeMotionVars,titleCollapseProgress} from "./NativeMotion";
import {NativeOverlay} from "./NativeOverlays";
import {trackChatViewport} from "./chat-viewport";
import {ScreenModeProvider, useScreenMode} from "./ScreenMode";
import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { createContext, useContext, useMemo, useCallback, useEffect, useLayoutEffect, useRef, useState, useTransition, type ReactNode, type RefObject } from "react";
import { z } from "zod";
import { dictionary } from "@/i18n";
import { displayPath } from "@/i18n/presentation";
import { PullRefreshIndicator, SchoolRefreshRevision, StartSchoolRefreshRead, usePullToRefresh } from "./PullToRefresh";
import { AppSettingsSheet } from "./AppSettingsSheet";
import { presentationPlatform } from "./PresentationLanguage";
import { schoolDateSchema,sessionSchema } from "@madrasty/contracts";
import { ApiResponseError, requestApi } from "@/api/client";
import { webHeaders } from "@/api/client-headers";
import { chatDrafts } from "@/features/comms/chat-drafts";
import { countPrivateDrafts, discardAttendanceDrafts } from "@/features/attendance/draft-store";
import { detachBrowserPush } from "@/features/comms/push-device";
import type { Locale, Persona, Preferences } from "@madrasty/contracts";
import { AccountScope, useGuardianSelection, type AccountPartition, type ScopeChoice } from "./AccountScope";
import { Icon } from "./Icon";
import { AccountIcon } from "./AccountIcon";
import { profileReturn, invoiceListReturn } from "./contextual-back";
import { MoreBackLink } from "./MoreBackLink";
import { SchoolLink } from "./SchoolLink";
import {useConfirmedAppearance} from "./confirmed-appearance";
import { resolveSchoolTab, type Destination } from "./tab-ownership";
import {parentHomeKinderDestination} from "@/features/school/parent-home-kinder-destination";
import { ChatThreadCountsContext,useChatThreadCounts } from "@/features/comms/useChatUnreadCount";
import { NotificationLink } from "@/features/comms/NotificationCenter";

const roleTab: Record<Persona, Destination> = { admin: "students", teacher: "attendance", guardian: "children" };
const childScope = z.uuid();

type AcademicBack=(origin:HTMLElement)=>void;
type AcademicNest="activity"|"curriculum"|"homework"|"exams"|"evaluations"|"grading";
const AcademicBackContext=createContext<((kind:AcademicNest,back:AcademicBack)=>()=>void)|null>(null);

export function useAcademicBack(kind:AcademicNest,active:boolean,back:AcademicBack){
  const claim=useContext(AcademicBackContext);
  const latest=useRef(back);
  latest.current=back;
  useLayoutEffect(()=>{
    if(!active||!claim)return;
    return claim(kind,origin=>latest.current(origin));
  },[kind,active,claim]);
  return !!claim;
}

export function SchoolHeader({ locale, children, brandHref, notificationSettings, contextualBack, profileHref, settingsHref, roleAction, accountTrigger, compactTitle, profileLabelOverride, taskMode = false, partitionHidden = false }: { partitionHidden?:boolean; taskMode?:boolean; compactTitle?:string; profileLabelOverride?:string; roleAction?:(closeAccount:()=>void)=>ReactNode; accountTrigger?:RefObject<HTMLButtonElement|null>; locale: Locale; children?: ReactNode; alternateHref?: string; brandHref?: string; notificationSettings?: ReactNode; contextualBack?: ReactNode; profileHref?:string; settingsHref?:string }) {
  const text = dictionary(locale);
  const localAccountTrigger=useRef<HTMLButtonElement>(null);
  const trigger=accountTrigger??localAccountTrigger;
  const [accountOpen,setAccountOpen]=useState(false);
  const closeAccount=()=>setAccountOpen(false);
  const [accountMenuReady,setAccountMenuReady]=useState(false);
  useLayoutEffect(()=>{setAccountMenuReady(true);},[]);
  const profileLabel = locale==="ar"?"الملف الشخصي":"Profil";
  const settingsLabel = locale==="ar"?"إعدادات التطبيق":"App-Einstellungen";
  const pathname=usePathname();
  const settingsCurrent=displayPath(pathname,locale)===`/${locale}/account/preferences`;
  const accountMenu=Boolean(profileHref && (settingsHref || roleAction || profileLabelOverride));
  useLayoutEffect(()=>{setAccountOpen(false);},[pathname,partitionHidden,taskMode,accountMenu]);
  return (
    <header className="school-header" inert={partitionHidden} aria-hidden={partitionHidden||undefined}
      style={partitionHidden?{visibility:"hidden"}:undefined}>
      {taskMode ? <span className="brand"><Image src="/school-192.png" alt="" width={44} height={44} /><span>{text.school}</span></span>
        : <Link className="brand" href={brandHref ?? `/${locale}`} aria-label={text.school} title={text.school}>
          <Image src="/school-192.png" alt="" width={44} height={44} />
          {compactTitle?<span className="shell-brand-labels"><span className="shell-brand-name">{text.school}</span><span className="shell-compact-title" aria-hidden="true" dir="auto">{compactTitle}</span></span>:<span>{text.school}</span>}
        </Link>}
      {contextualBack && <div className="school-header-context">{contextualBack}{compactTitle&&<span className="shell-context-title" aria-hidden="true" dir="auto">{compactTitle}</span>}</div>}
      <div className="header-actions">
        {children}
        {!taskMode && (profileHref ? accountMenu ? <button type="button" className="plain-button account-profile-action" aria-label={profileLabel}
          ref={trigger} aria-haspopup="dialog" aria-expanded={accountOpen} disabled={!accountMenuReady} onClick={()=>setAccountOpen(true)}><AccountIcon name="user"/></button>
          : <SchoolLink href={profileHref} className="plain-button account-profile-action" aria-label={profileLabel}><AccountIcon name="user"/></SchoolLink>
          : settingsHref ? <SchoolLink href={settingsHref} className="plain-button app-settings-trigger account-settings-action" aria-current={settingsCurrent?"page":undefined} aria-label={settingsLabel}><AccountIcon name="settings"/></SchoolLink>
          : <AppSettingsSheet locale={locale}>{notificationSettings}</AppSettingsSheet>)}
      </div>
      {!taskMode && accountMenu && profileHref && <NativeOverlay open={accountOpen&&!partitionHidden&&!taskMode} onDismiss={closeAccount} trigger={trigger}
        sheet={{blocked:false}} animatePresence className="scope-sheet app-settings-sheet account-actions" aria-label={profileLabel}>
        <div className="sheet-header">
          <button type="button" className="plain-button" data-sheet-close aria-keyshortcuts="ArrowUp ArrowDown" onClick={closeAccount}>{text.close}</button>
        </div>
        <SchoolLink href={profileHref} className="group-row">
          <AccountIcon name="user"/>{profileLabelOverride??profileLabel}
        </SchoolLink>
        {settingsHref && <SchoolLink href={settingsHref} className="group-row" aria-current={settingsCurrent?"page":undefined}><AccountIcon name="settings"/>{settingsLabel}</SchoolLink>}
        {roleAction?.(closeAccount)}
      </NativeOverlay>}
    </header>
  );
}

// Keep navigation positions across protected page-shell remounts in this document.
// Never share them between account/session/persona partitions or across reloads.
export type ReportBrowseAnchor={selected?:string;loadedCount:number;returnAnchor:{id:string;top:number}|null;top:number;focus:string|null;listKey?:string;listOffset?:number};
type ReportBrowseBridge={setLocalDetail:(detail:boolean)=>void;peek:()=>ReportBrowseAnchor|undefined;consume:()=>void;register:(capture:()=>ReportBrowseAnchor|undefined)=>()=>void};
const ReportBrowseContext=createContext<ReportBrowseBridge|null>(null);
export function useReportBrowse(){return useContext(ReportBrowseContext);}
// Calendar browse metadata is transient and contains no fetched records or draft values.
export type CalendarBrowseAnchor={yearId:string;view:{y:number;m:number};date:string;scope:string};
type CalendarBrowseBridge={peek:()=>CalendarBrowseAnchor|undefined;remember:(anchor:CalendarBrowseAnchor)=>void;forget:()=>void};
const CalendarBrowseContext=createContext<CalendarBrowseBridge|null>(null);
export function useCalendarBrowse(){return useContext(CalendarBrowseContext);}
export type ClassRosterAnchor={date:string;pages:number;historyStudent?:string;search?:string};
export type ClassBrowseAnchor={yearId:string;classId:string;student?:string;roster?:ClassRosterAnchor};
type ClassBrowseBridge={peek:()=>ClassBrowseAnchor|undefined;remember:(anchor:ClassBrowseAnchor)=>void;forget:()=>void};
const ClassBrowseContext=createContext<ClassBrowseBridge|null>(null);
export function useClassBrowse(){return useContext(ClassBrowseContext);}
export type BroadcastBrowseAnchor={loadedCount:number;expandedIds:string[]};
type BroadcastBrowseBridge={peek:()=>BroadcastBrowseAnchor|undefined;remember:(anchor:BroadcastBrowseAnchor)=>void;forget:()=>void};
const BroadcastBrowseContext=createContext<BroadcastBrowseBridge|null>(null);
export function useBroadcastBrowse(){return useContext(BroadcastBrowseContext);}
export type NotificationBrowseAnchor={caller:string;onlyUnread:boolean;loadedCount:number};
type NotificationBrowseBridge={peek:(caller:string)=>NotificationBrowseAnchor|undefined;remember:(anchor:NotificationBrowseAnchor)=>void;forget:()=>void;captureNoticeFocus:(id:string)=>void};
const NotificationBrowseContext=createContext<NotificationBrowseBridge|null>(null);
export function useNotificationBrowse(){return useContext(NotificationBrowseContext);}
export type StopQueueBrowseAnchor={status:string;loadedCount:number};
type StopQueueBrowseBridge={peek:(scope:string)=>StopQueueBrowseAnchor|undefined;remember:(scope:string,anchor:StopQueueBrowseAnchor)=>void;forget:(scope:string)=>void};
const StopQueueBrowseContext=createContext<StopQueueBrowseBridge|null>(null);
export function useStopQueueBrowse(){return useContext(StopQueueBrowseContext);}
// Both protected lanes store only namespaced filter/depth metadata in the current actor partition.
export function useNewsBrowse(){return useContext(StopQueueBrowseContext);}
type BrowsePosition={top:number;focus:string|null;anchorId?:string;anchorOffset?:number;childrenScope?:string;eventsScope?:string;stopQueueScope?:string;newsScope?:string;oversightScope?:string;taskBrowseDay?:string};
function noticePosition(area:HTMLElement,focus:string|null):BrowsePosition{
  const bounds=area.getBoundingClientRect();
  const anchor=[...area.querySelectorAll<HTMLElement>(".comms-notice-row[id]")].find(node=>{const box=node.getBoundingClientRect();return box.bottom>bounds.top&&box.top<bounds.bottom;});
  return {top:area.scrollTop,focus,anchorId:anchor?.id,anchorOffset:anchor?anchor.getBoundingClientRect().top-bounds.top:undefined};
}
let navigationMemory: { partition:string; positions:Map<string,BrowsePosition>; tabs:Map<Destination,string>;reportBrowse?:ReportBrowseAnchor;resumeReports?:boolean;calendarBrowse?:CalendarBrowseAnchor;classBrowse?:ClassBrowseAnchor;broadcastBrowse?:BroadcastBrowseAnchor;notificationBrowse?:NotificationBrowseAnchor;stopQueueBrowse?:Map<string,StopQueueBrowseAnchor> } | undefined;
// A presentation-language change does not create another history/scroll partition.
const navigationPositionKey = (href:string) => href.replace(/^\/(ar|de)(?=\/|$)/, "");
const isTaskQueueRoute=(href:string)=>navigationPositionKey(href).split("?")[0].startsWith("/school/home/queues/");
const isReportRoute=(href:string)=>navigationPositionKey(href).split("?")[0]==="/school/more/message-reports";
const isCalendarRoute=(href:string)=>navigationPositionKey(href).split("?")[0]==="/school/more/calendar";

const isBroadcastRoute=(href:string)=>navigationPositionKey(href).split("?")[0]==="/school/more/broadcasts";
const isNotificationRoute=(href:string)=>navigationPositionKey(href).split("?")[0]==="/school/more/notifications";
const isClassesRoute=(href:string)=>navigationPositionKey(href).split("?")[0]==="/school/more/classes";
const isChildrenRootRoute=(href:string)=>navigationPositionKey(href).split("?")[0]==="/school/children";
const isStopQueueRoute=(href:string)=>{
  const [path,query]=navigationPositionKey(href).split("?");
  const params=new URLSearchParams(query);
  return path==="/school/more/enrollment-stops"&&!params.has("request")||path==="/school/more/stop-reviews"&&!params.has("review");
};
const isNewsRootRoute=(href:string)=>{
  const [path,query]=navigationPositionKey(href).split("?");
  const params=new URLSearchParams(query);
  return path==="/school/more/news"&&!params.has("item")&&params.get("create")!=="1";
};
const isOversightRootRoute=(href:string)=>{
  const [path,query]=navigationPositionKey(href).split("?");
  const params=new URLSearchParams(query);
  return path==="/school/more/oversight"&&!params.has("class")&&!params.has("student");
};
const isEventsRootRoute=(href:string)=>{
  const [path,query]=navigationPositionKey(href).split("?");
  const params=new URLSearchParams(query);
  return path==="/school/calendar"&&!params.has("item")&&params.get("add")!=="1";
};

export function SchoolShell(props: {
  actor: AccountPartition & {expiresAt: string};
  locale: Locale;
  children: ReactNode;
  theme?: Preferences["theme"];
  themeRevision?: number;
  selectedScope?: ScopeChoice;
  scopePicker?: ReactNode;
  secondary?: { href: string; label: string }[];
  mayManageStudents?: boolean;
  personas?: Persona[];
}) {
  return (
    <AccountScope actor={props.actor} locale={props.locale}>
      <ScopedShell {...props} />
    </AccountScope>
  );
}

const NO_PERSONAS: Persona[] = [];

// Presentation-only caller metadata. The protected return sanitizer and actual
// resource destination resolution remain the authority for permitted routes.
export function noticeListHref(locale:Locale,returnTo?:string,notice?:string,fromPreferences=false){
  const params=new URLSearchParams();
  if(returnTo){
    const safe=profileReturn(locale,returnTo);
    try{const source=new URL(returnTo,"https://school.invalid");if(source.origin==="https://school.invalid"&&source.pathname.replace(/^\/(ar|de)\//,`/${locale}/`)===new URL(safe,"https://school.invalid").pathname&&!isNotificationRoute(safe))params.set("returnTo",safe);}catch{/* Invalid caller is standalone. */}
  }
  if(notice)params.set("notice",notice);
  if(fromPreferences)params.set("from","preferences");
  return `/${locale}/school/more/notifications`+(params.size?"?"+params:"");
}
export function notificationPreferenceReturn(locale:Locale,raw:string|null){
  const safe=profileReturn(locale,raw);
  if(!raw||!isNotificationRoute(safe))return safe;
  const query=new URL(raw,"https://school.invalid").searchParams;
  const nested=query.get("returnTo");
  return noticeListHref(locale,nested??undefined,childScope.safeParse(query.get("notice")).data,query.get("from")==="preferences");
}
export function noticePreferencesHref(locale:Locale,caller?:string,fromPreferences=false){
  const fallback=profileReturn(locale,caller??null);
  const target=fromPreferences?(isNotificationRoute(fallback)?`/${locale}/school/home`:fallback):noticeListHref(locale,caller);
  return `/${locale}/account/preferences?returnTo=${encodeURIComponent(target)}`;
}

// A return URL is navigation context only, never a capability grant.
// Do not turn profileReturn's fallback into evidence of a tab caller.
function notificationTabCaller(locale:Locale,raw:string|null,persona:Persona,mayManageStudents?:boolean) {
  if(!raw)return null;
  try{
    const original=new URL(raw,"https://school.invalid");
    const safe=new URL(profileReturn(locale,raw),"https://school.invalid");
    const root=`/${locale}/school`;
    if(original.origin!=="https://school.invalid"||original.pathname.replace(/^\/(ar|de)\//,`/${locale}/`)!==safe.pathname)return null;
    const route=safe.pathname.slice(root.length);
    if(safe.pathname===`${root}/more/notifications`||safe.pathname===`${root}/messages`&&safe.searchParams.has("thread"))return null;
    if(["/more/record-payment","/more/issue-invoices","/more/bank","/students/import"].includes(route)||safe.searchParams.get("add")||safe.searchParams.get("section")==="broadcast-compose"||/\/excuse$/.test(route))return null;
    if(safe.pathname.startsWith(root+"/")){
      const first=route.split("/")[1];
      if(!["home","students","attendance","children","messages","calendar","more"].includes(first??""))return null;
      if(first==="students"&&(persona!=="admin"||!mayManageStudents)||first==="attendance"&&persona!=="teacher"||first==="children"&&persona!=="guardian")return null;
      if(persona==="guardian"&&route==="/more")return null;
    }else if(safe.pathname!==`/${locale}/directory`&&!safe.pathname.startsWith(`/${locale}/staff/`))return null;
    return safe;
  }catch{return null;}
}

function ScopedShell(props:Parameters<typeof SchoolShell>[0]) {
  const path = displayPath(usePathname(),props.locale);
  const query = useSearchParams();
  const root = `/${props.locale}/school`;
  const route = path.slice(root.length);
  const task = ["/more/record-payment","/more/issue-invoices","/more/bank","/students/import"].includes(route)
    || (route==="/students" && ["family","guardian","student"].includes(query.get("add")??""))
    || (route==="/calendar" && query.get("add")==="1")
    || (route==="/more/grading" && childScope.safeParse(query.get("work")).success)
    || /^\/children\/[^/]+\/excuse$/.test(route);
  const standaloneMonitorDetail=route==="/more/oversight"&&childScope.safeParse(query.get("class")).success&&
    (props.actor.persona!=="admin"||query.get("monitorCaller")!=="classes"||!childScope.safeParse(query.get("year")).success);
  const mode = path.startsWith(`/${props.locale}/account/`) ? "account"
    : route==="/messages" && childScope.safeParse(query.get("thread")).success ? "thread"
    : task ? "task"
    : standaloneMonitorDetail ? "account"
    : route==="/more/notifications"&&(query.get("from")==="preferences"||!notificationTabCaller(props.locale,query.get("returnTo"),props.actor.persona,props.mayManageStudents)) ? "account"
    : /^\/(home|students|attendance|children|messages|calendar|more)$/.test(route) ? "root" : "browse";
  return <ScreenModeProvider mode={mode}><WorkspaceShell {...props}/></ScreenModeProvider>;
}

function WorkspaceShell({ actor, locale, children, theme:serverTheme = "system", themeRevision=0, selectedScope, scopePicker, secondary, mayManageStudents, personas = NO_PERSONAS }: Parameters<typeof SchoolShell>[0]) {
  const theme=useConfirmedAppearance(actor,serverTheme,themeRevision);
  const text = dictionary(locale);
  const guardianSelection=useGuardianSelection();
  const threadCounts=useChatThreadCounts();
  const unreadMessages=threadCounts.unread;
  const routePathname = usePathname();
  const pathname = displayPath(routePathname,locale);
  const routeParams = useSearchParams();
  const search = routeParams.toString();
  const main = useRef<HTMLElement>(null);
  const shell = useRef<HTMLDivElement>(null);
  // A server-rendered button cannot switch the session before its event
  // handler is hydrated. Keep it genuinely disabled until the shell commits.
  const [workspaceReady,setWorkspaceReady]=useState(false);
  useLayoutEffect(()=>{
    const node=shell.current;if(!node)return;
    node.dataset.platform=presentationPlatform(navigator.userAgent,navigator.maxTouchPoints);
    setWorkspaceReady(true);
  },[]);
  const positions = useRef(new Map<string,BrowsePosition>());
  const tabs = useRef(new Map<Destination, string>());
  const partition=JSON.stringify([actor.accountId,actor.sessionId,actor.persona]);
  const [academicBackClaim,setAcademicBackClaim]=useState<{partition:string;kind:AcademicNest;back:AcademicBack}|null>(null);
  const claimAcademicBack=useCallback((kind:AcademicNest,back:AcademicBack)=>{
    const claim={partition,kind,back};
    setAcademicBackClaim(claim);
    return ()=>setAcademicBackClaim(previous=>previous===claim?null:previous);
  },[partition]);
  const [reportDetailPartition,setReportDetailPartition]=useState<string|null>(null);
  const reportCapture=useRef<(()=>ReportBrowseAnchor|undefined)|null>(null);
  const reportBridge=useMemo<ReportBrowseBridge>(()=>({
    setLocalDetail:detail=>setReportDetailPartition(detail?partition:null),
    peek:()=>navigationMemory?.partition===partition&&navigationMemory.resumeReports?navigationMemory.reportBrowse:undefined,
    consume:()=>{const memory=navigationMemory;if(memory?.partition===partition){memory.resumeReports=false;memory.reportBrowse=undefined;}},
    register:capture=>{reportCapture.current=capture;return ()=>{if(reportCapture.current===capture)reportCapture.current=null;};},
  }),[partition]);
  const calendarBridge=useMemo<CalendarBrowseBridge>(()=>({
    peek:()=>navigationMemory?.partition===partition?navigationMemory.calendarBrowse:undefined,
    remember:anchor=>{const memory=navigationMemory;if(memory?.partition===partition)memory.calendarBrowse=anchor;},
    forget:()=>{const memory=navigationMemory;if(memory?.partition===partition)memory.calendarBrowse=undefined;},
  }),[partition]);
  const classBridge=useMemo<ClassBrowseBridge>(()=>({
    peek:()=>navigationMemory?.partition===partition?navigationMemory.classBrowse:undefined,
    remember:anchor=>{const memory=navigationMemory;if(memory?.partition===partition)memory.classBrowse=anchor;},
    forget:()=>{const memory=navigationMemory;if(memory?.partition===partition)memory.classBrowse=undefined;},
  }),[partition]);
  const broadcastBridge=useMemo<BroadcastBrowseBridge>(()=>({
    peek:()=>navigationMemory?.partition===partition?navigationMemory.broadcastBrowse:undefined,
    remember:anchor=>{const memory=navigationMemory;if(memory?.partition===partition){memory.broadcastBrowse=anchor;const href=window.location.pathname+window.location.search;if(isBroadcastRoute(href))memory.tabs.set("home",href);}},
    forget:()=>{const memory=navigationMemory;if(memory?.partition===partition){memory.broadcastBrowse=undefined;const parked=memory.tabs.get("home");if(parked&&isBroadcastRoute(parked))memory.tabs.delete("home");for(const route of memory.positions.keys())if(isBroadcastRoute(route))memory.positions.delete(route);}},
  }),[partition]);
  const notificationBridge=useMemo<NotificationBrowseBridge>(()=>({
    peek:caller=>navigationMemory?.partition===partition&&navigationMemory.notificationBrowse?.caller===caller?navigationMemory.notificationBrowse:undefined,
    remember:anchor=>{const memory=navigationMemory;if(memory?.partition===partition)memory.notificationBrowse=anchor;},
    forget:()=>{const memory=navigationMemory;if(memory?.partition===partition){memory.notificationBrowse=undefined;for(const route of memory.positions.keys())if(isNotificationRoute(route))memory.positions.delete(route);}},
    captureNoticeFocus:id=>{const memory=navigationMemory;const area=main.current;const route=navigationPositionKey(window.location.pathname+window.location.search);if(memory?.partition===partition&&area&&isNotificationRoute(route))memory.positions.set(route,noticePosition(area,id));},
  }),[partition]);
  const stopQueueBridge=useMemo<StopQueueBrowseBridge>(()=>({
    peek:scope=>navigationMemory?.partition===partition?navigationMemory.stopQueueBrowse?.get(scope):undefined,
    remember:(scope,anchor)=>{const memory=navigationMemory;if(memory?.partition===partition)(memory.stopQueueBrowse??=new Map()).set(scope,anchor);},
    forget:scope=>{const memory=navigationMemory;if(memory?.partition===partition)memory.stopQueueBrowse?.delete(scope);},
  }),[partition]);
  useLayoutEffect(()=>{
    if(navigationMemory?.partition!==partition) navigationMemory={partition,positions:new Map(),tabs:new Map()};
    positions.current=navigationMemory.positions;
    tabs.current=navigationMemory.tabs;
  },[actor.accountId,actor.sessionId,actor.persona]);
  const root = `/${locale}/school`;
  const router = useRouter();
  const [routeRefreshing, startRefresh] = useTransition();
  const [refreshRevision, setRefreshRevision] = useState(0);
  const [rootRefreshReads, setRootRefreshReads] = useState(0);
  const startRootRefreshRead = useCallback(() => {
    setRootRefreshReads(count => count + 1);
    let active = true;
    return () => {
      if (!active) return;
      active = false;
      setRootRefreshReads(count => count - 1);
    };
  }, []);
  const screenMode = useScreenMode();
  const canPullRefresh = screenMode==="root" && (pathname === `${root}/home` || pathname === `${root}/more`);
  const refreshing=routeRefreshing||rootRefreshReads>0;
  const refreshOffset = usePullToRefresh(main, {
    disabled: !canPullRefresh,
    refreshing,
    onRefresh: () => startRefresh(() => {
      setRefreshRevision(revision => revision + 1);
      router.refresh();
    }),
  });
  const threadScreen=pathname===`${root}/messages`&&childScope.safeParse(routeParams.get("thread")).success;
  const chatViewport=threadScreen||pathname===`/${locale}/directory`;
  useLayoutEffect(()=>{
    const node=shell.current,viewport=window.visualViewport;
    if(!chatViewport||!node||!viewport)return;
    return trackChatViewport(node.style,viewport);
  },[chatViewport]);
  const showMoreBack = pathname.startsWith(`${root}/more/`) ||
    pathname === `/${locale}/directory` || pathname === `/${locale}/account/preferences`;
  const showTabs = screenMode==="root" || screenMode==="browse";
  // Mirror the visible heading only for supported list roots, never an editor.
  // The actual heading remains accessible and the mirror is never persisted.
  const [collapsedHeading,setCollapsedHeading]=useState<{path:string;title:string}>();
  const collapseKind=screenMode==="root"
    ? pathname===root+"/home" ? "home"
    : pathname===root+"/students" ? "students"
    : pathname===root+"/messages" ? "messages"
    : pathname===root+"/more" ? "more" : undefined
    : (screenMode==="browse"||screenMode==="account")&&pathname===root+"/more/notifications"&&!routeParams.has("notice") ? "notifications"
    : screenMode==="browse"&&pathname===root+"/more/finance-reports" ? "finance"
    : screenMode==="browse"&&pathname===root+"/more/updates" ? "updates"
    : undefined;
  const collapseSelector=collapseKind?{
    home:":scope > h1.home-timed-greeting",students:".family-workspace-heading h1",messages:".comms-hub-heading h1",more:":scope > h1",
    notifications:".comms-notifications h1",finance:"[data-finance-audience] h1, section.auth-form > h1",updates:".comms-feed-toolbar h1",
  }[collapseKind]:undefined;
  useLayoutEffect(()=>{
    const area=main.current,node=shell.current;
    if(!area||!node||!collapseSelector||node.dataset.platform!=="ios"){setCollapsedHeading(undefined);return;}
    const media=window.matchMedia("(prefers-reduced-motion: reduce)");
    let heading:HTMLElement|null=null;
    const update=()=>{
      if(!heading)return;
      const value=titleCollapseProgress(area.scrollTop,media.matches);
      node.style.setProperty("--shell-title-progress",String(value));
    };
    const identify=()=>{
      // Streamed children may not have hydrated yet. Read their text, but
      // apply styling only through the React-owned main marker.
      heading=area.querySelector<HTMLElement>(collapseSelector);
      const title=heading?.textContent?.trim()??"";
      setCollapsedHeading(previous=>title?(previous?.path===pathname&&previous.title===title?previous:{path:pathname,title}):undefined);
      if(!heading)node.style.removeProperty("--shell-title-progress");else update();
    };
    identify();
    const observer=new MutationObserver(identify);
    observer.observe(area,{childList:true,subtree:true,characterData:true});
    area.addEventListener("scroll",update,{passive:true});
    media.addEventListener("change",update);
    return ()=>{observer.disconnect();area.removeEventListener("scroll",update);media.removeEventListener("change",update);node.style.removeProperty("--shell-title-progress");};
  },[collapseSelector,pathname,search,actor.accountId,actor.sessionId,actor.persona]);
  const onProfile=pathname===`/${locale}/account/profile`;
  const onPreferences=pathname===`/${locale}/account/preferences`;
  const onNotifications=pathname===`${root}/more/notifications`;
  const rawReturn=routeParams.get("returnTo");
  const returnTo=onPreferences?notificationPreferenceReturn(locale,rawReturn):profileReturn(locale,rawReturn);
  const noticeFromPreferences=onNotifications&&routeParams.get("from")==="preferences";
  const noticeDetail=onNotifications&&childScope.safeParse(routeParams.get("notice")).success;
  const noticeCaller=onNotifications&&!noticeFromPreferences?notificationTabCaller(locale,rawReturn,actor.persona,mayManageStudents):null;
  const noticeBack=onNotifications&&(noticeDetail||noticeFromPreferences||actor.persona==="guardian"||!!noticeCaller);
  const noticeBackHref=noticeDetail?noticeListHref(locale,rawReturn??undefined,undefined,noticeFromPreferences):noticeFromPreferences?noticePreferencesHref(locale,rawReturn??undefined,true):returnTo;
  const profileHref=`/${locale}/account/profile`+((onProfile||onNotifications||onPreferences)?`?returnTo=${encodeURIComponent(returnTo)}`:`?returnTo=${encodeURIComponent(profileReturn(locale,pathname+(search?"?"+search:"")))}`);
  const guardian=actor.persona==="guardian";
  const parentFinance=guardian&&[root+"/more/invoices",root+"/more/finance-reports"].includes(pathname);
  const parentInvoiceDetail=parentFinance&&pathname===root+"/more/invoices"&&childScope.safeParse(routeParams.get("invoice")).success;
  const parentReceiptDetail=guardian&&pathname===root+"/more/receipts"&&childScope.safeParse(routeParams.get("receipt")).success;
  const invoiceBack=parentInvoiceDetail?<SchoolLink className="plain-button more-back-link" href={invoiceListReturn(locale,routeParams)} replace><Icon name="back"/>{locale==="ar"?"الرسوم والمدفوعات":"Finanzen"}</SchoolLink>:null;
  const preserveDraftLanguage=pathname===`${root}/students`||pathname===`${root}/students/import`||pathname===`${root}/more/calendar`||pathname===`${root}/more/classes`;
  const taskLanguage=preserveDraftLanguage&&screenMode==="task";
  const draftLanguageAction=preserveDraftLanguage&&<div className="draft-language-action"><AppSettingsSheet locale={locale} languageOnly/></div>;
  const moreLabel=actor.persona==="admin"?(locale==="ar"?"الإدارة":"Admin"):text.more;
  const [availablePersonas, setAvailablePersonas] = useState(personas);
  const [changingTo, setChangingTo] = useState<Persona>();
  const [rolePickerOpen,setRolePickerOpen]=useState(false);
  const accountTrigger=useRef<HTMLButtonElement>(null);
  const [switchError, setSwitchError] = useState(false);
  const switchingRef = useRef(false);
  const switchRequest = useRef<AbortController|null>(null);
  const [leavingPartition,setLeavingPartition] = useState(false);
  const hidePrivate = !!changingTo || leavingPartition;
  useLayoutEffect(()=>{setRolePickerOpen(false);},[pathname,hidePrivate,actor.accountId,actor.sessionId,actor.persona]);
  useLayoutEffect(()=>()=>switchRequest.current?.abort(),[]);
  useEffect(() => setAvailablePersonas(personas), [personas]);
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    let inFlight = false;
    let refreshAgain = false;
    let scheduled: number | undefined;
    async function refresh() {
      if (signal.aborted || switchingRef.current || document.hidden || !navigator.onLine) return;
      if (inFlight) {
        refreshAgain = true;
        return;
      }
      inFlight = true;
      try {
        const { data: session } = await requestApi("/auth/session", sessionSchema, { signal }).catch(error => {
          if (!(error instanceof ApiResponseError) || error.status !== 401) throw error;
          return requestApi("/auth/session", sessionSchema, { method: "POST", headers: webHeaders(), signal });
        });
        if (signal.aborted || switchingRef.current) return;
        if (session.accountId !== actor.accountId || session.sessionId !== actor.sessionId ||
            session.activePersona !== actor.persona) {
          setLeavingPartition(true);
          window.location.replace(root + "/home");
        } else {
          setAvailablePersonas(session.personas);
        }
      } catch (error) {
        if (!signal.aborted && !switchingRef.current && error instanceof ApiResponseError && [401, 403].includes(error.status)) {
          setLeavingPartition(true);
          chatDrafts.clear();
          window.location.replace(`/${locale}/account/sign-in`);
        }
      } finally {
        inFlight = false;
        if (refreshAgain) {
          refreshAgain = false;
          void refresh();
        }
      }
    }
    function scheduleRefresh() {
      window.clearTimeout(scheduled);
      scheduled = window.setTimeout(() => void refresh(), 75);
    }
    void refresh();
    window.addEventListener("focus", scheduleRefresh);
    window.addEventListener("online", scheduleRefresh);
    window.addEventListener("madrasty-session-refresh", scheduleRefresh);
    document.addEventListener("visibilitychange", scheduleRefresh);
    return () => {
      controller.abort();
      window.clearTimeout(scheduled);
      window.removeEventListener("focus", scheduleRefresh);
      window.removeEventListener("online", scheduleRefresh);
      window.removeEventListener("madrasty-session-refresh", scheduleRefresh);
      document.removeEventListener("visibilitychange", scheduleRefresh);
    };
  }, [actor.accountId, actor.sessionId, actor.persona, root, locale]);

  const roleTargets = availablePersonas.filter(persona => persona !== actor.persona);
  const directRole = roleTargets.length === 1 ? roleTargets[0] : undefined;
  const roleName = (role: Persona) => role === "guardian" ? (locale === "ar" ? "ولي الأمر" : "Elternteil") : text[role];
  const switchLabel = directRole
    ? locale === "ar" ? `التبديل إلى واجهة ${roleName(directRole)}`
      : directRole === "admin" ? "Zur Verwaltung wechseln" : `Zur Ansicht für ${roleName(directRole)} wechseln`
    : locale === "ar" ? "تغيير الواجهة" : "Ansicht wechseln";
  async function switchWorkspace(persona: Persona) {
    if (!workspaceReady || leavingPartition || switchingRef.current || !roleTargets.includes(persona)) return;
    switchingRef.current = true;
    const controller = new AbortController();
    switchRequest.current = controller;
    const {signal}=controller;
    try {
      const hasDrafts = chatDrafts.hasPending(actor) || await countPrivateDrafts(actor) > 0;
      if(signal.aborted)return;
      if (hasDrafts && !window.confirm(locale === "ar" ? "قد تُحذف المسودات غير المرسلة. هل تريد المتابعة؟" : "Ungesendete Entwürfe können verloren gehen. Möchten Sie fortfahren?")) {
        switchingRef.current = false;
        return;
      }
      setChangingTo(persona);
      setSwitchError(false);
      const navigationKey = (role: Persona) => `workspace-navigation:${actor.accountId}:${actor.sessionId}:${role}`;
      let destination = root + "/home";
      await requestApi("/auth/persona", sessionSchema, { method: "POST", headers: webHeaders(actor.persona), body: JSON.stringify({ persona }), signal });
      if(signal.aborted)return;
      try {
        sessionStorage.setItem(navigationKey(actor.persona), profileReturn(locale, pathname + (search ? "?" + search : "")));
        destination = profileReturn(locale, sessionStorage.getItem(navigationKey(persona)));
      } catch {
        // Navigation still works when browser storage is unavailable.
      }
      chatDrafts.clear();
      await Promise.allSettled([discardAttendanceDrafts(), detachBrowserPush(false)]);
      if(!signal.aborted)window.location.replace(destination);
    } catch {
      if(signal.aborted)return;
      switchingRef.current = false;
      setSwitchError(true);
      setChangingTo(undefined);
    } finally {
      if(switchRequest.current===controller)switchRequest.current=null;
    }
  }
  const profileBack=<SchoolLink className="plain-button more-back-link" href={onNotifications?noticeBackHref:returnTo} replace><Icon name="back"/>{noticeDetail?(locale==="ar"?"العودة إلى الإشعارات":"Zurück zu den Benachrichtigungen"):text.back}</SchoolLink>;
  const childPath = pathname.startsWith(`${root}/children/`) ? pathname.slice(`${root}/children/`.length).split("/")[0] : undefined;
  const returnChild = actor.persona === "guardian" ? childScope.safeParse(routeParams.get("returnChild")).data ?? childScope.safeParse(childPath).data : undefined;
  const homeReturnHref=guardianHomeReturn(locale,pathname,actor.persona,routeParams)??teacherLessonHomeReturn(locale,pathname,actor.persona,routeParams)??(actor.persona==="admin"&&pathname===root+"/more/attendance-review"?root+"/home":undefined);
  const homeBack=homeReturnHref?<SchoolLink className="plain-button more-back-link" href={homeReturnHref} replace><Icon name="back"/>{locale==="ar"?"العودة إلى الصفحة الرئيسية":"Zurück zu Start"}</SchoolLink>:null;
  const year = childScope.safeParse(routeParams.get("year")).data;
  const classId = childScope.safeParse(routeParams.get("class")).data;
  const returnClass = actor.persona === "admin" && routeParams.get("returnToClass")==="1" && year && classId
    ? {year,id:classId} : undefined;
  const destinations: Destination[] = ["home", "messages", "calendar", "more"];
  if (actor.persona !== "admin" || mayManageStudents) destinations.splice(1,0,roleTab[actor.persona]);
  const visibleDestinations = guardian ? destinations.filter(tab => tab !== "more") : destinations;
  const commSection=pathname===`/${locale}/directory`?"chat":pathname===`${root}/more/updates`?"home":[`${root}/more/news`,`${root}/more/broadcasts`].includes(pathname)?"feed":undefined;
  const reportLocalBack=isReportRoute(pathname)&&reportDetailPartition===partition;
  const stopTaskOwnsBack=screenMode==="task"&&pathname===root+"/more/enrollment-stops"&&isStopQueueRoute(pathname+"?"+routeParams.toString());
  const stopDetailOwnsBack=pathname===`${root}/more/enrollment-stops`&&!!childScope.safeParse(routeParams.get("request")).data;
  const stopReviewDetailOwnsBack=pathname===`${root}/more/stop-reviews`&&!!childScope.safeParse(routeParams.get("review")).data;
  const newsDetailOwnsBack=pathname===`${root}/more/news`&&!!childScope.safeParse(routeParams.get("item")).data;
  const newsAuthorOwnsBack=pathname===`${root}/more/news`&&screenMode==="task";
  const staffHistoryCaller=actor.persona==="teacher"&&pathname===`${root}/more/attendance/history`&&routeParams.get("historyCaller")==="attendance";
  const attendanceCallerQuery=new URLSearchParams();
  if(staffHistoryCaller){
    const rawClass=childScope.safeParse(routeParams.get("class")).data;
    const rawDay=schoolDateSchema.safeParse(routeParams.get("returnDate")).data;
    if(rawClass)attendanceCallerQuery.set("class",rawClass);
    if(rawDay)attendanceCallerQuery.set("date",rawDay);
    if(routeParams.get("legacy")==="1")attendanceCallerQuery.set("view","history");
  }
  const attendanceBack=staffHistoryCaller?<SchoolLink className="plain-button more-back-link" href={`${root}/attendance${attendanceCallerQuery.size?`?${attendanceCallerQuery}`:""}`} replace>
    <Icon name="back"/>{routeParams.get("legacy")==="1"?(locale==="ar"?"العودة إلى سجل الحضور":"Zurück zum Anwesenheitsverlauf"):(locale==="ar"?"العودة للحضور اليومي":"Zurück zur Tagesanwesenheit")}
  </SchoolLink>:null;
  const staffHistoryOwnsBack=actor.persona==="teacher"&&pathname===`${root}/more/attendance/history`&&!!childScope.safeParse(routeParams.get("row")).data;
  const monitorClassOwnsBack=actor.persona==="admin"&&pathname===root+"/more/oversight"&&childScope.safeParse(routeParams.get("class")).success&&!childScope.safeParse(routeParams.get("student")).success;
  const monitorPupilOwnsBack=actor.persona==="admin"&&pathname===root+"/more/oversight"&&childScope.safeParse(routeParams.get("class")).success&&childScope.safeParse(routeParams.get("student")).success;
  const timetableWeekOwnsBack=actor.persona==="admin"&&pathname===root+"/more/timetable"&&childScope.safeParse(routeParams.get("class")).success;
  const assessedDetailOwnsBack=pathname===`${root}/more/academics`&&academicBackClaim?.kind==="activity"&&academicBackClaim.partition===partition;
  const curriculumOwnsBack=pathname===`${root}/more/curriculum`&&academicBackClaim?.kind==="curriculum"&&academicBackClaim.partition===partition;
  const homeworkOwnsBack=pathname===`${root}/more/homework`&&academicBackClaim?.kind==="homework"&&academicBackClaim.partition===partition;
  const examOwnsBack=pathname===`${root}/more/exams`&&academicBackClaim?.kind==="exams"&&academicBackClaim.partition===partition;
  const evaluationOwnsBack=pathname===`${root}/more/evaluations`&&academicBackClaim?.kind==="evaluations"&&academicBackClaim.partition===partition;
  const gradingOwnsBack=pathname===`${root}/more/grading`&&academicBackClaim?.kind==="grading"&&academicBackClaim.partition===partition;
  const localAcademicOwnsBack=assessedDetailOwnsBack||curriculumOwnsBack||homeworkOwnsBack||examOwnsBack||evaluationOwnsBack||gradingOwnsBack;
  // ReceiptDetails owns its exact invoice/overview return; the generic child
  // Back must not compete with it or jump past the document caller.
  const showBack = !reportLocalBack && !parentReceiptDetail && !localAcademicOwnsBack && !timetableWeekOwnsBack && !monitorClassOwnsBack && !monitorPupilOwnsBack && !staffHistoryOwnsBack && !newsAuthorOwnsBack && !stopTaskOwnsBack && !stopDetailOwnsBack && !stopReviewDetailOwnsBack && !newsDetailOwnsBack && pathname!==root+"/more/record-payment" && !(pathname===root+"/more/grading" && screenMode==="task") && (onProfile || showMoreBack || Boolean(returnChild && (pathname.startsWith(`${root}/children/`) || pathname===`${root}/calendar`)));
  const compactBack = pathname !== `/${locale}/directory` && (showBack||localAcademicOwnsBack);
  const academicBack=localAcademicOwnsBack&&academicBackClaim?<button type="button" className="plain-button more-back-link" data-academic-back={academicBackClaim.kind}
    onClick={event=>academicBackClaim.back(event.currentTarget)}><Icon name="back"/>{text.back}</button>:null;
  const callerSection=noticeCaller?.pathname===`/${locale}/directory`?"chat":noticeCaller?.pathname===root+"/more/updates"?"home":noticeCaller&&[root+"/more/news",root+"/more/broadcasts"].includes(noticeCaller.pathname)?"feed":undefined;
  const active = resolveSchoolTab({persona:actor.persona,pathname:staffHistoryCaller?root+"/attendance":noticeCaller?.pathname??pathname,root,destinations,commSection:noticeCaller?callerSection:commSection,returnChild:noticeCaller?childScope.safeParse(noticeCaller.searchParams.get("returnChild")).data:returnChild,overlayCaller:guardian&&(onProfile||onPreferences)?returnTo:undefined});
  // G6 is a release capability, not inferred from a browser name or user agent.
  const compactCapability=process.env.NEXT_PUBLIC_MADRASTY_G6_COMPACT_NAV === "verified";
  const listRoute=[`${root}/students`,`${root}/more/staff`,`${root}/more/invoices`,
    `${root}/more/homework`,`${root}/more/notifications`,`${root}/more/publications`,`${root}/more/updates`].includes(pathname)
    && !["work","invoice","notice","staff","student","compose","edit"].some(key=>routeParams.has(key));
  const [compactNav,setCompactNav]=useState(false);
  const pillProgress=useRef({top:0,down:0,up:0,compact:false});
  const compactOpener=useRef<HTMLButtonElement>(null);
  useLayoutEffect(()=>{
    const node=shell.current;
    const nav=node?.querySelector<HTMLElement>(".school-nav");
    if(!node||!nav||node.dataset.platform!=="ios"||!showTabs)return;
    if(compactNav)return; // Retain the last expanded clearance while minimized.
    const mobile=window.matchMedia("(max-width: 959px)");
    const fits=(allowWrapped:boolean)=>nav.scrollWidth<=nav.clientWidth&&[...nav.querySelectorAll<HTMLElement>(":scope > a")].every(link=>{
      const label=[...link.querySelectorAll<HTMLElement>(":scope > span:not(.chat-nav-icon,.school-link-pending)")].find(el=>el.getClientRects().length>0);
      if(!label||link.offsetWidth<44||link.scrollWidth>link.clientWidth)return false;
      const range=document.createRange();range.selectNodeContents(label);
      return (allowWrapped||range.getClientRects().length<=1)&&range.getBoundingClientRect().width<=link.clientWidth&&link.scrollHeight<=link.clientHeight;
    });
    const measure=()=>{
      if(!mobile.matches){delete nav.dataset.navFit;node.style.removeProperty("--nav-expanded-height");return;}
      nav.dataset.navFit="pill";
      if(!fits(false))nav.dataset.navFit="full";
      if(!fits(true))nav.dataset.navFit="scroll";
      node.style.setProperty("--nav-expanded-height",`${Math.ceil(nav.getBoundingClientRect().height)}px`);
    };
    measure();
    const resize=typeof ResizeObserver==="function"?new ResizeObserver(measure):undefined;
    resize?.observe(node);resize?.observe(nav);
    window.addEventListener("resize",measure);mobile.addEventListener("change",measure);
    document.fonts?.addEventListener("loadingdone",measure);
    return()=>{resize?.disconnect();window.removeEventListener("resize",measure);mobile.removeEventListener("change",measure);document.fonts?.removeEventListener("loadingdone",measure);};
  },[workspaceReady,showTabs,compactNav,visibleDestinations.length,locale,pathname]);
  useEffect(()=>{
    const area=main.current,node=shell.current;
    const nav=node?.querySelector<HTMLElement>(".school-nav");
    const reduced=window.matchMedia("(prefers-reduced-motion: reduce)");
    const viewport=window.visualViewport;
    function expand(){
      pillProgress.current={top:area?.scrollTop??0,down:0,up:0,compact:false};
      setCompactNav(false);
    }
    expand();
    if(!compactCapability||!listRoute||!showTabs||!area||!node||!nav||
        node.dataset.platform!=="ios"||!viewport||typeof ResizeObserver!=="function"||
        !window.matchMedia("(display-mode: standalone)").matches)return;
    const fits=()=>[...nav.querySelectorAll<HTMLElement>(":scope > a")].every(link=>
      link.offsetWidth>=44 && link.scrollWidth<=link.clientWidth && link.scrollHeight<=link.clientHeight);
    let linksFit=fits();
    let pointerDown=false;
    const excluded=()=>{
      const focused=document.activeElement;
      return reduced.matches||pointerDown||viewport.scale!==1||viewport.width>959||innerHeight-viewport.height>90||
        area.scrollHeight-area.clientHeight<144||!linksFit||nav.dataset.navFit!=="pill"||
        !!document.querySelector("dialog[open]")||
        (CSS.supports("selector(:popover-open)")&&!!document.querySelector("[popover]:popover-open"))||
        (focused!==compactOpener.current&&!!focused?.closest("input,textarea,select,[contenteditable=true],.school-nav"));
    };
    const scroll=()=>{
      if(excluded()){expand();return;}
      const next=compactPillStep(pillProgress.current,area.scrollTop);
      const changed=next.compact!==pillProgress.current.compact;
      pillProgress.current=next;
      if(changed)setCompactNav(next.compact);
    };
    const beforeTouch=()=>{pointerDown=true;};
    const endTouch=()=>{pointerDown=false;};
    const focusCheck=()=>{if(excluded())expand();};
    const geometry=()=>{if(nav.querySelector(":scope > a"))linksFit=fits();else {expand();return;}focusCheck();};
    const resize=new ResizeObserver(geometry);
    resize.observe(node);
    const overlayObserver=new MutationObserver(focusCheck);
    overlayObserver.observe(node,{subtree:true,attributes:true,attributeFilter:["open"]});
    area.addEventListener("scroll",scroll,{passive:true});
    node.addEventListener("pointerdown",beforeTouch,{passive:true});
    window.addEventListener("pointerup",endTouch);
    window.addEventListener("pointercancel",endTouch);
    node.addEventListener("focusin",focusCheck);
    node.addEventListener("toggle",focusCheck,true);
    viewport.addEventListener("resize",geometry);
    reduced.addEventListener("change",focusCheck);
    return ()=>{
      resize.disconnect();overlayObserver.disconnect();area.removeEventListener("scroll",scroll);
      node.removeEventListener("pointerdown",beforeTouch);window.removeEventListener("pointerup",endTouch);
      window.removeEventListener("pointercancel",endTouch);node.removeEventListener("focusin",focusCheck);
      node.removeEventListener("toggle",focusCheck,true);viewport.removeEventListener("resize",geometry);
      reduced.removeEventListener("change",focusCheck);
    };
  },[compactCapability,listRoute,pathname,search,showTabs,actor.accountId,actor.sessionId,actor.persona,visibleDestinations.length]);


  useLayoutEffect(() => {
    document.documentElement.dataset.theme = theme;
    const system = window.matchMedia("(prefers-color-scheme: dark)");
    const iosChrome = window.matchMedia("(max-width: 959px)");
    const tags = Array.from(document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]'));
    const original = tags.map(tag => tag.content);
    const apply = () => {
      for (const tag of tags) {
        const dark = theme === "dark" || (theme === "system" && (tag.media ? tag.media.includes("dark") : system.matches));
        const ios = shell.current?.dataset.platform === "ios" && iosChrome.matches;
        tag.content = ios ? (dark ? "#000000" : "#F2F2F7") : (dark ? "#121212" : "#F7F8FA");
      }
    };
    apply();
    system.addEventListener("change", apply);
    iosChrome.addEventListener("change", apply);
    return () => {
      system.removeEventListener("change", apply);
      iosChrome.removeEventListener("change", apply);
      tags.forEach((tag,index)=>{tag.content=original[index]!;});
      delete document.documentElement.dataset.theme;
    };
  }, [theme]);

  useLayoutEffect(() => {
    const ownedBrowseRoute = showTabs && !onNotifications && (pathname === root + "/" + active || pathname.startsWith(root + "/" + active + "/"));
    const href=search ? routePathname + "?" + search : routePathname;
    if (ownedBrowseRoute && !commSection && (pathname!==root+"/more/oversight"||isOversightRootRoute(href))) tabs.current.set(active,href);
  }, [routePathname, search, active, commSection, actor.accountId, actor.sessionId, actor.persona, showTabs, onNotifications, pathname, root]);

  useLayoutEffect(() => {
    const area = main.current;
    if (!area) return;
    const route = navigationPositionKey(search ? routePathname + "?" + search : routePathname);
    const reportResume=isReportRoute(route)&&navigationMemory?.partition===partition&&navigationMemory.resumeReports;
    const previous=reportResume?undefined:positions.current.get(route);
    const calendarRoute=isCalendarRoute(route);
    const calendarReady=()=>!!area.querySelector('[data-calendar-ready="true"]');
    const classesRoute=isClassesRoute(route);
    const classesReady=()=>!!area.querySelector('[data-classes-ready="true"]')&&!area.querySelector('[data-classes-restoring="true"]');
    const broadcastRoute=isBroadcastRoute(route);
    const broadcastReady=()=>!!area.querySelector('[data-broadcast-ready="true"]');
    const notificationRoute=isNotificationRoute(route);
    const noticeReady=()=>!!area.querySelector('[data-notice-ready="true"]');
    const childrenRoute=isChildrenRootRoute(route);
    const childrenPanel=()=>area.querySelector<HTMLElement>("[data-children-state]");
    const childrenStatus=()=>childrenPanel()?.dataset.childrenState??"loading";
    const childrenScope=()=>childrenPanel()?.getAttribute("data-children-scope")??undefined;
    const childrenReady=()=>!childrenRoute||["ready","denied","empty"].includes(childrenStatus());
    const matchingChildren=()=>!childrenRoute||!!previous?.childrenScope&&
      !!childrenPanel()?.hasAttribute("data-is-children-ready")&&previous.childrenScope===childrenScope();
    const eventsRootRoute=isEventsRootRoute(route);
    const eventsPanel=()=>area.querySelector<HTMLElement>("[data-events-state]");
    const eventsState=()=>eventsPanel()?.dataset.eventsState??"loading";
    const eventsScope=()=>eventsPanel()?.dataset.eventsScope;
    const eventsBackHref=()=>eventsPanel()?.dataset.eventsBackHref;
    const eventsReady=()=>!eventsRootRoute||["ready","denied"].includes(eventsState());
    const matchingEvents=()=>!eventsRootRoute||!!previous?.eventsScope&&eventsState()==="ready"&&previous.eventsScope===eventsScope();
    const stopRoute=isStopQueueRoute(route);
    const stopPanel=()=>area.querySelector<HTMLElement>("[data-stop-queue-state]");
    const stopState=()=>stopPanel()?.dataset.stopQueueState??"loading";
    const stopScope=()=>stopPanel()?.dataset.stopQueueScope;
    const stopReady=()=>!stopRoute||["ready","denied","error"].includes(stopState());
    const matchingStop=()=>!stopRoute||!!previous?.stopQueueScope&&stopState()==="ready"&&previous.stopQueueScope===stopScope();
    const newsRoute=isNewsRootRoute(route);
    const newsPanel=()=>area.querySelector<HTMLElement>("[data-news-state]");
    const newsState=()=>newsPanel()?.dataset.newsState??"loading";
    const newsScope=()=>newsPanel()?.dataset.newsScope;
    const newsReady=()=>!newsRoute||["ready","denied","error"].includes(newsState());
    const matchingNews=()=>!newsRoute||!!previous?.newsScope&&newsState()==="ready"&&previous.newsScope===newsScope();
    const oversightRoute=isOversightRootRoute(route);
    const oversightPanel=()=>area.querySelector<HTMLElement>("[data-oversight-state]");
    const oversightState=()=>oversightPanel()?.dataset.oversightState??"loading";
    const oversightScope=()=>oversightPanel()?.dataset.oversightScope;
    const oversightReady=()=>!oversightRoute||["ready","denied","error"].includes(oversightState());
    const matchingOversight=()=>!oversightRoute||!!previous?.oversightScope&&oversightState()==="ready"&&previous.oversightScope===oversightScope();
    const taskQueueRoute=isTaskQueueRoute(route);
    const taskListRoute=route.split("?")[0]==="/school/home/tasks"||taskQueueRoute;
    const taskListPanel=()=>area.querySelector<HTMLElement>(taskQueueRoute?"[data-work-queue-state]":"[data-task-state]");
    const taskListState=()=>((taskQueueRoute?taskListPanel()?.dataset.workQueueState:taskListPanel()?.dataset.taskState)??"pending");
    const taskListDay=()=>taskQueueRoute?taskListPanel()?.dataset.workQueueDay:taskListPanel()?.dataset.taskDay;
    const taskListReady=()=>!taskListRoute||["ready","denied","error"].includes(taskListState());
    const matchingTasks=()=>!taskListRoute||taskListState()==="ready"&&previous?.taskBrowseDay===taskListDay();
    const restoreFocus = () => {
      if (!previous?.focus) return true;
      if(!childrenReady()||!eventsReady()||!stopReady()||!newsReady()||!oversightReady()||!taskListReady())return false;
      if(!matchingChildren()||!matchingEvents()||!matchingStop()||!matchingNews()||!matchingOversight())return true;
      const visible=(target:HTMLElement|null):target is HTMLElement=>!!target&&area.contains(target)&&!!target.getClientRects().length&&
        !target.closest("[inert], [hidden], [aria-hidden=true]")&&!target.matches(":disabled");
      let target = document.getElementById(previous.focus);
      if(calendarRoute&&!calendarReady()||classesRoute&&!classesReady()||broadcastRoute&&!broadcastReady()||notificationRoute&&!noticeReady())return false;
      if(!visible(target)&&calendarRoute&&previous.focus.startsWith("calendar-")){
        target=["calendar-date-picker","calendar-month-heading","calendar-heading"].map(id=>document.getElementById(id)).find(visible)??null;
      }
      if(!visible(target)&&classesRoute&&previous.focus.startsWith("classes-")){
        target=["classes-roster-date","classes-class","classes-year","classes-heading"].map(id=>document.getElementById(id)).find(visible)??null;
      }
      if(!visible(target)&&broadcastRoute&&previous.focus.startsWith("broadcast-"))target=document.getElementById("broadcast-heading");
      if(!visible(target)&&notificationRoute&&previous.focus.startsWith("notice-")){
        target=area.querySelector<HTMLElement>('.comms-notice-controls button[aria-pressed="true"]')??document.getElementById("notice-heading");
        if(visible(target)){target.focus({preventScroll:true});target.scrollIntoView({block:"nearest"});return true;}
      }
      if(taskListRoute&&(!visible(target)||!matchingTasks())&&(previous.focus.startsWith("admin-task-")||previous.focus.startsWith("admin-queue-")))
        target=taskQueueRoute?document.getElementById("admin-queue-back"):document.getElementById("admin-task-back");
      if(!visible(target)&&oversightRoute&&previous.focus.startsWith("monitor-"))target=document.getElementById("monitor-classes-heading");
      if(!visible(target)&&newsRoute&&previous.focus.startsWith("news-"))target=document.getElementById("news-heading");
      if(!visible(target)&&stopRoute&&previous.focus.startsWith("stop-"))target=document.getElementById("stop-queue-heading");
      if(!visible(target))return false;
      target.focus({ preventScroll: true });
      if(notificationRoute)target.scrollIntoView({block:"nearest"});
      return true;
    };
    const restoreScroll=()=>{
      if(reportResume)return true;
      if(previous&&(!childrenReady()||!eventsReady()||!stopReady()||!newsReady()||!oversightReady()||!taskListReady()))return false;
      if(oversightRoute&&previous&&!matchingOversight()){
        if(oversightState()==="denied")positions.current.delete(route);
        area.scrollTop=0;return true;
      }
      if(newsRoute&&previous&&!matchingNews()){
        if(newsState()==="denied")positions.current.delete(route);
        area.scrollTop=0;return true;
      }
      if(stopRoute&&previous&&!matchingStop()){
        if(stopState()==="denied")positions.current.delete(route);
        area.scrollTop=0;return true;
      }
      if(eventsRootRoute&&previous&&!matchingEvents()){
        if(eventsState()==="denied")positions.current.delete(route);
        area.scrollTop=0;return true;
      }
      if(childrenRoute&&previous&&!matchingChildren()){
        if(childrenStatus()==="denied"||childrenStatus()==="empty")positions.current.delete(route);
        area.scrollTop=0;return true;
      }
      if(taskListRoute&&previous&&!matchingTasks()){area.scrollTop=0;return true;}
      let top=previous?((calendarRoute&&calendarReady()||classesRoute&&classesReady()||broadcastRoute&&broadcastReady()||notificationRoute&&noticeReady()||childrenRoute&&childrenReady()||eventsRootRoute&&eventsReady()||stopRoute&&stopReady()||newsRoute&&newsReady())?Math.min(previous.top,Math.max(0,area.scrollHeight-area.clientHeight)):previous.top):0;
      if(notificationRoute&&noticeReady()&&previous?.anchorId){
        const anchor=document.getElementById(previous.anchorId);
        if(anchor&&area.contains(anchor)&&anchor.getClientRects().length)top=Math.max(0,Math.min(area.scrollTop+anchor.getBoundingClientRect().top-area.getBoundingClientRect().top-(previous.anchorOffset??0),area.scrollHeight-area.clientHeight));
      }
      area.scrollTop=top;
      return Math.abs(area.scrollTop-top)<=1;
    };
    const scrollRestored=restoreScroll();
    const focusRestored = restoreFocus();
    // A mobile tab can render a loading surface before its scroll range and focus target exist.
    let restoring = !!previous && (!scrollRestored || !focusRestored || calendarRoute&&!calendarReady()||classesRoute&&!classesReady()||broadcastRoute&&!broadcastReady()||notificationRoute&&!noticeReady()||!childrenReady()||!eventsReady()||!stopReady()||!newsReady()||!oversightReady()||!taskListReady());
    const observer = restoring && previous ? new MutationObserver(() => {
      if (restoreScroll() && restoreFocus() && (!calendarRoute||calendarReady())&&(!classesRoute||classesReady())&&(!broadcastRoute||broadcastReady())&&(!notificationRoute||noticeReady())&&childrenReady()&&eventsReady()&&stopReady()&&newsReady()&&oversightReady()&&taskListReady()) finishRestore();
    }) : null;
    function finishRestore() {
      restoring = false;
      observer?.disconnect();
    }
    observer?.observe(area, { childList: true, subtree: true, ...(calendarRoute?{attributes:true,attributeFilter:["data-calendar-ready"]}:classesRoute?{attributes:true,attributeFilter:["data-classes-ready","data-classes-restoring"]}:broadcastRoute?{attributes:true,attributeFilter:["data-broadcast-ready"]}:notificationRoute?{attributes:true,attributeFilter:["data-notice-ready"]}:childrenRoute?{attributes:true,attributeFilter:["data-children-state","data-children-scope","data-is-children-ready"]}:eventsRootRoute?{attributes:true,attributeFilter:["data-events-state","data-events-scope","data-events-ready"]}:stopRoute?{attributes:true,attributeFilter:["data-stop-queue-state","data-stop-queue-scope"]}:newsRoute?{attributes:true,attributeFilter:["data-news-state","data-news-scope"]}:oversightRoute?{attributes:true,attributeFilter:["data-oversight-state","data-oversight-scope"]}:taskListRoute?{attributes:true,attributeFilter:["data-task-state","data-task-day","data-work-queue-state","data-work-queue-day","open"]}:{}) });
    const save = () => {
      if(eventsRootRoute&&eventsState()==="denied"){
        for(const key of positions.current.keys())if(isEventsRootRoute(key))positions.current.delete(key);
        return;
      }
      if(eventsRootRoute&&(eventsState()!=="ready"||!eventsScope()))return;
      if(childrenRoute&&["denied","empty"].includes(childrenStatus())){positions.current.delete(route);return;}
      if(childrenRoute&&(childrenStatus()!=="ready"||!childrenScope()))return;
      if(broadcastRoute&&area.querySelector('[data-broadcast-denied="true"]')){positions.current.delete(route);return;}
      if(notificationRoute&&area.querySelector('[data-notice-denied="true"]')){positions.current.delete(route);return;}
      if(oversightRoute&&(oversightState()!=="ready"||!oversightScope())){
        if(oversightState()==="denied")positions.current.delete(route);
        return;
      }
      if(newsRoute&&(newsState()!=="ready"||!newsScope())){
        if(newsState()==="denied")positions.current.delete(route);
        return;
      }
      if(stopRoute&&(stopState()!=="ready"||!stopScope())){
        if(stopState()==="denied")positions.current.delete(route);
        return;
      }
      if(taskListRoute&&taskListState()!=="ready"){
        if(taskListState()==="denied")positions.current.delete(route);
        return;
      }
      if (!restoring) {
        const focus=area.contains(document.activeElement)?document.activeElement?.id||null:null;
        const position=notificationRoute?noticePosition(area,focus):{top:area.scrollTop,focus,
          ...(childrenRoute?{childrenScope:childrenScope()}:{}),...(eventsRootRoute?{eventsScope:eventsScope()}:{}),...(stopRoute?{stopQueueScope:stopScope()}:{}),...(newsRoute?{newsScope:newsScope()}:{}),...(oversightRoute?{oversightScope:oversightScope()}:{}),...(taskListRoute?{taskBrowseDay:taskListDay()}:{})};
        positions.current.set(route,position);
        const eventCaller=eventsRootRoute?eventsBackHref():undefined;
        if(eventCaller&&isEventsRootRoute(eventCaller))positions.current.set(navigationPositionKey(eventCaller),position);
      }
    };
    for (const event of ["pointerdown", "wheel", "keydown"]) area.addEventListener(event, finishRestore);
    area.addEventListener("scroll", save, { passive: true });
    area.addEventListener("focusin", save);
    return () => {
      finishRestore();
      for (const event of ["pointerdown", "wheel", "keydown"]) area.removeEventListener(event, finishRestore);
      area.removeEventListener("scroll", save);
      area.removeEventListener("focusin", save);
    };
  }, [routePathname, search, actor.accountId, actor.sessionId, actor.persona]);

  const roleAction = roleTargets.length > 0 ? (closeAccount:()=>void) => (
    <button type="button" className="group-row account-role-action"
      aria-label={switchLabel} title={switchLabel} aria-haspopup={directRole ? undefined : "dialog"}
      disabled={!workspaceReady || !!changingTo} onClick={() => {
        closeAccount();
        if (directRole) void switchWorkspace(directRole);
        else setRolePickerOpen(true);
      }}><Icon name="switchRole"/>{switchLabel}</button>
  ) : undefined;
  const rolePicker = roleTargets.length > 0 && !directRole && (
    <NativeOverlay open={rolePickerOpen&&!hidePrivate} onDismiss={()=>setRolePickerOpen(false)} trigger={accountTrigger}
      sheet={{blocked:false}} className="scope-sheet app-settings-sheet" aria-label={switchLabel}>
      <div className="sheet-header"><h2>{switchLabel}</h2><button className="plain-button" type="button" onClick={() => setRolePickerOpen(false)}>{text.close}</button></div>
      {roleTargets.map(role => <button key={role} type="button" className="plain-button" onClick={() => {
        setRolePickerOpen(false);
        void switchWorkspace(role);
      }}>{roleName(role)}</button>)}
    </NativeOverlay>
  );
  const header = <SchoolHeader partitionHidden={hidePrivate} taskMode={screenMode==="task"||screenMode==="thread"||screenMode==="media"} compactTitle={collapsedHeading?.path===pathname&&collapseSelector?collapsedHeading.title:undefined} roleAction={roleAction} accountTrigger={accountTrigger} locale={locale} brandHref={`${root}/home`} profileHref={profileHref} settingsHref={undefined} profileLabelOverride={locale==="ar"?"الملف الشخصي والإعدادات":"Profil & Einstellungen"} contextualBack={academicBack??(compactBack ? (onProfile||onPreferences||noticeBack)?profileBack:invoiceBack??attendanceBack??homeBack??<MoreBackLink locale={locale} child={returnChild} schoolClass={returnClass} communication={commSection} guardianFallback={guardian&&active==="children"} compact/> : undefined)}>
    {showTabs&&!onNotifications&&<NotificationLink locale={locale} returnTo={profileReturn(locale,pathname+(search?"?"+search:""))}/>}
    {taskLanguage&&draftLanguageAction}
  </SchoolHeader>;
  return (
    <div ref={shell} className="school-shell" style={nativeMotionVars} data-g6-chrome={compactCapability?"verified":"static"} data-screen-mode={screenMode} data-tabs-visible={showTabs} data-theme={theme} data-persona={actor.persona} data-reference-kinder={guardian&&pathname===`${root}/children`?"true":undefined} data-reference-root={guardian&&([`${root}/home`,`${root}/children`,`${root}/calendar`,`${root}/more`,`${root}/more/reports`,`${root}/more/finance-reports`,`${root}/more/invoices`].includes(pathname)||(active==="children"&&!chatViewport)||onProfile||onNotifications||onPreferences||(pathname===`${root}/messages`&&!threadScreen))?"true":undefined} data-reference-start={guardian&&pathname===`${root}/home`?"true":undefined} data-reference-inbox={guardian&&pathname===`${root}/messages`&&!threadScreen?"true":undefined} data-contextual-back={compactBack ? "true" : undefined} data-view={threadScreen?"thread":active==="messages"?"contact":active==="calendar"?"calendar":undefined}>
      {!hidePrivate&&<a className="skip-link" href="#school-content">{text.skip}</a>}
      {changingTo && <div className="workspace-switch-overlay" role="status">
        <p>{locale === "ar" ? `جارٍ الانتقال من واجهة ${roleName(actor.persona)} إلى واجهة ${roleName(changingTo)}…` : `Wechsel von ${roleName(actor.persona)} zu ${roleName(changingTo)} …`}</p>
        <div className="skeleton" aria-hidden="true">
          {[0, 1, 2].map(row => <div key={row} className="skeleton-row"><span/><span/></div>)}
        </div>
      </div>}
      {header}
      {!hidePrivate&&rolePicker}
      <div className="school-body" inert={hidePrivate} aria-hidden={hidePrivate||undefined}
        style={hidePrivate?{visibility:"hidden"}:undefined}>
        {showTabs && <nav className="school-nav" aria-label={text.navigation} data-columns={visibleDestinations.length} data-compact={compactNav||undefined} inert={!!changingTo}>
          {compactNav?<button ref={compactOpener} type="button" className="plain-button native-compact-pill"
            aria-label={locale==="ar"?"إظهار كل التبويبات":"Alle Bereiche anzeigen"}
            onClick={()=>{pillProgress.current={top:main.current?.scrollTop??0,down:0,up:0,compact:false};setCompactNav(false);
              requestAnimationFrame(()=>shell.current?.querySelector<HTMLElement>(".school-nav a[aria-current]")?.focus({preventScroll:true}));}}>
            <Icon name={active}/><span>{active==="more"?moreLabel:active==="messages"?(locale==="ar"?"التواصل":"Kontakt"):active==="calendar"?(locale==="ar"?"التقويم":"Kalender"):text[active]}</span>
          </button>:<>
          {visibleDestinations.map((tab) => {
            const tabRoot = `${root}/${tab}`;
            const selected = active === tab;
            const reselectRoot = selected && pathname === tabRoot;
            const currentHref = search ? routePathname + "?" + search : routePathname;
            const storedHref = tabs.current.get(tab);
            // Home is the owner of the last selected child. A parked Kinder
            // route must not override a newly selected child. Kinder still
            // verifies the requested UUID against the signed linked roster.
            const parentHomeKinderHref=parentHomeKinderDestination(root,actor.persona,pathname,tab,guardianSelection.ready,guardianSelection.childId);
            return (
            <SchoolLink key={tab} href={parentHomeKinderHref??(reselectRoot ? currentHref : selected ? tabRoot : storedHref ? displayPath(storedHref, locale) : tabRoot)}
              scroll={false} replace={selected && !reselectRoot} onNavigate={event => {
                const memory=navigationMemory;
                if(memory?.partition===partition){
                  if(!selected){
                    if(isReportRoute(currentHref))memory.reportBrowse=reportCapture.current?.();
                    memory.resumeReports=!!storedHref&&isReportRoute(storedHref)&&!!memory.reportBrowse;
                  }else{
                    memory.resumeReports=false;
                    if(isReportRoute(currentHref))memory.reportBrowse=undefined;
                    if(isCalendarRoute(currentHref)){memory.calendarBrowse=undefined;positions.current.delete(navigationPositionKey(currentHref));}
                    if(isClassesRoute(currentHref)){memory.classBrowse=undefined;positions.current.delete(navigationPositionKey(currentHref));}
                    if(isBroadcastRoute(currentHref)){memory.broadcastBrowse=undefined;positions.current.delete(navigationPositionKey(currentHref));}
                    if(isNotificationRoute(currentHref)){memory.notificationBrowse=undefined;for(const route of memory.positions.keys())if(isNotificationRoute(route))memory.positions.delete(route);}
                  }
                }
                if (!selected) return;
                if (reselectRoot) {
                  event.preventDefault();
                  if (main.current) main.current.scrollTop = 0;
                  positions.current.set(navigationPositionKey(currentHref), { top: 0, focus: null });
                } else {
                  // Reselect a detail's owning tab at its authorized root, not its stored detail.
                  positions.current.delete(navigationPositionKey(tabRoot));
                }
              }}
              aria-current={(!onProfile||guardian)&&selected ? "page" : undefined}
              aria-describedby={tab==="messages"&&unreadMessages>0?"chat-nav-unread":undefined}
              aria-label={tab==="more"?moreLabel:tab==="messages"?(locale==="ar"?"التواصل":"Kontakt"):tab==="calendar"?(locale==="ar"?"التقويم":"Kalender"):locale==="de"&&tab==="attendance"?text[tab]:undefined}>
              {tab==="messages"?<span className="chat-nav-icon"><Icon name={tab}/>{unreadMessages>0&&<span className="chat-nav-count" aria-hidden="true">{unreadMessages>99?"99+":unreadMessages}</span>}</span> :<Icon name={tab}/>}
              {locale === "de" && (tab === "attendance" || tab === "messages") ? <>
                <span className="nav-label-mobile" aria-hidden="true">{tab === "attendance" ? "Anwes." : "Kontakt"}</span>
                <span className="nav-label-desktop" aria-hidden="true">{tab==="messages"?"Kontakt":text[tab]}</span>
              </> : <span>{tab==="more"?moreLabel:tab==="messages"?(locale==="ar"?"التواصل":"Kontakt"):tab==="calendar"?(locale==="ar"?"التقويم":"Kalender"):text[tab]}</span>}
            </SchoolLink>
            );
          })}
          {secondary && (
            <div className="school-secondary">
              {secondary.map(({ href, label }) => <SchoolLink key={href} href={href} scroll={false}>{label}</SchoolLink>)}
            </div>
          )}
          </>}
        </nav>}
        <span id="chat-nav-unread" className="chat-nav-screenreader">{unreadMessages>0?(locale==="ar"?`${unreadMessages} رسائل غير مقروءة`:`${unreadMessages} ungelesene Nachrichten`):""}</span>
        <main id="school-content" ref={main} className="school-content" data-pull-refresh={canPullRefresh||undefined} data-shell-title-kind={collapseKind} tabIndex={-1} inert={!!changingTo}>
          {canPullRefresh && <PullRefreshIndicator locale={locale} offset={refreshOffset} refreshing={refreshing}/>}
          {switchError && <p role="alert">{locale === "ar" ? "تعذر تغيير الواجهة. حاول مرة أخرى." : "Die Ansicht konnte nicht gewechselt werden. Bitte erneut versuchen."}</p>}
          {academicBack&&<div className="shell-context-back">{academicBack}</div>}
          {showBack && (onProfile||onPreferences||noticeBack||invoiceBack||attendanceBack||homeBack?<div className={compactBack?"shell-context-back":undefined}>{(onProfile||onPreferences||noticeBack)?profileBack:invoiceBack??attendanceBack??homeBack}</div>:<MoreBackLink locale={locale} child={returnChild} schoolClass={returnClass} communication={commSection} guardianFallback={guardian&&active==="children"} className={compactBack ? "shell-context-back" : undefined} />)}
          {scopePicker && <div className="shell-scope-row">{scopePicker}</div>}
          {selectedScope && <p className="scope-label"><bdi>{selectedScope.label}</bdi>{selectedScope.detail && <> · <bdi>{selectedScope.detail}</bdi></>}</p>}
          {!taskLanguage&&draftLanguageAction}
          <ChatThreadCountsContext.Provider value={threadCounts}><SchoolRefreshRevision.Provider value={refreshRevision}>
            <StartSchoolRefreshRead.Provider value={canPullRefresh&&pathname===`${root}/home`?startRootRefreshRead:null}><ReportBrowseContext.Provider value={reportBridge}><CalendarBrowseContext.Provider value={calendarBridge}><ClassBrowseContext.Provider value={classBridge}><BroadcastBrowseContext.Provider value={broadcastBridge}><NotificationBrowseContext.Provider value={notificationBridge}><StopQueueBrowseContext.Provider value={stopQueueBridge}><AcademicBackContext.Provider value={claimAcademicBack}>{children}</AcademicBackContext.Provider></StopQueueBrowseContext.Provider></NotificationBrowseContext.Provider></BroadcastBrowseContext.Provider></ClassBrowseContext.Provider></CalendarBrowseContext.Provider></ReportBrowseContext.Provider></StartSchoolRefreshRead.Provider>
          </SchoolRefreshRevision.Provider></ChatThreadCountsContext.Provider>
        </main>
      </div>
    </div>
  );
}

export function ScopeSheet({ locale, choices, selectedId, select }: {
  locale: Locale;
  choices: ScopeChoice[];
  selectedId?: string;
  select: (id: string) => void;
}) {
  const text = dictionary(locale);
  const trigger = useRef<HTMLButtonElement>(null);
  const [open,setOpen]=useState(false);

  return (
    <>
      <button ref={trigger} type="button" className="plain-button" aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(true)}>
        {text.chooseScope}
      </button>
      <NativeOverlay open={open} trigger={trigger} focusSelected onDismiss={()=>setOpen(false)} className="scope-sheet" aria-label={text.choose}>
        <div className="sheet-header">
          <h2>{text.choose}</h2>
          <button type="button" className="plain-button" onClick={()=>setOpen(false)}>{text.close}</button>
        </div>
        <ul className="group-list">
          {choices.map(({ id, label, detail }) => (
            <li key={id}>
              <button type="button" className="group-row" aria-pressed={id === selectedId}
                onClick={() => { select(id); setOpen(false); }}>
                <bdi>{label}</bdi>
                {detail && <small><bdi>{detail}</bdi></small>}
              </button>
            </li>
          ))}
        </ul>
      </NativeOverlay>
    </>
  );
}

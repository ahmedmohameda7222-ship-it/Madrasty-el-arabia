"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { z } from "zod";
import { dictionary } from "@/i18n";
import { displayPath } from "@/i18n/presentation";
import { AppSettingsSheet } from "./AppSettingsSheet";
import { sessionSchema } from "@madrasty/contracts";
import { requestApi } from "@/api/client";
import { webHeaders } from "@/api/client-headers";
import { chatDrafts } from "@/features/comms/chat-drafts";
import { discardAttendanceDrafts } from "@/features/attendance/draft-store";
import { detachBrowserPush } from "@/features/comms/push-device";
import type { Locale, Persona, Preferences } from "@madrasty/contracts";
import { AccountScope, type AccountPartition, type ScopeChoice } from "./AccountScope";
import { Icon } from "./Icon";
import { AccountIcon } from "./AccountIcon";
import { profileReturn, invoiceListReturn } from "./contextual-back";
import { MoreBackLink } from "./MoreBackLink";
import { SchoolLink } from "./SchoolLink";
import { resolveSchoolTab, type Destination } from "./tab-ownership";
import { ChatThreadCountsContext,useChatThreadCounts } from "@/features/comms/useChatUnreadCount";
import { NotificationLink } from "@/features/comms/NotificationCenter";

const roleTab: Record<Persona, Destination> = { admin: "students", teacher: "attendance", guardian: "children" };
const childScope = z.uuid();

export function SchoolHeader({ locale, children, brandHref, notificationSettings, contextualBack, profileHref, settingsHref }: { locale: Locale; children?: ReactNode; alternateHref?: string; brandHref?: string; notificationSettings?: ReactNode; contextualBack?: ReactNode; profileHref?:string; settingsHref?:string }) {
  const text = dictionary(locale);
  return (
    <header className="school-header">
      <Link className="brand" href={brandHref ?? `/${locale}`} aria-label={text.school} title={text.school}>
        <Image src="/school-192.png" alt="" width={44} height={44} />
        <span>{text.school}</span>
      </Link>
      {contextualBack && <div className="school-header-context">{contextualBack}</div>}
      <div className="header-actions">
        {children}
        {settingsHref&&<SchoolLink href={settingsHref} className="plain-button app-settings-trigger account-settings-action" aria-label={locale==="ar"?"إعدادات التطبيق":"App-Einstellungen"}><AccountIcon name="settings"/></SchoolLink>}
        {profileHref?<SchoolLink href={profileHref} className="plain-button account-profile-action" aria-label={locale==="ar"?"الملف الشخصي":"Profil"}><AccountIcon name="user"/></SchoolLink>:<AppSettingsSheet locale={locale}>{notificationSettings}</AppSettingsSheet>}
      </div>
    </header>
  );
}

export function SchoolShell(props: {
  actor: AccountPartition & {expiresAt: string};
  locale: Locale;
  children: ReactNode;
  theme?: Preferences["theme"];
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

function ScopedShell({ actor, locale, children, theme = "system", selectedScope, scopePicker, secondary, mayManageStudents, personas = [] }: Parameters<typeof SchoolShell>[0]) {
  const text = dictionary(locale);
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
    const ua=navigator.userAgent;
    node.dataset.platform=/Android/i.test(ua)?"android":/iPhone|iPad|iPod/i.test(ua)||(/Macintosh/i.test(ua)&&navigator.maxTouchPoints>1)?"ios":"web";
    setWorkspaceReady(true);
  },[]);
  const positions = useRef(new Map<string, { top: number; focus: string | null }>());
  const tabs = useRef(new Map<Destination, string>());
  const root = `/${locale}/school`;
  const threadScreen=pathname===`${root}/messages`&&childScope.safeParse(routeParams.get("thread")).success;
  const chatViewport=threadScreen||pathname===`/${locale}/directory`;
  useLayoutEffect(()=>{
    const node=shell.current,viewport=window.visualViewport;
    if(!chatViewport||!node||!viewport)return;
    const resize=()=>{if(viewport.scale===1)node.style.setProperty("--chat-viewport-height",`${Math.round(viewport.height)}px`);else node.style.removeProperty("--chat-viewport-height");};
    resize();viewport.addEventListener("resize",resize);
    return ()=>{viewport.removeEventListener("resize",resize);node.style.removeProperty("--chat-viewport-height");};
  },[chatViewport]);
  const showMoreBack = pathname.startsWith(`${root}/more/`) ||
    pathname === `/${locale}/directory` || pathname === `/${locale}/account/preferences`;
  const onProfile=pathname===`/${locale}/account/profile`;
  const onPreferences=pathname===`/${locale}/account/preferences`;
  const onNotifications=pathname===`${root}/more/notifications`;
  const returnTo=profileReturn(locale,routeParams.get("returnTo"));
  const settingsHref=`/${locale}/account/preferences?returnTo=${encodeURIComponent(onProfile||onNotifications||onPreferences?returnTo:profileReturn(locale,pathname+(search?"?"+search:"")))}`;
  const profileHref=`/${locale}/account/profile`+((onProfile||onNotifications||onPreferences)?`?returnTo=${encodeURIComponent(returnTo)}`:`?returnTo=${encodeURIComponent(profileReturn(locale,pathname+(search?"?"+search:"")))}`);
  const guardian=actor.persona==="guardian";
  const parentFinance=guardian&&[root+"/more/invoices",root+"/more/finance-reports"].includes(pathname);
  const parentInvoiceDetail=parentFinance&&pathname===root+"/more/invoices"&&childScope.safeParse(routeParams.get("invoice")).success;
  const invoiceBack=parentInvoiceDetail?<SchoolLink className="plain-button more-back-link" href={invoiceListReturn(locale,routeParams)} replace><Icon name="back"/>{routeParams.get("returnFinanceOverview")==="1"?(locale==="ar"?"نظرة عامة":"Übersicht"):(locale==="ar"?"الفواتير":"Rechnungen")}</SchoolLink>:null;
  const preserveDraftLanguage=pathname===`${root}/students`||pathname===`${root}/students/import`||pathname===`${root}/more/calendar`||pathname===`/${locale}/staff/access`;
  const moreLabel=guardian?(locale==="ar"?"الإعدادات":"Einstellungen"):actor.persona==="admin"?(locale==="ar"?"الإدارة":"Admin"):text.more;
  const switchTo=actor.persona==="teacher"&&personas.includes("admin")?"admin":actor.persona==="admin"&&personas.includes("teacher")?"teacher":null;
  const [switching,setSwitching]=useState(false),[switchError,setSwitchError]=useState(false);
  async function switchWorkspace(){
    if(!workspaceReady||!switchTo||switching)return;
    if(!window.confirm(locale==="ar"?"تغيير الدور؟ قد تُحذف المسودات غير المرسلة.":"Rolle wechseln? Ungesendete Entwürfe können verloren gehen."))return;
    setSwitching(true);setSwitchError(false);
    const key="teacher-navigation:"+actor.accountId+":"+actor.sessionId;
    let destination=root+"/home";
    try{
      if(switchTo==="admin"){try{sessionStorage.setItem(key,profileReturn(locale,pathname+(search?"?"+search:"")));}catch{}}
      else {try{const saved=sessionStorage.getItem(key);if(saved)destination=profileReturn(locale,saved);sessionStorage.removeItem(key);}catch{}}
      await requestApi("/auth/persona",sessionSchema,{method:"POST",headers:webHeaders(actor.persona),body:JSON.stringify({persona:switchTo})});
      chatDrafts.clear();
      await Promise.allSettled([discardAttendanceDrafts(),detachBrowserPush(false)]);
      window.location.replace(destination);
    }catch{setSwitchError(true);setSwitching(false);}
  }
  const profileBack=<SchoolLink className="plain-button more-back-link" href={returnTo} replace><Icon name="back"/>{text.back}</SchoolLink>;
  const childPath = pathname.startsWith(`${root}/children/`) ? pathname.slice(`${root}/children/`.length).split("/")[0] : undefined;
  const returnChild = actor.persona === "guardian" ? childScope.safeParse(routeParams.get("returnChild")).data ?? childScope.safeParse(childPath).data : undefined;
  const year = childScope.safeParse(routeParams.get("year")).data;
  const classId = childScope.safeParse(routeParams.get("class")).data;
  const returnClass = actor.persona === "admin" && routeParams.get("returnToClass")==="1" && year && classId
    ? {year,id:classId} : undefined;
  const destinations: Destination[] = ["home", "messages", "calendar", "more"];
  if (actor.persona !== "admin" || mayManageStudents) destinations.splice(1,0,roleTab[actor.persona]);
  const visibleDestinations=destinations.filter(tab=>!(switchTo==="admin"&&tab==="more"));
  const commSection=pathname===`/${locale}/directory`?"chat":pathname===`${root}/more/updates`?"home":[`${root}/more/news`,`${root}/more/broadcasts`].includes(pathname)?"feed":undefined;
  const showBack = onProfile || showMoreBack || Boolean(returnChild && (pathname.startsWith(`${root}/children/`) || pathname===`${root}/calendar`));
  const compactBack = actor.persona !== "admin" && pathname !== `/${locale}/directory` && showBack;
  const active = resolveSchoolTab({persona:actor.persona,pathname,root,destinations,commSection,returnChild,overlayCaller:guardian&&(onProfile||onNotifications||onPreferences)?returnTo:undefined});

  useLayoutEffect(() => {
    document.documentElement.dataset.theme = theme;
    const system = window.matchMedia("(prefers-color-scheme: dark)");
    const tags = Array.from(document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]'));
    const original = tags.map(tag => tag.content);
    const apply = () => {
      for (const tag of tags) {
        const dark = theme === "dark" || (theme === "system" && (tag.media ? tag.media.includes("dark") : system.matches));
        tag.content = dark ? "#121212" : "#F7F8FA";
      }
    };
    apply();
    system.addEventListener("change", apply);
    return () => {
      system.removeEventListener("change", apply);
      tags.forEach((tag,index)=>{tag.content=original[index]!;});
      delete document.documentElement.dataset.theme;
    };
  }, [theme]);

  useLayoutEffect(() => {
    const area = main.current;
    if (!area) return;
    const route = search ? routePathname + "?" + search : routePathname;
    if(active !== "more" && !commSection && !onProfile && !onNotifications && !onPreferences && !(guardian && active==="children" && pathname!==`${root}/children`))tabs.current.set(active, route);
    const previous = positions.current.get(route);
    area.scrollTop = previous?.top ?? 0;
    const restoreFocus = () => {
      if (!previous?.focus) return true;
      const target = document.getElementById(previous.focus);
      if (!target || !area.contains(target)) return false;
      target.focus({ preventScroll: true });
      return true;
    };
    const focusRestored = restoreFocus();
    // A mobile tab can render a loading surface before its scroll range and focus target exist.
    let restoring = actor.persona !== "admin" && !!previous &&
      (Math.abs(area.scrollTop - previous.top) > 1 || !focusRestored);
    const observer = restoring && previous ? new MutationObserver(() => {
      area.scrollTop = previous.top;
      if (Math.abs(area.scrollTop - previous.top) <= 1 && restoreFocus()) finishRestore();
    }) : null;
    function finishRestore() {
      restoring = false;
      observer?.disconnect();
    }
    observer?.observe(area, { childList: true, subtree: true });
    const save = () => {
      if (!restoring) positions.current.set(route, {
        top: area.scrollTop,
        focus: area.contains(document.activeElement) ? document.activeElement?.id || null : null,
      });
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
  }, [routePathname, search, active, commSection, actor.persona,onProfile,onNotifications,onPreferences,guardian,pathname,root]);

  const scrollHeader = guardian && !chatViewport;
  const header = <SchoolHeader locale={locale} brandHref={`${root}/home`} profileHref={profileHref} settingsHref={settingsHref} contextualBack={compactBack ? (onProfile||onPreferences||guardian&&onNotifications)?profileBack:invoiceBack??<MoreBackLink locale={locale} child={returnChild} schoolClass={returnClass} communication={commSection} guardianFallback={guardian&&active==="children"} compact/> : undefined}>{scopePicker}<NotificationLink locale={locale} returnTo={guardian?(onProfile||onNotifications||onPreferences?returnTo:profileReturn(locale,pathname+(search?"?"+search:""))):undefined}/></SchoolHeader>;
  return (
    <div ref={shell} className="school-shell" data-persona={actor.persona} data-reference-kinder={guardian&&pathname===`${root}/children`?"true":undefined} data-reference-root={guardian&&([`${root}/home`,`${root}/children`,`${root}/calendar`,`${root}/more`,`${root}/more/reports`,`${root}/more/finance-reports`,`${root}/more/invoices`].includes(pathname)||(active==="children"&&!chatViewport)||onProfile||onNotifications||onPreferences||(pathname===`${root}/messages`&&!threadScreen))?"true":undefined} data-reference-start={guardian&&pathname===`${root}/home`?"true":undefined} data-reference-inbox={guardian&&pathname===`${root}/messages`&&!threadScreen?"true":undefined} data-scroll-header={scrollHeader ? "true" : undefined} data-contextual-back={compactBack ? "true" : undefined} data-view={threadScreen?"thread":active==="messages"?"contact":active==="calendar"?"calendar":undefined}>
      <a className="skip-link" href="#school-content">{text.skip}</a>
      {!scrollHeader && header}
      <div className="school-body">
        <nav className="school-nav" aria-label={text.navigation} data-columns={visibleDestinations.length+(switchTo?1:0)}>
          {visibleDestinations.map((tab) => (
            <SchoolLink key={tab} href={tabs.current.get(tab) ?? `${root}/${tab}`} scroll={false}
              aria-current={(!onProfile||guardian)&&(switchTo==="admin"&&active==="more"?"home":active) === tab ? "page" : undefined}
              aria-describedby={tab==="messages"&&unreadMessages>0?"chat-nav-unread":undefined}
              aria-label={tab==="more"?moreLabel:tab==="messages"?(locale==="ar"?"التواصل":"Kontakt"):tab==="calendar"?(locale==="ar"?"التقويم":"Kalender"):locale==="de"&&tab==="attendance"?text[tab]:undefined}>
              {tab==="messages"?<span className="chat-nav-icon"><Icon name={tab}/>{unreadMessages>0&&<span className="chat-nav-count" aria-hidden="true">{unreadMessages>99?"99+":unreadMessages}</span>}</span> :tab==="more"&&guardian?<AccountIcon name="settings"/>:<Icon name={tab}/>}
              {locale === "de" && (tab === "attendance" || tab === "messages" || (tab==="more"&&guardian)) ? <>
                <span className="nav-label-mobile" aria-hidden="true">{tab === "attendance" ? "Anwes." : tab==="more"?"Einst.":"Kontakt"}</span>
                <span className="nav-label-desktop" aria-hidden="true">{tab==="messages"?"Kontakt":tab==="more"?moreLabel:text[tab]}</span>
              </> : <span>{tab==="more"?moreLabel:tab==="messages"?(locale==="ar"?"التواصل":"Kontakt"):tab==="calendar"?(locale==="ar"?"التقويم":"Kalender"):text[tab]}</span>}
            </SchoolLink>
          ))}
          {switchTo&&<button type="button" className="persona-nav-action" disabled={!workspaceReady||switching} onClick={()=>void switchWorkspace()}><Icon name="more"/><span>{switchTo==="admin"?(locale==="ar"?"الإدارة":"Admin"):(locale==="ar"?"المعلم":"Lehrer")}</span></button>}
          {switchError&&<span role="alert">{locale==="ar"?"تعذر تغيير الدور":"Rollenwechsel fehlgeschlagen"}</span>}
          {secondary && (
            <div className="school-secondary">
              {secondary.map(({ href, label }) => <SchoolLink key={href} href={href} scroll={false}>{label}</SchoolLink>)}
            </div>
          )}
        </nav>
        <span id="chat-nav-unread" className="chat-nav-screenreader">{unreadMessages>0?(locale==="ar"?`${unreadMessages} رسائل غير مقروءة`:`${unreadMessages} ungelesene Nachrichten`):""}</span>
        <main id="school-content" ref={main} className="school-content" tabIndex={-1}>
          {scrollHeader && header}
          {showBack && (onProfile||onPreferences||guardian&&onNotifications||invoiceBack?<div className={compactBack?"shell-context-back":undefined}>{(onProfile||onPreferences||guardian&&onNotifications)?profileBack:invoiceBack}</div>:<MoreBackLink locale={locale} child={returnChild} schoolClass={returnClass} communication={commSection} guardianFallback={guardian&&active==="children"} className={compactBack ? "shell-context-back" : undefined} />)}
          {selectedScope && <p className="scope-label"><bdi>{selectedScope.label}</bdi>{selectedScope.detail && <> · <bdi>{selectedScope.detail}</bdi></>}</p>}
          {preserveDraftLanguage&&<div className="draft-language-action"><AppSettingsSheet locale={locale} languageOnly/></div>}
          <ChatThreadCountsContext.Provider value={threadCounts}>{children}</ChatThreadCountsContext.Provider>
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
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    const restore = () => trigger.current?.focus();
    element.addEventListener("close", restore);
    return () => element.removeEventListener("close", restore);
  }, []);

  return (
    <>
      <button ref={trigger} type="button" className="plain-button" aria-haspopup="dialog" onClick={() => dialog.current?.showModal()}>
        {text.chooseScope}
      </button>
      <dialog className="scope-sheet" ref={dialog} aria-label={text.choose}>
        <div className="sheet-header">
          <h2>{text.choose}</h2>
          <form method="dialog"><button className="plain-button">{text.close}</button></form>
        </div>
        <ul className="group-list">
          {choices.map(({ id, label, detail }) => (
            <li key={id}>
              <button type="button" className="group-row" aria-pressed={id === selectedId}
                onClick={() => { select(id); dialog.current?.close(); }}>
                <bdi>{label}</bdi>
                {detail && <small><bdi>{detail}</bdi></small>}
              </button>
            </li>
          ))}
        </ul>
      </dialog>
    </>
  );
}

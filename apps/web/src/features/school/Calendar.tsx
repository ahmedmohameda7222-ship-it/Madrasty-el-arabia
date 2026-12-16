"use client";

import { ActiveTask } from "../../ui/ScreenMode";
import {guardHistoryExit} from "@/ui/history-exit";
import { NativeButton } from "../../ui/NativeControls";
import {NativeOverlay} from "../../ui/NativeOverlays";
import { NativeIconButton } from "@/ui/NativeControls";
import Link from "next/link";
import {useRouter} from "next/navigation";
import {useCalendarBrowse} from "@/ui/Shell";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type FormEvent, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent, type ReactNode, type RefObject } from "react";
import { z } from "zod";
import {
  dayExceptionSchema, daysSchema, schoolClassSchema, settingsSchema, yearChangeInput, yearInput, yearSchema,
  type Locale, type SchoolYear, type Settings,
} from "@madrasty/contracts";
import { ApiResponseError, requestApi } from "@/api/client";
import { useAdminCommand } from "@/api/commands";
import { dictionary, localizedError } from "@/i18n";
import { AsyncSurface } from "@/ui/AsyncSurface";
import {
  asExclusiveEnd, asInclusiveEnd, calendarDayState, calendarMonthCells,
  chooseCalendarYear, dateISO, directCalendarException, monthTeachingCount,
  schoolDateUTC, withinCalendarYear, yearTitle, type CalendarException,
} from "./calendar-model";
import styles from "./Calendar.module.css";

type SchoolClass = z.infer<typeof schoolClassSchema>;
type ModalName = "years" | "new" | "days" | "editPeriod" | "closeYear" | "activate" | "remove" | null;
type ReadRegion="settings"|"years"|"calendar";
type CalendarNavigation=EventTarget&{traverseTo:(key:string)=>{committed:Promise<unknown>;finished:Promise<unknown>}};
type CalendarHistoryEvent=Event&{navigationType?:string;destination?:{sameDocument?:boolean;key?:string}};

const lexicon = {
  de: {
    title: "Schuljahr und Kalender", eyebrow: "SCHULORGANISATION",
    intro: "Unterrichtstage, Ferien und Ausnahmen auf einen Blick. Änderungen direkt im Kalender vornehmen.",
    years: "Schuljahre", newYear: "Neues Schuljahr", selectedYear: "Ausgewähltes Schuljahr",
    active: "Aktiv", draft: "Entwurf", closed: "Abgeschlossen",
    weekdayCaption: "Reguläre Unterrichtstage", editWeekdays: "Reguläre Unterrichtstage",
    thisMonth: "Unterrichtstage diesen Monat", freeExceptions: "Unterrichtsfreie Ausnahmen", classes: "Klassen",
    today: "Heute", selectedDay: "AUSGEWÄHLTER TAG", school: "Ganze Schule", scope: "Gilt für",
    action: "Was soll an diesem Tag gelten?", teaching: "Unterricht findet statt", free: "Unterricht fällt aus",
    regular: "Regulärer Unterricht", noTeaching: "Regulär unterrichtsfrei", additional: "Zusätzlicher Unterricht",
    closedDay: "Unterrichtsfrei", scoped: "Klassenbezogene Ausnahme", reason: "Grund / Notiz",
    reasonPlaceholder: "Zum Beispiel: Schulferien oder zusätzlicher Unterricht",
    saveChange: "Änderung speichern", remove: "Ausnahme entfernen", savedExceptions: "Gespeicherte Ausnahmen an diesem Tag",
    upcoming: "Nächste Ausnahmen", edit: "Bearbeiten", changeNote: "Änderungen am Schulkalender können den Stundenplan und die Anwesenheit beeinflussen.",
    clickHint: "Klicken Sie auf ein Datum, um Unterrichtstage oder Ausnahmen zu ändern.",
    from: "Beginn des Schuljahres", to: "Letzter Tag des Schuljahres", cancel: "Abbrechen",
    save: "Speichern", continue: "Weiter", back: "Zurück", create: "Schuljahr erstellen",
    newIntro: "Zuerst Zeitraum festlegen, danach die regelmäßigen Unterrichtstage auswählen.",
    periodStep: "Schritt 1 von 2 · Zeitraum", daysStep: "Schritt 2 von 2 · Unterrichtstage",
    chooseDays: "Mindestens einen Unterrichtstag auswählen.", chooseReason: "Bitte einen Grund eingeben.",
    invalidDates: "Das Ende muss nach dem Beginn liegen.", outsideYear: "Dieses Datum liegt außerhalb des ausgewählten Schuljahres.",
    emptyYears: "Noch kein Schuljahr vorhanden.", noExceptions: "Keine Ausnahmen eingetragen.",
    removeConfirm: "Ausnahme wirklich entfernen?", removeBody: "Der Tag übernimmt danach wieder den regulären Wochenplan bzw. eine schulweite Ausnahme.",
    confirmRemove: "Ausnahme entfernen", closeYear: "Schuljahr abschließen", closeTitle: "Schuljahr abschließen?",
    closeInfo: "Ein abgeschlossenes Schuljahr kann nicht mehr bearbeitet werden. Bitte alle offenen Arbeiten vorher prüfen.",
    closeCheck: "Ich habe die Folgen geprüft und möchte das Schuljahr endgültig abschließen.",
    activate: "Schuljahr aktivieren", activateInfo: "Dieses Schuljahr als aktives Schuljahr verwenden?",
    activeExists: "Ein anderes Schuljahr ist bereits aktiv. Schließen Sie es zuerst ab.",
    editPeriod: "Zeitraum ändern", editPeriodInfo: "Eine Datumsänderung kann bestehende Klassen, Stundenpläne und Anwesenheit betreffen.",
    editDaysInfo: "Diese Tage gelten normalerweise jede Woche. Individuelle Ausnahmen bleiben erhalten.",
    readonly: "Dieses Schuljahr ist abgeschlossen und schreibgeschützt.",
    noConfig: "Die Schule muss zuerst eingerichtet werden, bevor Schuljahre verwaltet werden können.",
    classLink: "Klassen für das Schuljahr einrichten", dayAll: "Schule und Klassen",
    error: "Der Vorgang konnte nicht abgeschlossen werden.", retry: "Erneut versuchen",
    saved: "Änderung gespeichert.", created: "Schuljahr erstellt.", removed: "Ausnahme entfernt.",
    mon: ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"], weekdays: ["Montag", "Dienstag", "Mittwoch", "Donnerstag", "Freitag", "Samstag", "Sonntag"],
  },
  ar: {
    title: "السنة الدراسية والتقويم", eyebrow: "تنظيم المدرسة",
    intro: "كل أيام الدراسة والإجازات في مكان واحد. اضغط على أي يوم لتعديل حالته بسهولة.",
    years: "السنوات الدراسية", newYear: "سنة دراسية جديدة", selectedYear: "السنة الدراسية المختارة",
    active: "نشطة", draft: "مسودة", closed: "مغلقة",
    weekdayCaption: "أيام الدراسة الأسبوعية", editWeekdays: "تعديل أيام الدراسة",
    thisMonth: "أيام الدراسة هذا الشهر", freeExceptions: "استثناءات الإجازات", classes: "الفصول",
    today: "اليوم", selectedDay: "اليوم المحدد", school: "المدرسة كلها", scope: "ينطبق على",
    action: "ماذا سيحدث في هذا اليوم؟", teaching: "يوجد دراسة", free: "لا توجد دراسة",
    regular: "يوم دراسة عادي", noTeaching: "إجازة أسبوعية", additional: "يوم دراسة إضافي",
    closedDay: "إجازة", scoped: "استثناء لفصل معين", reason: "السبب / ملاحظة",
    reasonPlaceholder: "مثلاً: إجازة رسمية أو حصة تعويضية",
    saveChange: "حفظ التغيير", remove: "إزالة الاستثناء", savedExceptions: "الاستثناءات المحفوظة في هذا اليوم",
    upcoming: "الاستثناءات القادمة", edit: "تعديل", changeNote: "تغيير أيام الدراسة ممكن يؤثر على الجدول والحضور المسجل.",
    clickHint: "اضغط على أي تاريخ لتحديد يوم دراسة أو إجازة.",
    from: "بداية السنة الدراسية", to: "آخر يوم في السنة الدراسية", cancel: "إلغاء",
    save: "حفظ", continue: "التالي", back: "السابق", create: "إنشاء السنة الدراسية",
    newIntro: "حدد بداية ونهاية السنة أولًا، وبعدها اختار أيام الدراسة الأسبوعية.",
    periodStep: "الخطوة ١ من ٢ · الفترة", daysStep: "الخطوة ٢ من ٢ · أيام الدراسة",
    chooseDays: "اختار يوم دراسة واحد على الأقل.", chooseReason: "اكتب سبب الاستثناء.",
    invalidDates: "تاريخ النهاية لازم يكون بعد تاريخ البداية.", outsideYear: "هذا اليوم خارج السنة الدراسية المختارة.",
    emptyYears: "لا توجد سنة دراسية بعد.", noExceptions: "لا توجد استثناءات مسجلة.",
    removeConfirm: "هل تريد إلغاء الاستثناء؟", removeBody: "اليوم هيرجع لحالته في الجدول الأسبوعي، أو للاستثناء العام للمدرسة.",
    confirmRemove: "إزالة الاستثناء", closeYear: "إغلاق السنة الدراسية", closeTitle: "إغلاق السنة الدراسية؟",
    closeInfo: "لا يمكن تعديل السنة بعد إغلاقها. راجع أعمال السنة قبل التأكيد.",
    closeCheck: "راجعت النتائج وأوافق على إغلاق السنة نهائيًا.",
    activate: "تفعيل السنة الدراسية", activateInfo: "هل تريد تفعيل هذه السنة؟",
    activeExists: "توجد سنة نشطة بالفعل. أغلقها قبل تفعيل سنة أخرى.",
    editPeriod: "تعديل فترة السنة", editPeriodInfo: "تغيير التواريخ ممكن يؤثر على الفصول والجداول والحضور.",
    editDaysInfo: "هذه الأيام بتتكرر كل أسبوع، والاستثناءات المحفوظة بتفضل زي ما هي.",
    readonly: "هذه السنة مغلقة ولا يمكن تعديلها.",
    noConfig: "لازم تجهيز إعدادات المدرسة الأساسية الأول قبل إدارة السنوات الدراسية.",
    classLink: "تجهيز فصول السنة الدراسية", dayAll: "المدرسة والفصول",
    error: "تعذر إكمال العملية.", retry: "إعادة المحاولة",
    saved: "تم حفظ التغيير.", created: "تم إنشاء السنة الدراسية.", removed: "تم إزالة الاستثناء.",
    mon: ["إث", "ثل", "أر", "خم", "جم", "سب", "أح"], weekdays: ["الإثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت", "الأحد"],
  },
} as const;

function errorMessage(locale: Locale, error: unknown) {
  return error instanceof ApiResponseError ? localizedError(locale, error.messageKey)
    : dictionary(locale)["error.unavailable"];
}
function apiPath(path: string): `/${string}` { return path as `/${string}`; }
function schoolNow(timezone: string) {
  try {
    const parts = new Intl.DateTimeFormat("en-GB", {
      timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit",
    }).formatToParts(new Date());
    const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
    return get("year") + "-" + get("month") + "-" + get("day");
  } catch { return dateISO(new Date()); }
}
function formatDate(date: string, locale: Locale, options?: Intl.DateTimeFormatOptions) {
  return new Intl.DateTimeFormat(locale === "ar" ? "ar-EG" : "de-DE", {
    day: "numeric", month: "long", year: "numeric", ...(options ?? {}),
    timeZone: "UTC",
  }).format(schoolDateUTC(date));
}
function monthName(y: number, m: number, locale: Locale) {
  return new Intl.DateTimeFormat(locale === "ar" ? "ar-EG" : "de-DE", { month: "long", year: "numeric", timeZone: "UTC" })
    .format(new Date(Date.UTC(y, m - 1, 1, 12)));
}
function shiftMonth(y: number, m: number, diff: number) {
  const date = new Date(Date.UTC(y, m - 1 + diff, 1));
  return { y: date.getUTCFullYear(), m: date.getUTCMonth() + 1 };
}
function Icon({ name, size = 17 }: { name: "calendar" | "users" | "clock" | "edit" | "trash" | "info" | "check"; size?: number }) {
  const path = {
    calendar: <><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M7 3v4m10-4v4M3 10h18" /></>,
    users: <><circle cx="9" cy="8" r="3"/><path d="M3 20v-2c0-3 3-5 6-5s6 2 6 5v2"/><path d="M17 6a3 3 0 0 1 0 6M19 14c2 1 3 3 3 5"/></>,
    clock: <><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></>,
    edit: <><path d="M4 20h4l12-12-4-4L4 16v4Z"/><path d="m14 6 4 4"/></>,
    trash: <><path d="M4 7h16M9 7V4h6v3M7 7l1 13h8l1-13M10 11v6m4-6v6"/></>,
    info: <><circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-8v.5"/></>,
    check: <path d="m4 12 5 5L20 6"/>,
  };
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none"
    stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"
    aria-hidden="true">{path[name]}</svg>;
}
function Notice({ error, success, id }: { error: string; success: string; id?: string }) {
  if (!error && !success) return null;
  return <p id={id} role={error ? "alert" : "status"} className={error ? styles.noticeError : styles.noticeGood}>
    {error || success}
  </p>;
}
function Modal({ locale, title, sub, children, close, busy, trigger, removal = false, selection = false, wizard = false }: { locale: Locale; title: string; sub?: string; children: ReactNode; close: () => void; busy: boolean; trigger: RefObject<HTMLElement | null>; removal?: boolean; selection?: boolean; wizard?:boolean }) {
  const dismiss = () => { if (!busy) close(); };
  return <NativeOverlay open onDismiss={dismiss} trigger={trigger} focusSelected={selection} restoreFallback shouldRestoreFocus={()=>!document.querySelector("dialog:modal")} dismissOutside={!wizard} sheet={selection?{blocked:busy}:undefined} className={selection?"scope-sheet app-settings-sheet":wizard?`${styles.modal} ${styles.wizard}`:removal ? styles.modal + " " + styles.removeConfirmation : styles.modal} aria-label={title}>
      <div className={styles.modalHeader}><div><h2>{title}</h2>{sub && <p>{sub}</p>}</div>
        <NativeIconButton className={styles.iconButton} data-sheet-close={selection||undefined} aria-keyshortcuts={selection?"ArrowUp ArrowDown":undefined} disabled={busy} onClick={dismiss} aria-label={dictionary(locale).close}>×</NativeIconButton>
      </div>
      {children}
  </NativeOverlay>;
}
function WeekSelector({ locale, selected, change, disabled, invalid }: { locale: Locale; selected: number[]; disabled?: boolean; invalid?: boolean; change: (value: number[]) => void }) {
  return <div id="calendar-weekdays" className={styles.weekSelector} role="group" aria-invalid={invalid} aria-describedby={invalid?"calendar-modal-notice":undefined} aria-label={lexicon[locale].weekdayCaption}>
    {lexicon[locale].mon.map((label, i) => {
      const day = i + 1, active = selected.includes(day);
      return <button type="button" key={day} className={active ? styles.weekActive : styles.weekIdle}
        disabled={disabled} aria-pressed={active} aria-label={lexicon[locale].weekdays[i]} title={lexicon[locale].weekdays[i]} onClick={() => change(active ? selected.filter((d) => d !== day) : [...selected, day].sort())}>
        {label}{active && <span aria-hidden="true">✓</span>}
      </button>;
    })}
  </div>;
}

function CalendarReadRetry({locale,region,problem,busy,retry}:{locale:Locale;region:ReadRegion;problem:unknown;busy:boolean;retry:()=>void}){
  return <div className={styles.card} data-async-state="error">
    <p role="alert">{errorMessage(locale,problem)}</p>
    <NativeButton id={`calendar-read-retry-${region}`} className={styles.secondary} busy={busy} busyLabel={dictionary(locale).loading} onClick={retry}>{lexicon[locale].retry}</NativeButton>
  </div>;
}

export function SchoolCalendar({ locale }: { locale: Locale }) {
  const t = lexicon[locale], command = useAdminCommand(),router=useRouter();
  const browse=useCalendarBrowse();
  const [initialBrowse]=useState(()=>browse?.peek());
  const resumeBrowse=useRef(initialBrowse);
  const dayDigits = new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "de-DE", {useGrouping:false});
  const calendarSavingLabel=locale==="ar"?"جارٍ الحفظ":"Wird gespeichert";
  const [settings, setSettings] = useState<Settings | null>();
  const [years, setYears] = useState<SchoolYear[]>();
  const [settingsError, setSettingsError] = useState<unknown>();
  const [yearsError, setYearsError] = useState<unknown>();
  const [settingsRetry, setSettingsRetry] = useState(0);
  const [yearsRetry, setYearsRetry] = useState(0);
  const [yearId, setYearId] = useState(initialBrowse?.yearId??"");
  const [retryRegion,setRetryRegion]=useState<ReadRegion>();
  const retryFocus=useRef<ReadRegion|undefined>(undefined);
  function retryRead(region:ReadRegion){
    if(retryRegion)return;
    retryFocus.current=region;
    setRetryRegion(region);
    if(region==="settings")setSettingsRetry(n=>n+1);
    else if(region==="years")setYearsRetry(n=>n+1);
    else setCalendarRetry(n=>n+1);
  }
  const [loadedRows, setRows] = useState<CalendarException[]>();
  const [loadedClasses, setClasses] = useState<SchoolClass[]>([]);
  const [loadedYearId, setLoadedYearId] = useState<string>();
  const [calendarFailure, setCalendarFailure] = useState<{yearId:string;cause:unknown}>();
  const [calendarRetry, setCalendarRetry] = useState(0);
  const [view, setView] = useState({ y: 2026, m: 11 });
  const [selectedDate, setSelectedDate] = useState("");
  const [scope, setScope] = useState("");
  const [draftTeaching, setDraftTeaching] = useState(false);
  const [draftReason, setDraftReason] = useState("");
  const [dayEditorTouched,setDayEditorTouched]=useState(false);
  const dayActionTouch=useRef<{button:HTMLButtonElement|null;time:number;id:number}|null>(null);
  function captureDayActionTouch(event:ReactPointerEvent<HTMLFormElement>) {
    if(event.pointerType!=="touch"||!event.isPrimary){
      dayActionTouch.current=null;
      return;
    }
    const hit=event.currentTarget.ownerDocument.elementFromPoint(event.clientX,event.clientY);
    const button=hit?.closest<HTMLButtonElement>("button[data-calendar-day-write]");
    dayActionTouch.current={button:button?.form===event.currentTarget?button:null,time:performance.now(),id:event.pointerId};
  }
  function captureDayActionEnd(event:ReactPointerEvent<HTMLFormElement>) {
    const current=dayActionTouch.current;
    if(current?.id===event.pointerId)current.time=performance.now();
  }
  function guardDayActionClick(event:ReactMouseEvent<HTMLFormElement>) {
    const start=dayActionTouch.current;
    dayActionTouch.current=null;
    // Touch adjustment can synthesize a click on Save or Remove from their
    // neutral gap. Preserve the actual hit, along with mouse and AT/keyboard.
    if(!start||event.detail===0||performance.now()-start.time>1000)return;
    const target=event.target;
    const action=target instanceof Element?target.closest("button[data-calendar-day-write]"):null;
    if(action&&action!==start.button){
      event.preventDefault();
      event.stopPropagation();
    }
  }
  const [modal, setModal] = useState<ModalName>(null);
  const modalOpener = useRef<HTMLElement|null>(null);
  const [dialogBusy, setDialogBusy] = useState(false);
  const [modalDirty, setModalDirty] = useState(false);
  const [discardPrompt, setDiscardPrompt] = useState(false);
  const discardReturnFocus = useRef<HTMLElement | null>(null);
  const discardAccepted=useRef(false);
  const [dayExit,setDayExit]=useState<{run:()=>void;leave:boolean}>();
  const dayExitOrigin=useRef<HTMLElement|null>(null);
  const dayExitAccepted=useRef(false);
  const detachDirtyExit=useRef<(()=>void)|null>(null);
  const [submitBusy, setSubmitBusy] = useState(false);
  const mutationPending = useRef(false);
  const [pendingExit, setPendingExit] = useState(false);
  const [error, setError] = useState("");
  // An authorized write can finish after the presentation language changes.
  // Keep the outcome, and render its existing label in the current locale.
  const [success, setSuccess] = useState<""|"saved"|"removed">("");
  const [yearReceipt,setYearReceipt]=useState<{id:string;kind:"saved"|"created"}>();
  const [modalError, setModalError] = useState("");
  const [yearStart, setYearStart] = useState("2027-09-01");
  const [yearEnd, setYearEnd] = useState("2028-06-30");
  const [weekdays, setWeekdays] = useState<number[]>([1, 2, 5, 6]);
  const [yearStep, setYearStep] = useState(1);
  const [closeConfirmed, setCloseConfirmed] = useState(false);
  const today = schoolNow(settings?.timezone ?? "Europe/Berlin");
  const chosen = years?.find(y => y.id === yearId) ?? chooseCalendarYear(years ?? [], today);
  const chosenId = chosen?.id;
  const rows = loadedYearId===chosenId ? loadedRows : undefined;
  const classes = loadedYearId===chosenId ? loadedClasses : [];
  const calendarError = calendarFailure?.yearId===chosenId ? calendarFailure?.cause : undefined;
  useEffect(() => { setModalDirty(false); setDiscardPrompt(false); discardReturnFocus.current = null; }, [modal]);
  useLayoutEffect(()=>{
    if(modal!=="new")return;
    const field=document.getElementById(yearStep===1?"calendar-year-start":"calendar-weekdays");
    (yearStep===1?field:field?.querySelector<HTMLElement>("button"))?.focus({preventScroll:true});
  },[modal,yearStep]);
  useEffect(()=>{
    // Calendar task mode hides tabs, but the normal shell Back remains an
    // anchor. Prevent its real activation while a school write is in flight.
    const unload=(event:BeforeUnloadEvent)=>{
      if(!mutationPending.current)return;
      event.preventDefault();event.returnValue="";
    };
    const link=(event:MouseEvent)=>{
      if(!mutationPending.current||event.defaultPrevented||event.button!==0||event.metaKey||event.ctrlKey||
        event.shiftKey||event.altKey||!(event.target instanceof Element))return;
      const anchor=event.target.closest<HTMLAnchorElement>("a[href]");
      if(!anchor||anchor.target&&anchor.target!=="_self"||anchor.hasAttribute("download")||
        anchor.getAttribute("href")?.startsWith("#")||new URL(anchor.href).origin!==window.location.origin)return;
      event.preventDefault();event.stopPropagation();
      setPendingExit(true);
    };
    window.addEventListener("beforeunload",unload);
    document.addEventListener("click",link,true);
    return ()=>{window.removeEventListener("beforeunload",unload);document.removeEventListener("click",link,true);};
  },[]);
  useEffect(()=>{
    if(!submitBusy&&!dialogBusy)return;
    return guardHistoryExit((window as Window&{navigation?:EventTarget}).navigation,()=>setPendingExit(true));
  },[submitBusy,dialogBusy]);
  function dismissModal() {
    if (dialogBusy) return;
    if(discardPrompt){keepModalDraft();return;}
    if (modalDirty) {
      if (!discardPrompt) {
        const current = document.activeElement;
        discardReturnFocus.current = current instanceof HTMLElement && current.closest("dialog[open]") ? current : null;
        discardAccepted.current=false;
      }
      setDiscardPrompt(true);
    } else setModal(null);
  }
  function keepModalDraft() {setDiscardPrompt(false);}
  const discardLabel=locale==="ar"?"تجاهل التعديلات غير المحفوظة؟":"Nicht gespeicherte Änderungen verwerfen?";
  const discardAction=locale==="ar"?"تجاهل التعديلات":"Änderungen verwerfen";
  const discardNotice = <NativeOverlay open={discardPrompt} trigger={discardReturnFocus} onDismiss={keepModalDraft}
    shouldRestoreFocus={()=>!discardAccepted.current} className={styles.modal} aria-label={discardLabel}>
    <h2>{discardLabel}</h2>
    <p>{locale==="ar"?"لم تُحفَظ التعديلات بعد.":"Die Änderungen sind noch nicht gespeichert."}</p>
    <div className={styles.modalActions}>
      <button className={styles.secondary} autoFocus type="button" onClick={keepModalDraft}>{t.back}</button>
      <NativeButton variant="destructive" className={styles.dangerButton} onClick={()=>{discardAccepted.current=true;setModal(null);}}>{discardAction}</NativeButton>
    </div>
  </NativeOverlay>;

  useEffect(() => {
    const controller = new AbortController();
    requestApi("/school/settings", settingsSchema.nullable(), { signal: controller.signal })
      .then(({ data }) => { if (!controller.signal.aborted) {setSettings(data);setSettingsError(undefined);} })
      .catch((cause) => { if (!controller.signal.aborted) setSettingsError(cause); })
      .finally(()=>{if(!controller.signal.aborted)setRetryRegion(current=>current==="settings"?undefined:current);});
    return () => controller.abort();
  }, [settingsRetry]);
  useEffect(() => {
    if (!settings) return;
    const controller = new AbortController();
    requestApi("/school/years", yearSchema.array(), { signal: controller.signal })
      .then(({ data }) => { if (!controller.signal.aborted) {setYears(data);setYearsError(undefined);} })
      .catch((cause) => { if (!controller.signal.aborted) setYearsError(cause); })
      .finally(()=>{if(!controller.signal.aborted)setRetryRegion(current=>current==="years"?undefined:current);});
    return () => controller.abort();
  }, [settings, yearsRetry]);
  useEffect(() => {
    if (!chosenId) return;
    const controller = new AbortController();
    setRows(undefined); setCalendarFailure(current=>current?.yearId===chosenId?current:undefined); setClasses([]); setLoadedYearId(undefined);
    Promise.all([
      requestApi(apiPath("/school/years/" + chosenId + "/days"), daysSchema, { signal: controller.signal }),
      requestApi(apiPath("/school/classes?yearId=" + chosenId + "&limit=100"), schoolClassSchema.array(), { signal: controller.signal }),
    ]).then(([days, schoolClasses]) => {
      if (!controller.signal.aborted) { setLoadedYearId(chosenId); setRows(days.data); setClasses(schoolClasses.data); setCalendarFailure(undefined); }
    }).catch((cause) => { if (!controller.signal.aborted) setCalendarFailure({yearId:chosenId,cause}); })
      .finally(()=>{if(!controller.signal.aborted)setRetryRegion(current=>current==="calendar"?undefined:current);});
    return () => controller.abort();
  }, [chosenId, calendarRetry]);
  useLayoutEffect(() => {
    if (!chosenId || !chosen) return;
    const saved=resumeBrowse.current;
    resumeBrowse.current=undefined;
    const valid=saved?.yearId===chosenId&&withinCalendarYear(saved.date,chosen);
    const date=valid?saved.date:withinCalendarYear(today,chosen)?today:chosen.startsOn;
    setView(valid?saved.view:{y:Number(date.slice(0,4)),m:Number(date.slice(5,7))});
    setSelectedDate(date);
    setScope(valid?saved.scope:"");
    // Fresh selections still reset to a concrete day; only a valid clean return resumes.
  }, [chosenId]); // eslint-disable-line react-hooks/exhaustive-deps
  useLayoutEffect(()=>{
    if(rows&&scope&&!classes.some(item=>item.id===scope))setScope("");
  },[rows,classes,scope]);
  useLayoutEffect(()=>{
    if(settingsError||yearsError||calendarError||dayEditorTouched||modalDirty||submitBusy||dialogBusy||settings===null||years?.length===0){browse?.forget();return;}
    if(!chosen||!chosenId||!rows||!withinCalendarYear(selectedDate,chosen)||scope&&!classes.some(item=>item.id===scope))return;
    browse?.remember({yearId:chosenId,view,date:selectedDate,scope});
  },[browse,settings,years,settingsError,yearsError,calendarError,dayEditorTouched,modalDirty,submitBusy,dialogBusy,chosen,chosenId,rows,view,selectedDate,scope,classes]);

  const direct = rows && selectedDate ? directCalendarException(selectedDate, rows, scope) : undefined;
  const selectedState = chosen && selectedDate ? calendarDayState(selectedDate, chosen, rows ?? [], scope) : undefined;
  const dayExceptions = rows?.filter(e => e.schoolDate === selectedDate) ?? [];
  const scopeClass=scope?classes.find(c=>c.id===scope):undefined;
  useEffect(() => {
    if (!selectedState) return;
    setDraftTeaching(selectedState.teaching);
    setDraftReason(direct?.reason ?? "");
    setDayEditorTouched(false);
  }, [selectedDate, scope, direct?.id, direct?.revision, selectedState?.teaching]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    setError(""); setSuccess("");
  }, [selectedDate, scope]);

  function chooseYear(year: SchoolYear) {
    resumeBrowse.current=undefined;
    setRetryRegion(undefined);
    setYearId(year.id); setModal(null); setModalError(""); setError(""); setSuccess(""); setYearReceipt(undefined);
    const date = withinCalendarYear(today, year) ? today : year.startsOn;
    setView({ y: Number(date.slice(0, 4)), m: Number(date.slice(5, 7)) });
    setSelectedDate(date); setScope("");
  }
  function pickDay(date: string) { if (mutationPending.current) return; setSelectedDate(date); setError(""); setSuccess(""); }
  function requestDayChange(run:()=>void,leave=false,origin?:HTMLElement){
    if(mutationPending.current)return;
    if(dayEditorTouched){
      const focused=document.activeElement;
      dayExitOrigin.current=focused instanceof HTMLElement&&focused!==document.body?focused:origin??null;
      dayExitAccepted.current=false;
      setDayExit(current=>current??{run,leave});
    }else if(modalDirty&&leave){
      const focused=document.activeElement;
      dayExitOrigin.current=focused instanceof HTMLElement?focused:origin??null;
      dayExitAccepted.current=false;
      setDayExit(current=>current??{run,leave});
    }else run();
  }
  function cancelDayExit(){setDayExit(undefined);}
  function confirmDayExit(){
    if(!dayExit||mutationPending.current)return;
    if(dayExit.leave)detachDirtyExit.current?.();
    dayExitAccepted.current=true;
    setDayExit(undefined);
    setDayEditorTouched(false);setDraftTeaching(selectedState?.teaching??false);setDraftReason(direct?.reason??"");
    setError("");setSuccess("");
    if(dayExit.leave){setModalDirty(false);setModal(null);browse?.forget();}
    dayExit.run();
  }
  useLayoutEffect(()=>{
    if(!dayEditorTouched&&!modalDirty)return;
    const unload=(event:BeforeUnloadEvent)=>{event.preventDefault();event.returnValue="";};
    const link=(event:MouseEvent)=>{
      if(mutationPending.current||event.defaultPrevented||event.button!==0||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey||!(event.target instanceof Element))return;
      const anchor=event.target.closest<HTMLAnchorElement>("a[href]");
      if(!anchor||anchor.target&&anchor.target!=="_self"||anchor.hasAttribute("download")||anchor.getAttribute("href")?.startsWith("#"))return;
      const target=new URL(anchor.href);
      if(target.origin!==window.location.origin||target.href===window.location.href)return;
      event.preventDefault();event.stopPropagation();
      const href=target.pathname+target.search+target.hash;
      requestDayChange(()=>{if(anchor.classList.contains("more-back-link"))router.replace(href);else router.push(href);},true,anchor);
    };
    const navigation=(window as Window&{navigation?:CalendarNavigation}).navigation;
    const traverse=(event:Event)=>{
      const {navigationType,destination}=event as CalendarHistoryEvent;
      if(mutationPending.current||!navigation||!event.cancelable||navigationType!=="traverse"||!destination?.sameDocument||!destination.key)return;
      const key=destination.key;event.preventDefault();
      requestDayChange(()=>{const {committed,finished}=navigation.traverseTo(key);void Promise.all([committed,finished]).catch(()=>{});},true);
    };
    navigation?.addEventListener("navigate",traverse);
    window.addEventListener("beforeunload",unload);
    document.addEventListener("click",link,true);
    const detach=()=>{navigation?.removeEventListener("navigate",traverse);window.removeEventListener("beforeunload",unload);document.removeEventListener("click",link,true);};
    detachDirtyExit.current=detach;
    return ()=>{detach();detachDirtyExit.current=null;};
  },[dayEditorTouched,modalDirty,router]); // handlers capture only the current dirty policy and navigation intent
  function saveYear(year: SchoolYear) {
    setYears(current => [year, ...(current ?? []).filter(entry => entry.id !== year.id)]
      .sort((a, b) => b.startsOn.localeCompare(a.startsOn)));
    if(year.id!==chosenId)chooseYear(year);
    else {
      setModal(null);setModalError("");
      if(!withinCalendarYear(selectedDate,year)){
        const date=withinCalendarYear(today,year)?today:year.startsOn;
        setSelectedDate(date);setView({y:Number(date.slice(0,4)),m:Number(date.slice(5,7))});
      }
    }
  }
  async function execute(action: () => Promise<void>, dialog = false) {
    if(mutationPending.current)return;
    mutationPending.current=true;
    setError(""); setSuccess(""); setModalError("");
    if (dialog) setDialogBusy(true); else setSubmitBusy(true);
    try { await action(); if (!dialog) {setSuccess("saved");setDayEditorTouched(false);} }
    catch (cause) {
      if (cause instanceof ApiResponseError && [401,403].includes(cause.status)) {
        setSettingsError(cause);setModal(null);setRows(undefined);setClasses([]);setLoadedYearId(undefined);
        setDraftReason("");setDayEditorTouched(false);
      } else if (dialog) setModalError(errorMessage(locale, cause)); else setError(errorMessage(locale, cause));
    }
    finally {
      mutationPending.current=false;setPendingExit(false);
      if (dialog) setDialogBusy(false); else setSubmitBusy(false);
    }
  }

  async function saveDay(event: FormEvent) {
    event.preventDefault();
    if (!chosen || !selectedDate || !selectedState?.valid || chosen.state === "closed" || !rows) return;
    if (!draftReason.trim()) { setError(t.chooseReason); document.getElementById("calendar-day-reason")?.focus(); return; }
    await execute(async () => {
      const saved = await command(apiPath("/school/years/" + chosen.id + "/days/" + selectedDate), "PUT", {
        classId: scope || null, revision: direct?.revision ?? 0, teaching: draftTeaching, reason: draftReason.trim(),
      }, dayExceptionSchema);
      setRows(current => [...(current ?? []).filter(entry => entry.id !== saved.id), saved]
        .sort((a, b) => a.schoolDate.localeCompare(b.schoolDate)));
    });
  }
  function removeDay() {
    if (!chosen || !direct || !selectedDate) return;
    void execute(async () => {
      await command(apiPath("/school/years/" + chosen.id + "/days/" + selectedDate), "DELETE", {
        classId: scope || null, revision: direct.revision,
      }, z.object({ id: z.uuid(), deleted: z.literal(true) }));
      setRows(current => (current ?? []).filter(entry => entry.id !== direct.id));
      setModal(null); setSuccess("removed");
    }, true);
  }
  function showNewYear() {requestDayChange(()=>openNewYear());}
  function openNewYear() {
    if (chosen) {
      const next = Number(chosen.startsOn.slice(0, 4)) + 1;
      setYearStart(next + chosen.startsOn.slice(4));
      setYearEnd((next + 1) + asInclusiveEnd(chosen.endsExclusive).slice(4));
      setWeekdays([...chosen.teachingWeekdays]);
    } else {
      setYearStart(today.slice(0, 4) + "-09-01");
      setYearEnd((Number(today.slice(0, 4)) + 1) + "-06-30");
      setWeekdays([1, 2, 5, 6]);
    }
    setYearStep(1); setModalError(""); setModal("new");
  }
  function invalidYearDates() {
    setModalError(t.invalidDates);
    document.getElementById(!yearStart?"calendar-year-start":"calendar-year-end")?.focus();
  }
  function invalidWeekdays() {
    setModalError(t.chooseDays);
    document.getElementById("calendar-weekdays")?.querySelector<HTMLButtonElement>("button")?.focus();
  }
  async function createNewYear() {
    if (!yearStart || !yearEnd || yearEnd <= yearStart) { invalidYearDates(); return; }
    const payload = { startsOn: yearStart, endsExclusive: asExclusiveEnd(yearEnd), teachingWeekdays: weekdays, state: "draft" as const };
    if (!yearInput.safeParse(payload).success) { invalidYearDates(); return; }
    setYearReceipt(undefined);
    await execute(async () => {
      const saved = await command("/school/years", "POST", payload, yearSchema);
      saveYear(saved); setYearReceipt({id:saved.id,kind:"created"});
    }, true);
  }
  async function updateYear(changes: Partial<Pick<SchoolYear, "startsOn" | "endsExclusive" | "teachingWeekdays" | "state">>) {
    if (!chosen || chosen.state === "closed") return;
    if (changes.endsExclusive !== undefined && (!yearEnd || yearEnd <= yearStart)) { invalidYearDates(); return; }
    const payload = { startsOn: changes.startsOn ?? chosen.startsOn, endsExclusive: changes.endsExclusive ?? chosen.endsExclusive,
      teachingWeekdays: changes.teachingWeekdays ?? chosen.teachingWeekdays, state: changes.state ?? chosen.state,
      revision: chosen.revision };
    if (!yearChangeInput.safeParse(payload).success) { invalidYearDates(); return; }
    setYearReceipt(undefined);
    await execute(async () => {
      const saved = await command(apiPath("/school/years/" + chosen.id), "PATCH", payload, yearSchema);
      saveYear(saved); setYearReceipt({id:saved.id,kind:"saved"});
    }, true);
  }
  const isEditable = chosen?.state !== "closed";
  const monthDays = useMemo(() => calendarMonthCells(view.y, view.m), [view.y, view.m]);
  const teachingDays = chosen && rows ? monthTeachingCount(view.y, view.m, chosen, rows, scope) : 0;
  const monthPrefix = view.y + "-" + String(view.m).padStart(2, "0");
  const monthOff = rows?.filter(entry => entry.schoolDate.startsWith(monthPrefix) && !entry.teaching).length ?? 0;
  const upcoming = [...(rows ?? [])].filter(entry => entry.schoolDate >= today)
    .sort((a, b) => a.schoolDate.localeCompare(b.schoolDate)).slice(0, 5);

  const forbidden = [settingsError,yearsError,calendarError].some(cause => cause instanceof ApiResponseError && [401, 403].includes(cause.status));
  useLayoutEffect(()=>{
    const region=retryFocus.current;
    if(!region||retryRegion)return;
    if(forbidden){retryFocus.current=undefined;return;}
    if(!settingsError&&!yearsError&&settings!==null&&(!years||chosen&&!rows&&!calendarError))return;
    const active=document.activeElement;
    retryFocus.current=undefined;
    if(active!==document.body&&active instanceof HTMLElement&&active.isConnected&&!active.id.startsWith("calendar-read-retry-"))return;
    const failure=settingsError?"settings":yearsError?"years":calendarError?"calendar":undefined;
    const target=document.getElementById(failure?`calendar-read-retry-${failure}`:region==="calendar"?"calendar-month-heading":"calendar-heading");
    target?.focus({preventScroll:true});
  },[retryRegion,forbidden,settingsError,yearsError,calendarError,settings,years,chosen,rows]);
  if (forbidden) return <AsyncSurface locale={locale} state={{ kind: "forbidden" }} />;
  if (settingsError) return <div className={styles.root} dir={locale==="ar"?"rtl":"ltr"}><h1 id="calendar-heading" tabIndex={-1}>{t.title}</h1><CalendarReadRetry locale={locale} region="settings" problem={settingsError} busy={retryRegion==="settings"} retry={()=>retryRead("settings")}/></div>;
  if (settings === undefined) return <AsyncSurface locale={locale} state={{ kind: "initialLoading", shape: "month" }} />;
  if (!settings) return <div className={styles.root} data-calendar-ready="true" dir={locale==="ar"?"rtl":"ltr"}><h1 id="calendar-heading" tabIndex={-1}>{t.title}</h1><p role="status">{t.noConfig}</p></div>;
  if (yearsError) return <div className={styles.root} dir={locale==="ar"?"rtl":"ltr"}><h1 id="calendar-heading" tabIndex={-1}>{t.title}</h1><CalendarReadRetry locale={locale} region="years" problem={yearsError} busy={retryRegion==="years"} retry={()=>retryRead("years")}/></div>;
  if (!years) return <AsyncSurface locale={locale} state={{ kind: "initialLoading", shape: "month" }} />;

  return <div className={styles.root} data-calendar-ready={!chosen||!!rows||undefined} dir={locale === "ar" ? "rtl" : "ltr"} onClickCapture={event=>{
    if(modal||dayExit||!(event.target instanceof Element))return;
    const control=event.target.closest<HTMLElement>("button, a, summary");
    if(control)modalOpener.current=control;
  }}>
    {((modal!==null&&modal!=="years")||submitBusy||dayEditorTouched||!!dayExit)&&<ActiveTask/>}
    <NativeOverlay open={!!dayExit} trigger={dayExitOrigin} onDismiss={cancelDayExit} shouldRestoreFocus={()=>!dayExitAccepted.current} restoreFallback className={styles.modal} aria-label={discardLabel}>
      <h2>{discardLabel}</h2>
      <p>{locale==="ar"?"لم تُحفَظ التعديلات بعد.":"Die Änderungen sind noch nicht gespeichert."}</p>
      <div className={styles.modalActions}>
        <button className={styles.secondary} autoFocus type="button" onClick={cancelDayExit}>{t.cancel}</button>
        <NativeButton variant="destructive" className={styles.dangerButton} onClick={confirmDayExit}>{discardAction}</NativeButton>
      </div>
    </NativeOverlay>
    {pendingExit&&<p role="status" className={styles.warning}>{locale==="ar"
      ?"انتظر حتى يكتمل حفظ تعديل التقويم قبل المغادرة."
      :"Warte, bis die Kalenderänderung gespeichert ist, bevor du die Seite verlässt."}</p>}
    <div className={styles.head}>
      <div className={styles.headline}><div className={styles.eyebrow}>{locale==="de"
        ? <>{t.eyebrow.slice(0,5)}<wbr/>{t.eyebrow.slice(5)}</>
        : t.eyebrow}</div>
        <h1 id="calendar-heading" tabIndex={-1}>{t.title}</h1><p>{t.intro}</p></div>
      <div className={styles.headActions}>
        <button id="calendar-years" className={styles.secondary} type="button" disabled={submitBusy||!!retryRegion} onClick={() => requestDayChange(()=>{ setModalError(""); setModal("years"); })}>
          {t.years} <span aria-hidden="true">⌄</span></button>
        <button id="calendar-new-year" className={styles.primary} type="button" disabled={submitBusy} onClick={showNewYear}><span aria-hidden="true">＋</span>{t.newYear}</button>
      </div>
    </div>

    {!chosen ? <section className={styles.card}><p>{t.emptyYears}</p>
      <button className={styles.primary} type="button" disabled={submitBusy} onClick={showNewYear}>＋ {t.newYear}</button></section>
      : <>
        <section className={styles.summary} aria-label={t.selectedYear}>
          <div className={styles.yearCard}>
            <p className={styles.smallLabel}>{t.selectedYear}</p>
            <h2>{yearTitle(chosen)} <span className={styles["tag" + chosen.state]}>{t[chosen.state]}</span></h2>
            <p className={styles.yearRange}>{formatDate(chosen.startsOn, locale)} – {formatDate(asInclusiveEnd(chosen.endsExclusive), locale)}</p>
            <div className={styles.yearFooter}><span>{t.weekdayCaption}: <strong>{chosen.teachingWeekdays.map(i => t.mon[i - 1]).join(" · ")}</strong></span>
              {isEditable && <button id="calendar-edit-weekdays" type="button" className={styles.textAction} disabled={submitBusy||!!retryRegion} onClick={() => requestDayChange(()=>{
                setWeekdays([...chosen.teachingWeekdays]); setModal("days"); setModalError("");
              })}><Icon name="edit" size={14}/>{t.editWeekdays}</button>}
            </div>
            {yearReceipt&&yearReceipt.id===chosen.id&&<Notice id="calendar-year-receipt" error="" success={t[yearReceipt.kind]}/>}
          </div>
          <div className={styles.statCard}><span className={styles.iconGreen}><Icon name="calendar"/></span>
            <strong>{rows ? teachingDays : "—"}</strong><span>{t.thisMonth}</span></div>
          <div className={styles.statCard}><span className={styles.iconRed}><Icon name="clock"/></span>
            <strong>{rows ? monthOff : "—"}</strong><span>{t.freeExceptions}</span></div>
          <div className={styles.statCard}><span className={styles.iconGreen}><Icon name="users"/></span>
            <strong>{rows ? classes.length : "—"}</strong><span>{t.classes}</span></div>
        </section>

        {calendarError ? <CalendarReadRetry locale={locale} region="calendar" problem={calendarError} busy={retryRegion==="calendar"} retry={()=>retryRead("calendar")}/>
          : rows === undefined ? <AsyncSurface locale={locale} state={{ kind: "initialLoading", shape: "month" }} />
          : <div className={styles.columns}>
            <section className={styles.calendarCard} aria-label={t.title}>
              <div className={styles.monthHead}>
                <div><h2 id="calendar-month-heading" tabIndex={-1}>{monthName(view.y, view.m, locale)}</h2>
                  <p>{yearTitle(chosen)} · {t.weekdayCaption}: {chosen.teachingWeekdays.map(i => t.mon[i - 1]).join(", ")}</p></div>
                <div className={styles.monthActions}>
                  <button id="calendar-today" className={styles.smallButton} disabled={submitBusy} onClick={() => requestDayChange(()=>{
                    const day = withinCalendarYear(today, chosen) ? today : chosen.startsOn;
                    setView({ y: Number(day.slice(0, 4)), m: Number(day.slice(5, 7)) }); pickDay(day);
                  })}>{t.today}</button>
                  <NativeIconButton id="calendar-previous-month" className={styles.arrowButton} aria-label={locale === "de" ? "Vorheriger Monat" : "الشهر السابق"}
                    disabled={submitBusy} onClick={() => setView(v => shiftMonth(v.y, v.m, -1))}>{locale==="ar"?"›":"‹"}</NativeIconButton>
                  <NativeIconButton id="calendar-next-month" className={styles.arrowButton} aria-label={locale === "de" ? "Nächster Monat" : "الشهر التالي"}
                    disabled={submitBusy} onClick={() => setView(v => shiftMonth(v.y, v.m, 1))}>{locale==="ar"?"‹":"›"}</NativeIconButton>
                </div>
              </div>
              <label className={styles.calendarDateFallback}>{t.selectedDay}
                <input id="calendar-date-picker" className={styles.field} type="date" dir="ltr" min={chosen.startsOn} max={asInclusiveEnd(chosen.endsExclusive)} value={selectedDate} disabled={submitBusy}
                  onChange={event => {
                    const value = event.target.value;
                    if (!value || !withinCalendarYear(value, chosen)) return;
                    requestDayChange(()=>{setView({ y: Number(value.slice(0, 4)), m: Number(value.slice(5, 7)) });pickDay(value);});
                  }}/>
              </label>
              <div className={styles.weekHead}>{t.mon.map((label, index) => <span key={index}>{label}</span>)}</div>
              <div className={styles.calendarGrid}>
                {monthDays.map((date, index) => {
                  if (!date) return <span key={"empty" + index} aria-hidden="true" className={styles.emptyDay}/>;
                  const day = calendarDayState(date, chosen, rows, scope);
                  const hasClass = rows.some(entry => entry.schoolDate === date && entry.classId);
                  const selected = date === selectedDate, currentDay = date === today;
                  const stateClass = !day.valid ? styles.outOfYear : day.exception && !day.teaching ? styles.dayHoliday
                    : day.exception && day.teaching ? styles.dayExtra : day.teaching ? styles.dayRegular : styles.dayOff;
                  const label=[formatDate(date,locale), day.valid?(day.exception?(day.teaching?t.additional:t.closedDay):(day.teaching?t.teaching:t.free)):undefined,hasClass?t.scoped:undefined].filter(Boolean).join(" · ");
                  return <button type="button" key={date} id={`calendar-day-${date}`} className={[styles.day, stateClass, selected ? styles.daySelected : ""].join(" ")}
                    aria-current={currentDay ? "date" : undefined} aria-pressed={selected}
                    disabled={!day.valid||submitBusy} onClick={() => {if(date!==selectedDate)requestDayChange(()=>pickDay(date));}}
                    aria-label={label}>
                    <span className={styles.dayNumberLine}><span className={currentDay ? styles.todayNumber : styles.number}>{dayDigits.format(Number(date.slice(8)))}</span>{selected&&<Icon name="check" size={14}/>}</span>
                    <span className={styles.dayBottom} aria-hidden="true">
                      {day.valid && <span className={[styles.dot,
                        day.exception ? (day.teaching ? styles.dotExtra : styles.dotHoliday) : (day.teaching ? styles.dotRegular : styles.dotOff)].join(" ")}/>}
                      {hasClass && <span className={styles.dotClass}/>}
                      <span className={styles.dayText}>{day.exception ? (day.teaching ? t.additional : t.closedDay) : (day.teaching ? t.regular : "")}</span>
                    </span>
                  </button>;
                })}
              </div>
              <div className={styles.legend}>
                <span><i className={styles.dotRegular}/>{t.regular}</span>
                <span><i className={styles.dotHoliday}/>{t.closedDay}</span>
                <span><i className={styles.dotExtra}/>{t.additional}</span>
                <span><i className={styles.dotClass}/>{t.scoped}</span>
              </div>
              <p className={styles.hint}>{t.clickHint}</p>
            </section>
            <div className={styles.side}>
              <section className={styles.dayPanel}>
                <p className={styles.eyebrow}>{t.selectedDay}</p>
                <div className={styles.dayHeader}><div><h2>{formatDate(selectedDate, locale, { year: undefined })}</h2>
                  <p>{formatDate(selectedDate, locale, { weekday: "long", month: undefined, day: undefined })} · {yearTitle(chosen)}</p>
                </div><span className={styles.tagMuted}>{t[chosen.state]}</span></div>
                {selectedState?.valid ? <>
                  <div className={selectedState.teaching ? styles.dayStatusGood : styles.dayStatusBad}>
                    <Icon name={selectedState.teaching ? "check" : "clock"}/>
                    <div><strong>{selectedState.exception ? (selectedState.teaching ? t.additional : t.closedDay)
                      : selectedState.teaching ? t.regular : t.noTeaching}</strong>
                      {selectedState.exception && <span>{selectedState.exception.reason}</span>}</div>
                  </div>
                  <form onSubmit={saveDay} className={styles.dayForm} onPointerDownCapture={captureDayActionTouch}
                    onPointerUpCapture={captureDayActionEnd} onPointerCancelCapture={()=>{dayActionTouch.current=null;}}
                    onClickCapture={guardDayActionClick}>
                    {isEditable?<label>{t.scope}<select id="calendar-scope" className={styles.field} value={scope} disabled={submitBusy}
                      onChange={(event) => {const value=event.target.value;requestDayChange(()=>setScope(value));}}>
                      <option value="">{t.school}</option>
                      {classes.map(c => <option key={c.id} value={c.id}>{c.code} · {locale === "ar" ? c.nameAr : c.nameDe}</option>)}
                    </select></label>:<div className={styles.readonlyScope}><strong>{t.scope}</strong><span>{scopeClass?`${scopeClass.code} · ${locale==="ar"?scopeClass.nameAr:scopeClass.nameDe}`:t.school}</span></div>}
                    {isEditable ? <>
                      <fieldset disabled={submitBusy} className={styles.dayChoices}><legend>{t.action}</legend>
                        <div className={styles.actionGrid}>
                          <button id="calendar-closed-day" type="button" aria-pressed={!draftTeaching} className={!draftTeaching ? styles.actionRedActive : styles.actionRed}
                            onClick={() => {setDraftTeaching(false);setDayEditorTouched(true);}}><span aria-hidden="true">×</span>{t.free}{!draftTeaching&&<span aria-hidden="true">✓</span>}</button>
                          <button id="calendar-teaching-day" type="button" aria-pressed={draftTeaching} className={draftTeaching ? styles.actionGreenActive : styles.actionGreen}
                            onClick={() => {setDraftTeaching(true);setDayEditorTouched(true);}}><Icon name="check"/>{t.teaching}{draftTeaching&&<span aria-hidden="true">✓</span>}</button>
                        </div>
                      </fieldset>
                      <label>{t.reason}<input id="calendar-day-reason" className={styles.field} aria-invalid={error===t.chooseReason} aria-describedby={error===t.chooseReason?"calendar-day-notice":undefined} value={draftReason} maxLength={400}
                        onChange={e => {setDraftReason(e.target.value);setDayEditorTouched(true);if(error===t.chooseReason)setError("");}} placeholder={t.reasonPlaceholder} disabled={submitBusy}/></label>
                      {error===t.chooseReason&&<Notice id="calendar-day-notice" error={error} success=""/>}
                      <NativeButton id="calendar-save-day" type="submit" variant="primary" busy={submitBusy}
                        busyLabel={calendarSavingLabel} disabled={!draftReason.trim()}
                        className={styles.saveButton} data-calendar-day-write="save">{t.saveChange}</NativeButton>
                      {direct && <button id="calendar-remove-day" type="button" className={styles.removeButton} disabled={submitBusy} data-calendar-day-write="remove"
                        onClick={() => { setModalError(""); setModal("remove"); }}><Icon name="trash" size={15}/>{t.remove}</button>}
                      <p className={styles.softNote}><Icon name="info" size={14}/>{t.changeNote}</p>
                    </> : <p className={styles.softNote}>{t.readonly}</p>}
                    <Notice id="calendar-day-notice" error={error===t.chooseReason?"":error} success={success?t[success]:""}/>
                  </form>
                  {dayExceptions.length > 0 && <div className={styles.savedDay}>
                    <h3>{t.savedExceptions}</h3>
                    {dayExceptions.map(x => <button className={styles.savedException} type="button" key={x.id} disabled={submitBusy}
                      id={`calendar-saved-${x.id}`} aria-pressed={(x.classId??"")===scope} onClick={() => requestDayChange(()=>{ setScope(x.classId ?? ""); pickDay(x.schoolDate); })}>
                      <span><strong>{x.classId ? classes.find(c => c.id === x.classId)?.code ?? t.scope : t.school}
                        {" · "}{x.teaching ? t.additional : t.closedDay}</strong>
                        <small>{x.reason}</small></span>{(x.classId??"")===scope&&<span aria-hidden="true">✓</span>}{isEditable&&<b>{t.edit}</b>}
                    </button>)}
                  </div>}
                </> : <p className={styles.softNote}>{t.outsideYear}</p>}
              </section>
              <section className={styles.upcomingPanel}>
                <h3>{t.upcoming}</h3>
                {upcoming.length === 0 ? <p className={styles.softNote}>{t.noExceptions}</p> :
                  upcoming.map(entry => <button key={entry.id} type="button" className={styles.upcomingItem} disabled={submitBusy}
                    id={`calendar-upcoming-${entry.id}`} onClick={() => requestDayChange(()=>{ setView({ y: Number(entry.schoolDate.slice(0, 4)), m: Number(entry.schoolDate.slice(5, 7)) });
                      setSelectedDate(entry.schoolDate); setScope(entry.classId ?? ""); })}>
                    <span className={styles.dateBadge}><strong>{dayDigits.format(Number(entry.schoolDate.slice(8)))}</strong>
                      <small>{new Intl.DateTimeFormat(locale === "ar" ? "ar-EG" : "de-DE", { month: "short", timeZone: "UTC" })
                        .format(schoolDateUTC(entry.schoolDate))}</small></span>
                    <span className={styles.upcomingDetail}><strong>{entry.teaching ? t.additional : t.closedDay}</strong>
                      <small>{entry.classId ? classes.find(c => c.id === entry.classId)?.code ?? t.scope : t.school} · {entry.reason}</small>
                    </span>{isEditable&&<Icon name="edit" size={15}/>}
                  </button>)}
              </section>
            </div>
          </div>}
      </>}

    {modal === "years" && <Modal selection locale={locale} busy={dialogBusy} trigger={modalOpener} title={t.years} close={() => setModal(null)}>
      <div className={styles.yearList}>{years.map(y => <button key={y.id} type="button" className={styles.yearChoice} aria-pressed={y.id===chosenId}
        onClick={() => {if(y.id===chosenId)setModal(null);else chooseYear(y);}}>
        <span><strong>{yearTitle(y)}</strong><small>{formatDate(y.startsOn, locale)} – {formatDate(asInclusiveEnd(y.endsExclusive), locale)}</small></span>
        <span className={styles["tag" + y.state]}>{t[y.state]} {y.id===chosenId&&<span aria-hidden="true">✓</span>}</span>
      </button>)}</div>
      {chosen && <div className={styles.modalActions}>
        {chosen.state !== "closed" && <button className={styles.secondary} onClick={() => {
          setYearStart(chosen.startsOn); setYearEnd(asInclusiveEnd(chosen.endsExclusive)); setModal("editPeriod");
        }}>{t.editPeriod}</button>}
        {chosen.state === "draft" && <button className={styles.primary} onClick={() => setModal("activate")}>{t.activate}</button>}
        {chosen.state === "active" && <button className={styles.removeButton} onClick={() => {
          setCloseConfirmed(false); setModal("closeYear");
        }}>{t.closeYear}</button>}
        {chosen.state !== "closed" && <Link className={styles.secondary} href={"/" + locale + "/school/more/classes?year=" + chosen.id}>{t.classLink}</Link>}
      </div>}
    </Modal>}

    {modal === "days" && chosen && <Modal locale={locale} busy={dialogBusy} trigger={modalOpener} title={t.editWeekdays} sub={t.editDaysInfo} close={dismissModal}>
      {discardNotice}
      <WeekSelector locale={locale} selected={weekdays} disabled={dialogBusy} invalid={modalError===t.chooseDays} change={next=>{setWeekdays(next);setModalDirty(true);if(modalError===t.chooseDays)setModalError("");}}/>
      {modalError===t.chooseDays&&<Notice id="calendar-modal-notice" error={modalError} success=""/>}
      <p className={styles.warning}><Icon name="info"/>{t.changeNote}</p>
      <Notice id="calendar-modal-notice" error={modalError===t.invalidDates||modalError===t.chooseDays?"":modalError} success=""/>
      <div className={styles.modalActions}><button className={styles.secondary} disabled={dialogBusy} onClick={dismissModal}>{t.cancel}</button>
        <NativeButton className={styles.primary} variant="primary" busy={dialogBusy} busyLabel={calendarSavingLabel} onClick={() => {
          if (!weekdays.length) { invalidWeekdays(); return; }
          void updateYear({ teachingWeekdays: weekdays });
        }}>{t.save}</NativeButton></div>
    </Modal>}

    {modal === "new" && <Modal wizard locale={locale} busy={dialogBusy} trigger={modalOpener} title={t.newYear} sub={t.newIntro} close={dismissModal}>
      {discardNotice}
      <p className={styles.stepLabel}>{yearStep === 1 ? t.periodStep : t.daysStep}</p>
      {yearStep === 1 ? <div className={styles.formFields}>
        <label>{t.from}<input id="calendar-year-start" type="date" dir="ltr" className={styles.field} aria-invalid={modalError===t.invalidDates} aria-describedby={modalError===t.invalidDates?"calendar-modal-notice":undefined} value={yearStart} disabled={dialogBusy} onChange={e => { setYearStart(e.target.value); setModalDirty(true); if(modalError===t.invalidDates)setModalError(""); }} /></label>
        <label>{t.to}<input id="calendar-year-end" type="date" dir="ltr" className={styles.field} aria-invalid={modalError===t.invalidDates} aria-describedby={modalError===t.invalidDates?"calendar-modal-notice":undefined} value={yearEnd} disabled={dialogBusy} onChange={e => { setYearEnd(e.target.value); setModalDirty(true); if(modalError===t.invalidDates)setModalError(""); }}/></label>
        {modalError===t.invalidDates&&<Notice id="calendar-modal-notice" error={modalError} success=""/>}
      </div> : <><WeekSelector locale={locale} selected={weekdays} disabled={dialogBusy} invalid={modalError===t.chooseDays} change={next=>{setWeekdays(next);setModalDirty(true);if(modalError===t.chooseDays)setModalError("");}}/>
      {modalError===t.chooseDays&&<Notice id="calendar-modal-notice" error={modalError} success=""/>}
        <p className={styles.softNote}>{t.editDaysInfo}</p></>}
      <Notice id="calendar-modal-notice" error={modalError===t.invalidDates||modalError===t.chooseDays?"":modalError} success=""/>
      <div className={styles.modalActions}>
        <button className={styles.secondary} disabled={dialogBusy} onClick={() => { if (yearStep === 2) setYearStep(1); else dismissModal(); }}>{yearStep === 2 ? t.back : t.cancel}</button>
        {yearStep === 1 ? <button className={styles.primary} onClick={() => {
          if (!yearStart || !yearEnd || yearEnd <= yearStart) { invalidYearDates(); return; }
          setModalError(""); setYearStep(2);
        }}>{t.continue}</button> : <NativeButton className={styles.primary} variant="primary" busy={dialogBusy} busyLabel={calendarSavingLabel} onClick={() => {
          if (!weekdays.length) { invalidWeekdays(); return; }
          void createNewYear();
        }}>{t.create}</NativeButton>}
      </div>
    </Modal>}

    {modal === "editPeriod" && chosen && <Modal locale={locale} busy={dialogBusy} trigger={modalOpener} title={t.editPeriod} sub={t.editPeriodInfo} close={dismissModal}>
      {discardNotice}
      <div className={styles.formFields}>
        <label>{t.from}<input id="calendar-year-start" type="date" dir="ltr" className={styles.field} aria-invalid={modalError===t.invalidDates} aria-describedby={modalError===t.invalidDates?"calendar-modal-notice":undefined} value={yearStart} disabled={dialogBusy} onChange={e => { setYearStart(e.target.value); setModalDirty(true); if(modalError===t.invalidDates)setModalError(""); }}/></label>
        <label>{t.to}<input id="calendar-year-end" type="date" dir="ltr" className={styles.field} aria-invalid={modalError===t.invalidDates} aria-describedby={modalError===t.invalidDates?"calendar-modal-notice":undefined} value={yearEnd} disabled={dialogBusy} onChange={e => { setYearEnd(e.target.value); setModalDirty(true); if(modalError===t.invalidDates)setModalError(""); }}/></label>
        {modalError===t.invalidDates&&<Notice id="calendar-modal-notice" error={modalError} success=""/>}
      </div>
      <Notice id="calendar-modal-notice" error={modalError===t.invalidDates||modalError===t.chooseDays?"":modalError} success=""/>
      <div className={styles.modalActions}><button className={styles.secondary} disabled={dialogBusy} onClick={dismissModal}>{t.cancel}</button>
        <NativeButton className={styles.primary} variant="primary" busy={dialogBusy} busyLabel={calendarSavingLabel} onClick={() => { if (!yearStart || !yearEnd || yearEnd <= yearStart) { invalidYearDates(); return; } void updateYear({ startsOn: yearStart, endsExclusive: asExclusiveEnd(yearEnd) }); }}>{t.save}</NativeButton></div>
    </Modal>}

    {modal === "activate" && chosen && <Modal locale={locale} busy={dialogBusy} trigger={modalOpener} title={t.activate} sub={t.activateInfo} close={() => setModal(null)}>
      {years.some(y => y.id !== chosen.id && y.state === "active") && <p className={styles.warning}>{t.activeExists}</p>}
      <Notice id="calendar-modal-notice" error={modalError} success=""/>
      <div className={styles.modalActions}><button className={styles.secondary} disabled={dialogBusy} onClick={() => setModal(null)}>{t.cancel}</button>
        <NativeButton className={styles.primary} variant="primary" busy={dialogBusy} busyLabel={calendarSavingLabel} disabled={years.some(y => y.id !== chosen.id && y.state === "active")}
          onClick={() => void updateYear({ state: "active" })}>{t.activate}</NativeButton></div>
    </Modal>}

    {modal === "closeYear" && chosen && <Modal locale={locale} busy={dialogBusy} trigger={modalOpener} title={t.closeTitle} sub={t.closeInfo} close={() => setModal(null)}>
      <p className={styles.warning}>{yearTitle(chosen)} · {formatDate(chosen.startsOn, locale)} – {formatDate(asInclusiveEnd(chosen.endsExclusive), locale)}</p>
      <label className={styles.confirm}><input type="checkbox" checked={closeConfirmed} disabled={dialogBusy}
        onChange={e => setCloseConfirmed(e.target.checked)}/>{t.closeCheck}</label>
      <Notice id="calendar-modal-notice" error={modalError} success=""/>
      <div className={styles.modalActions}><button className={styles.secondary} autoFocus disabled={dialogBusy} onClick={() => setModal(null)}>{t.cancel}</button>
        <NativeButton className={styles.dangerButton} variant="destructive" busy={dialogBusy} busyLabel={calendarSavingLabel} disabled={!closeConfirmed}
          onClick={() => void updateYear({ state: "closed" })}>{t.closeYear}</NativeButton></div>
    </Modal>}

    {modal === "remove" && direct && <Modal removal locale={locale} busy={dialogBusy} trigger={modalOpener} title={t.removeConfirm} sub={t.removeBody} close={() => setModal(null)}>
      <p className={styles.warning}>{formatDate(selectedDate, locale)} · {direct.classId ? classes.find(c => c.id === direct.classId)?.code : t.school} · {direct.reason}</p>
      <Notice id="calendar-modal-notice" error={modalError} success=""/>
      <div className={styles.modalActions}><button className={styles.secondary} autoFocus disabled={dialogBusy} onClick={() => setModal(null)}>{t.cancel}</button>
        <NativeButton className={styles.dangerButton} variant="destructive" busy={dialogBusy} busyLabel={calendarSavingLabel} onClick={removeDay}>{t.confirmRemove}</NativeButton></div>
    </Modal>}
  </div>;
}

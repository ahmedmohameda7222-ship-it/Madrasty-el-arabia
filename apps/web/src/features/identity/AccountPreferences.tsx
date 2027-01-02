"use client";

import { NativeButton, NativeScopeSelect } from "../../ui/NativeControls";
import Link from "next/link";
import {useRouter,useSearchParams} from "next/navigation";
import {noticeListHref,notificationPreferenceReturn} from "@/ui/Shell";
import { PullToRefresh } from "@/ui/PullToRefresh";
import { AccountIcon } from "@/ui/AccountIcon";
import { Icon } from "@/ui/Icon";
import { SessionControls } from "./SessionControls";
import { useEffect,useLayoutEffect, useId, useRef, useState, useTransition, type FormEvent } from "react";
import { appearanceSchema, preferencesSchema, type Locale, type Preferences, type SchoolSession } from "@madrasty/contracts";
import { ApiResponseError, requestApi } from "@/api/client";
import { useSchoolCommand } from "@/api/commands";
import { dictionary, localizedError } from "@/i18n";
import { useAccountScope } from "@/ui/AccountScope";
import { usePresentationLanguage } from "@/ui/PresentationLanguage";
import { PushPreferences } from "@/features/comms/NotificationCenter";

const words = {
  ar: {
    title: "إعدادات التطبيق", ui: "لغة التطبيق", mail: "لغة مراسلات المدرسة", theme: "المظهر",
    system: "حسب الجهاز", light: "فاتح", dark: "داكن", save: "حفظ التفضيلات", notifications: "إشعارات الجهاز",
    notificationsPending: "تفعيل إشعارات هذا الجهاز غير متاح حاليًا.", security: "أمان الحساب",
    refresh: "تحديث التفضيلات",
  },
  de: {
    title: "App-Einstellungen", ui: "App-Sprache", mail: "Sprache für Schulmitteilungen", theme: "Darstellung",
    system: "Geräteeinstellung", light: "Hell", dark: "Dunkel", save: "Einstellungen speichern", notifications: "Gerätebenachrichtigungen",
    notificationsPending: "Benachrichtigungen für dieses Gerät sind derzeit nicht verfügbar.", security: "Kontosicherheit",
    refresh: "Einstellungen aktualisieren",
  },
} as const;

export function AccountPreferences({ locale, initial, session, returnTo, embedded=false,singleLanguage=false,onDraftChange,onWorkingChange }: { locale: Locale; initial: Preferences; session:SchoolSession; returnTo:string; embedded?:boolean;singleLanguage?:boolean;onDraftChange?:(value:boolean)=>void;onWorkingChange?:(value:boolean)=>void }) {
  const labels = words[locale], text = dictionary(locale), actor = useAccountScope();
  const {select:selectLanguage,pending:languagePending}=usePresentationLanguage();
  const router=useRouter();
  const [themePending,startThemeRefresh]=useTransition();
  const ar=locale==="ar";
  const back=encodeURIComponent(returnTo);
  const noticeReturn=notificationPreferenceReturn(locale,useSearchParams().get("returnTo"));
  const noticesHref=noticeReturn.split("?")[0]===`/${locale}/school/more/notifications`?noticeReturn:noticeListHref(locale,returnTo,undefined,true);
  const confirmed=useRef(initial);
  const [value, setValue] = useState(initial);
  const [interactive,setInteractive]=useState(false);
  useEffect(()=>setInteractive(true),[]);
  const mailId=useId(),themeId=useId();
  const previousLocale=useRef(locale);
  useEffect(()=>{
    const before=previousLocale.current;previousLocale.current=locale;
    if(before!==locale)setValue(current=>current.uiLocale===before?{...current,uiLocale:locale}:current);
  },[locale]);
  const [pending, setPending] = useState(false);
  const operationActive=useRef(false);
  const [refreshing, setRefreshing] = useState(false);
  const [manualRefresh,setManualRefresh]=useState(false);
  const hasDraft=value.theme!==confirmed.current.theme||value.correspondenceLocale!==confirmed.current.correspondenceLocale;
  useLayoutEffect(()=>onDraftChange?.(hasDraft),[hasDraft,onDraftChange]);
  const [deviceWorking,setDeviceWorking]=useState(false);
  const working=pending||languagePending||themePending||deviceWorking;
  useLayoutEffect(()=>onWorkingChange?.(working),[working,onWorkingChange]);
  const [feedback, setFeedback] = useState<{ failed: boolean; message: string }>();
  const [stale, setStale] = useState(false);
  const command = useSchoolCommand(actor.persona);

  async function operation(action: () => Promise<void>) {
    if(operationActive.current)return;
    operationActive.current=true;setPending(true);
    setFeedback(undefined);
    try { await action(); }
    catch (error) {
      const message = error instanceof ApiResponseError ? localizedError(locale,error.messageKey) : text["error.unavailable"];
      setStale(error instanceof ApiResponseError && error.code === "stale_revision");
      setFeedback({ failed: true, message });
    } finally {operationActive.current=false;setPending(false);}
  }
  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if(!interactive||stale||languagePending||themePending)return;
    void operation(async () => {
      const next = await command("/account/preferences","PATCH",{...value,uiLocale:locale},preferencesSchema);
      if (next.uiLocale !== locale) selectLanguage(next.uiLocale);
      document.documentElement.dataset.theme = next.theme;
      // A confirmed preference must outlive the account route. Invalidate the
      // cached signed school layout so returning cannot restore its old theme.
      if(next.uiLocale===locale&&next.theme!==confirmed.current.theme)startThemeRefresh(()=>router.refresh());
      confirmed.current=next;
      setValue(next);
      setFeedback({ failed: false, message: text.saved });
    });
  }

  function refresh(manual=false){
    if(operationActive.current||pending||refreshing)return;
    setManualRefresh(manual);
    setRefreshing(true);
    window.dispatchEvent(new Event("madrasty-session-refresh"));
    void operation(async()=>{
      const {data}=await requestApi(`/account/preferences?locale=${locale}`,preferencesSchema,{
        headers:{"X-School-Persona":actor.persona},
      });
      const previous=confirmed.current;
      if(data.theme!==previous.theme){
        document.documentElement.dataset.theme=data.theme;
        startThemeRefresh(()=>router.refresh());
      }
      confirmed.current={...data,uiLocale:locale};
      setValue(current=>({
        ...data,uiLocale:locale,
        correspondenceLocale:current.correspondenceLocale===previous.correspondenceLocale?data.correspondenceLocale:current.correspondenceLocale,
        theme:current.theme===previous.theme?data.theme:current.theme,
      }));
      setStale(false);
    }).finally(()=>{setRefreshing(false);setManualRefresh(false);});
  }

  return <PullToRefresh locale={locale} refreshing={refreshing} onRefresh={refresh}
    disabled={embedded||!interactive||hasDraft||languagePending||themePending||manualRefresh||(pending&&!refreshing)}>
    {!embedded&&<h1>{labels.title}</h1>}
    <div className="reference-preferences">
      <section>
        <h2 className="reference-preference-heading">{embedded?(ar?"الإعدادات":"Einstellungen"):(ar?"عام":"Allgemein")}</h2>
        <form className="auth-form reference-preference-form" onSubmit={save} aria-busy={pending||themePending}>
          <div className="account-preference-field"><Icon name="globe"/><label htmlFor={mailId+"-ui"}>{labels.ui}</label><NativeScopeSelect id={mailId+"-ui"} value={locale} disabled={!interactive||languagePending||pending||singleLanguage&&hasDraft} onChange={event=>selectLanguage(event.target.value as Locale)}><option value="ar" lang="ar">العربية</option><option value="de" lang="de">Deutsch</option></NativeScopeSelect><Icon name="chevronDown"/></div>
          {!singleLanguage&&<div className="account-preference-field"><Icon name="messages"/><label htmlFor={mailId}>{labels.mail}</label><NativeScopeSelect id={mailId} name="correspondenceLocale" disabled={!interactive||pending} value={value.correspondenceLocale}
            onChange={event=>{const correspondenceLocale=event.target.value as Locale;setValue(current=>({...current,correspondenceLocale}));}}>
            <option value="ar" lang="ar">العربية</option><option value="de" lang="de">Deutsch</option>
          </NativeScopeSelect><Icon name="chevronDown"/></div>}
          <div className="account-preference-field"><Icon name="moon"/><label htmlFor={themeId}>{labels.theme}</label><NativeScopeSelect id={themeId} name="theme" disabled={!interactive||pending} value={value.theme} onChange={event=>{
            const theme=appearanceSchema.parse(event.target.value);
            setValue(current=>({...current,theme}));
          }}>
            {appearanceSchema.options.map(theme=><option key={theme} value={theme}>{labels[theme]}</option>)}
          </NativeScopeSelect><Icon name="chevronDown"/></div>
          <NativeButton type="submit" variant="primary" busy={pending&&!refreshing} busyLabel={text.pending} disabled={!interactive||pending||stale||themePending||embedded&&!hasDraft}>{labels.save}</NativeButton>
          {singleLanguage&&hasDraft&&<NativeButton type="button" disabled={working} onClick={()=>{setValue({...confirmed.current,uiLocale:locale});setFeedback(undefined)}}>{ar?"إلغاء التغييرات":"Änderungen verwerfen"}</NativeButton>}
          {(stale||feedback?.failed||manualRefresh)&&<NativeButton type="button" busy={refreshing&&manualRefresh} busyLabel={text.loading} disabled={pending} onClick={()=>refresh(true)}>{labels.refresh}</NativeButton>}
          {feedback&&<p role={feedback.failed?"alert":"status"}>{feedback.message}</p>}
        </form>
      </section>
      <PushPreferences locale={locale} showCorrespondence={!singleLanguage} onWorkingChange={singleLanguage?setDeviceWorking:undefined}/>
      {!embedded&&<section>
        <h2 className="reference-preference-heading">{ar?"الحساب":"Konto"}</h2>
        <div className="reference-preference-account">
          <Link className="reference-preference-link" aria-label={ar?"الملف الشخصي":"Profil"} href={`/${locale}/account/profile?returnTo=${back}`}><AccountIcon name="user"/><span>{ar?"ملفي الشخصي":"Mein Profil"}</span><Icon name="chevron"/></Link>
          <Link className="reference-preference-link" href={noticesHref}><AccountIcon name="notification"/><span>{ar?"الإشعارات":"Mitteilungen"}</span><Icon name="chevron"/></Link>
          <Link className="reference-preference-link" href={`/${locale}/account/security?returnTo=${back}`}><Icon name="lock"/><span>{labels.security}</span><Icon name="chevron"/></Link>
          <SessionControls locale={locale} session={session} showRoleSwitch={false}/>
        </div>
      </section>}
    </div>
  </PullToRefresh>;
}

"use client";

import { NativeScopeSelect } from "../../ui/NativeControls";
import Link from "next/link";
import { PullToRefresh } from "@/ui/PullToRefresh";
import { AccountIcon } from "@/ui/AccountIcon";
import { Icon } from "@/ui/Icon";
import { SessionControls } from "./SessionControls";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";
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

export function AccountPreferences({ locale, initial, session, returnTo }: { locale: Locale; initial: Preferences; session:SchoolSession; returnTo:string }) {
  const labels = words[locale], text = dictionary(locale), actor = useAccountScope();
  const {select:selectLanguage,pending:languagePending}=usePresentationLanguage();
  const ar=locale==="ar";
  const back=encodeURIComponent(returnTo);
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
  const [refreshing, setRefreshing] = useState(false);
  const hasDraft=value.theme!==confirmed.current.theme||value.correspondenceLocale!==confirmed.current.correspondenceLocale;
  const [feedback, setFeedback] = useState<{ failed: boolean; message: string }>();
  const [stale, setStale] = useState(false);
  const command = useSchoolCommand(actor.persona);

  async function operation(action: () => Promise<void>) {
    setPending(true);
    setFeedback(undefined);
    try { await action(); }
    catch (error) {
      const message = error instanceof ApiResponseError ? localizedError(locale,error.messageKey) : text["error.unavailable"];
      setStale(error instanceof ApiResponseError && error.code === "stale_revision");
      setFeedback({ failed: true, message });
    } finally { setPending(false); }
  }
  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void operation(async () => {
      const next = await command("/account/preferences","PATCH",{...value,uiLocale:locale},preferencesSchema);
      if (next.uiLocale !== locale) selectLanguage(next.uiLocale);
      document.documentElement.dataset.theme = next.theme;
      confirmed.current=next;
      setValue(next);
      setFeedback({ failed: false, message: text.saved });
    });
  }

  function refresh(){
    if(pending||refreshing)return;
    setRefreshing(true);
    window.dispatchEvent(new Event("madrasty-session-refresh"));
    void operation(async()=>{
      const {data}=await requestApi(`/account/preferences?locale=${locale}`,preferencesSchema,{
        headers:{"X-School-Persona":actor.persona},
      });
      const previous=confirmed.current;
      confirmed.current={...data,uiLocale:locale};
      setValue(current=>({
        ...data,uiLocale:locale,
        correspondenceLocale:current.correspondenceLocale===previous.correspondenceLocale?data.correspondenceLocale:current.correspondenceLocale,
        theme:current.theme===previous.theme?data.theme:current.theme,
      }));
      setStale(false);
    }).finally(()=>setRefreshing(false));
  }

  return <PullToRefresh locale={locale} refreshing={refreshing} onRefresh={refresh}
    disabled={!interactive||hasDraft||languagePending||(pending&&!refreshing)}>
    <h1>{labels.title}</h1>
    <div className="reference-preferences">
      <section>
        <h2 className="reference-preference-heading">{ar?"عام":"Allgemein"}</h2>
        <form className="auth-form reference-preference-form" onSubmit={save} aria-busy={pending}>
          <div className="account-preference-field"><Icon name="globe"/><label htmlFor={mailId+"-ui"}>{labels.ui}</label><NativeScopeSelect id={mailId+"-ui"} value={locale} disabled={!interactive||languagePending||pending} onChange={event=>selectLanguage(event.target.value as Locale)}><option value="ar" lang="ar">العربية</option><option value="de" lang="de">Deutsch</option></NativeScopeSelect><Icon name="chevron"/></div>
          <div className="account-preference-field"><Icon name="messages"/><label htmlFor={mailId}>{labels.mail}</label><NativeScopeSelect id={mailId} name="correspondenceLocale" disabled={!interactive||pending} value={value.correspondenceLocale}
            onChange={event=>{const correspondenceLocale=event.target.value as Locale;setValue(current=>({...current,correspondenceLocale}));}}>
            <option value="ar" lang="ar">العربية</option><option value="de" lang="de">Deutsch</option>
          </NativeScopeSelect><Icon name="chevron"/></div>
          <div className="account-preference-field"><Icon name="moon"/><label htmlFor={themeId}>{labels.theme}</label><NativeScopeSelect id={themeId} name="theme" disabled={!interactive||pending} value={value.theme} onChange={event=>{
            const theme=appearanceSchema.parse(event.target.value);
            setValue(current=>({...current,theme}));
          }}>
            {appearanceSchema.options.map(theme=><option key={theme} value={theme}>{labels[theme]}</option>)}
          </NativeScopeSelect><Icon name="chevron"/></div>
          <button type="submit" className="plain-button" disabled={!interactive||pending||stale}>{labels.save}</button>
          {(stale||feedback?.failed)&&<button type="button" className="plain-button" disabled={pending} onClick={refresh}>{labels.refresh}</button>}
          {feedback&&<p role={feedback.failed?"alert":"status"}>{feedback.message}</p>}
        </form>
      </section>
      <section className="reference-preference-device">
        <PushPreferences locale={locale}/>
      </section>
      <section>
        <h2 className="reference-preference-heading">{ar?"الحساب":"Konto"}</h2>
        <div className="reference-preference-account">
          <Link className="reference-preference-link" aria-label={ar?"الملف الشخصي":"Profil"} href={`/${locale}/account/profile?returnTo=${back}`}><AccountIcon name="user"/><span>{ar?"ملفي الشخصي":"Mein Profil"}</span><Icon name="chevron"/></Link>
          <Link className="reference-preference-link" href={`/${locale}/school/more/notifications?returnTo=${back}`}><AccountIcon name="notification"/><span>{ar?"الإشعارات":"Mitteilungen"}</span><Icon name="chevron"/></Link>
          <Link className="reference-preference-link" href={`/${locale}/account/security?returnTo=${back}`}><Icon name="lock"/><span>{labels.security}</span><Icon name="chevron"/></Link>
          <SessionControls locale={locale} session={session} showRoleSwitch={false}/>
        </div>
      </section>
    </div>
  </PullToRefresh>;
}

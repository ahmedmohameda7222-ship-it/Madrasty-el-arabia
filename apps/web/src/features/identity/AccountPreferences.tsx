"use client";

import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { appearanceSchema, preferencesSchema, type Locale, type Preferences } from "@madrasty/contracts";
import { ApiResponseError, requestApi } from "@/api/client";
import { useSchoolCommand } from "@/api/commands";
import { dictionary, localizedError } from "@/i18n";
import { useAccountScope } from "@/ui/AccountScope";
import { LanguageSettings, usePresentationLanguage } from "@/ui/PresentationLanguage";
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

export function AccountPreferences({ locale, initial, embedded=false }: { locale: Locale; initial: Preferences; embedded?:boolean }) {
  const labels = words[locale], text = dictionary(locale), actor = useAccountScope();
  const {select:selectLanguage}=usePresentationLanguage();
  const [value, setValue] = useState(initial);
  const mailId=useId(),themeId=useId();
  const previousLocale=useRef(locale);
  useEffect(()=>{
    const before=previousLocale.current;previousLocale.current=locale;
    if(before!==locale)setValue(current=>current.uiLocale===before?{...current,uiLocale:locale}:current);
  },[locale]);
  const [pending, setPending] = useState(false);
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
      setValue(next);
      setFeedback({ failed: false, message: text.saved });
    });
  }

  return <>
    {!embedded&&<h1>{labels.title}</h1>}
    <div className="calendar-layout">
      <section className="auth-card">
        <LanguageSettings locale={locale}/>
        <form className="auth-form" onSubmit={save} aria-busy={pending}>
          <div className="account-preference-field"><label htmlFor={mailId}>{labels.mail}</label><select id={mailId} name="correspondenceLocale" value={value.correspondenceLocale}
            onChange={(event)=>setValue({ ...value, correspondenceLocale: event.target.value as Locale })}>
            <option value="ar" lang="ar">العربية</option><option value="de" lang="de">Deutsch</option>
          </select></div>
          <div className="account-preference-field"><label htmlFor={themeId}>{labels.theme}</label><select id={themeId} name="theme" value={value.theme} onChange={(event)=>
            setValue({ ...value, theme: appearanceSchema.parse(event.target.value) })}>
            {appearanceSchema.options.map((theme)=><option key={theme} value={theme}>{labels[theme]}</option>)}
          </select></div>
          <button type="submit" className="primary-button" disabled={pending || stale}>{labels.save}</button>
          {stale && <button type="button" className="plain-button" disabled={pending} onClick={()=>void operation(async()=>{
            const result=await requestApi(`/account/preferences?locale=${locale}`,preferencesSchema,{
              headers:{"X-School-Persona":actor.persona},
            });
            setStale(false);
            setValue({...result.data,uiLocale:locale});
          })}>{labels.refresh}</button>}
          {feedback && <p role={feedback.failed ? "alert" : "status"}>{feedback.message}</p>}
        </form>
      </section>
      <section className="auth-card">
        <PushPreferences locale={locale}/>
      </section>
    </div>
  </>;
}

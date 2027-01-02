"use client";

import { NativeOverlay } from "@/ui/NativeOverlays";
import { NativeActionGroup,NativeButton } from "@/ui/NativeControls";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { preferencesSchema, sessionSchema, type Locale, type SchoolSession, type Persona } from "@madrasty/contracts";
import { ApiResponseError, requestApi } from "@/api/client";
import { dictionary, localizedError } from "@/i18n";
import { chatDrafts } from "@/features/comms/chat-drafts";
import { discardAttendanceDrafts } from "@/features/attendance/draft-store";
import { detachBrowserPush } from "@/features/comms/push-device";
import { webHeaders } from "@/api/client-headers";
import { PasswordField } from "./PasswordField";
import { clearSignedOutTabStorage } from "./signed-out-tab-storage";
import { AccountIcon } from "@/ui/AccountIcon";
export { webHeaders } from "@/api/client-headers";

const labels = {
  ar: { invalidCredentials: "البريد الإلكتروني أو كلمة المرور غير صحيحة.", signIn: "تسجيل الدخول", email: "البريد الإلكتروني", password: "كلمة السر", show: "إظهار", hide: "إخفاء",
    signOut: "تسجيل الخروج", all: "تسجيل الخروج من جميع الأجهزة", switch: "تغيير الدور", switchNotice: "قد تُحذف المسودات المرتبطة بالدور الحالي. هل تريد المتابعة؟", unsent: "تسجيل الخروج قد يحذف المسودات غير المرسلة. هل تريد المتابعة؟", revoked: "الخروج من الأجهزة ينتظر اتصال الخادم." },
  de: { invalidCredentials: "E-Mail-Adresse oder Passwort ist falsch.", signIn: "Anmelden", email: "E-Mail-Adresse", password: "Passwort", show: "Anzeigen", hide: "Verbergen",
    signOut: "Abmelden", all: "Von allen Geräten abmelden", switch: "Rolle wechseln", switchNotice: "Entwürfe für die aktuelle Rolle können verloren gehen. Möchten Sie fortfahren?", unsent: "Beim Abmelden können ungesendete Entwürfe verloren gehen. Möchten Sie fortfahren?", revoked: "Die Abmeldung wartet auf eine Verbindung zum Server." },
} as const;


function pendingLogout() {
  const flag = document.cookie.split(";").map((part) => part.trim()).find((part) =>
    part.startsWith("__Host-madrasty-locked=") || part.startsWith("madrasty-locked="))?.split("=")[1];
  return flag === "current" ? false : flag === "all" ? true : null;
}

async function revokeWebSession(allDevices: boolean) {
  const response = await fetch("/api/v1/auth/sign-out", {
    method: "POST", headers: webHeaders(), body: JSON.stringify({ allDevices }),
    cache: "no-store", credentials: "same-origin",
  });
  if (response.status !== 204) throw new Error("sign-out incomplete");
}
function errorText(locale: Locale, error: unknown) {
  return error instanceof ApiResponseError
    ? localizedError(locale, error.messageKey)
    : dictionary(locale)["error.unavailable"];
}

async function preferredDestination(locale: Locale, destination: string) {
  try {
    const { data } = await requestApi(`/account/preferences?locale=${locale}`, preferencesSchema);
    return destination.replace(/^\/(ar|de)\//, `/${data.uiLocale}/`);
  } catch {
    return destination;
  }
}

export function SignInForm({ locale, destination, refreshable }: { locale: Locale; destination: string; refreshable: boolean }) {
  const text = labels[locale];
  const router = useRouter();
  const [hydrated, setHydrated] = useState(false);
  const submissionActive=useRef(false);
  const [pending, setPending] = useState(refreshable);
  const [failure, setFailure] = useState("");
  const [invalidField,setInvalidField]=useState<"email"|"password"|null>(null);
  useEffect(()=>{
    if(!pending&&invalidField)document.getElementById(invalidField)?.focus();
  },[pending,invalidField]);
  const presentation=useRef({locale,destination});presentation.current={locale,destination};

  useEffect(() => {
    let active = true;
    setHydrated(true);
    const revoke = pendingLogout();
    const connect = () => {
      if (revoke !== null) {
        setPending(true);
        void revokeWebSession(revoke)
          .then(() => { if (active) { setPending(false); setFailure(""); setInvalidField(null); } })
          .catch(() => { if (active) { setInvalidField(null); setFailure(labels[presentation.current.locale].revoked); } });
      } else if (refreshable) {
        requestApi("/auth/session", sessionSchema, { method: "POST", headers: webHeaders() })
          .then(() => preferredDestination(presentation.current.locale, presentation.current.destination))
          .then((next) => { if (active) router.replace(next); })
          .catch(() => { if (active) setPending(false); });
      }
    };
    connect();
    window.addEventListener("online", connect);
    return () => { active = false; window.removeEventListener("online", connect); };
  }, [refreshable, router]);


  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if(submissionActive.current||pending||!hydrated)return;
    submissionActive.current=true;
    const fields = new FormData(event.currentTarget);
    setPending(true);
    setFailure("");
    setInvalidField(null);
    try {
      await requestApi("/auth/sign-in", sessionSchema, {
        method: "POST", headers: webHeaders(),
        body: JSON.stringify({ email: String(fields.get("email")).trim(), password: fields.get("password") }),
      });
      window.location.replace(await preferredDestination(locale, destination));
    } catch (error) {
      if(error instanceof ApiResponseError&&error.code==="validation"){
        if(error.fields?.email)setInvalidField("email");
        else if(error.fields?.password)setInvalidField("password");
      }
      setFailure(error instanceof ApiResponseError && error.status === 401 && error.code === "unauthenticated"
        ? text.invalidCredentials : errorText(locale, error));
      submissionActive.current=false;
      setPending(false);
    }
  }

  return (
    <section className="auth-card">
      <h1>{text.signIn}</h1>
      <form className="auth-form" method="post" onSubmit={submit} aria-busy={!hydrated || pending}>
        <div className="account-preference-field"><label htmlFor="email">{text.email}</label>
        <input id="email" name="email" dir="ltr" inputMode="email" type="email" autoCapitalize="none" spellCheck={false} autoComplete="username" required maxLength={254} aria-invalid={invalidField==="email"} aria-describedby={failure&&(!invalidField||invalidField==="email")?"sign-in-error":undefined}/>{failure&&invalidField==="email"&&<p id="sign-in-error" role="alert">{failure}</p>}</div>
        <div className="account-preference-field"><label htmlFor="password">{text.password}</label>
        <PasswordField locale={locale} id="password" name="password" autoComplete="current-password" required maxLength={1024} aria-invalid={invalidField==="password"} aria-describedby={failure&&(!invalidField||invalidField==="password")?"sign-in-error":undefined}/>{failure&&invalidField==="password"&&<p id="sign-in-error" role="alert">{failure}</p>}</div>
        {failure&&!invalidField && <p id="sign-in-error" role="alert">{failure}</p>}
        <NativeButton type="submit" variant="primary" disabled={!hydrated} busy={pending} busyLabel={dictionary(locale).loading}>
          {text.signIn}
        </NativeButton>
      </form>
    </section>
  );
}

export function SessionControls({ locale, session, showRoleSwitch = true,controlsEnabled=true }: { locale: Locale; session: SchoolSession; showRoleSwitch?: boolean;controlsEnabled?:boolean }) {
  const text = labels[locale];
  const [pending, setPending] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [revoking,setRevoking]=useState(false);
  const signOutActive=useRef(false),revocationActive=useRef(false);
  // SSR renders before React can handle a sign-out click; explicitly gate
  // actions until mounted, as the adjacent preferences form already does.
  const [hydrated,setHydrated]=useState(false);
  useEffect(()=>setHydrated(true),[]);
  const [error, setError] = useState("");
  const [revocation, setRevocation] = useState<boolean | null>(null);
  const [confirmation,setConfirmation]=useState<{kind:"role";persona:Persona}|{kind:"signout";allDevices:boolean}>();
  const confirmationOpener=useRef<HTMLElement>(null);
  const confirmText=confirmation?.kind==="role"?text.switchNotice:text.unsent;

  async function switchPersona(persona: Persona) {
    if (persona === session.activePersona || pending) return;
    setPending(true);
    setError("");
    try {
      await requestApi("/auth/persona", sessionSchema, {
        method: "POST", headers: webHeaders(session.activePersona), body: JSON.stringify({ persona }),
      });
      chatDrafts.clear();
      await Promise.allSettled([discardAttendanceDrafts(),detachBrowserPush(false)]);
      window.location.replace(`/${locale}/school/home`);
    } catch (cause) {
      setError(errorText(locale, cause));
      setPending(false);
    }
  }

  function clearTabSession(allDevices: boolean) {
    try { clearSignedOutTabStorage(window.sessionStorage,session,allDevices); }
    catch { /* Local sign-out must still complete if tab storage is unavailable. */ }
  }

  async function completeSignOut(allDevices: boolean) {
    if(revocationActive.current)return;
    revocationActive.current=true;
    setRevoking(true);setError("");
    try {
      await revokeWebSession(allDevices);
      clearTabSession(allDevices);
      window.location.replace(`/${locale}/account/sign-in`);
    } catch {
      setError(text.revoked);
    } finally {revocationActive.current=false;setRevoking(false);}
  }

  useEffect(() => {
    if (revocation === null) return;
    const retry = () => { void completeSignOut(revocation); };
    window.addEventListener("online", retry);
    return () => window.removeEventListener("online", retry);
  });

  useEffect(()=>{
    if(signingOut&&error&&!revoking)document.getElementById("session-revoke-retry")?.focus();
  },[signingOut,error,revoking]);

  const signOut = (allDevices: boolean) => {
    if(signOutActive.current||signingOut||pending||!controlsEnabled)return;
    signOutActive.current=true;
    const secure = window.location.protocol === "https:";
    document.cookie = `${secure ? "__Host-" : ""}madrasty-locked=${allDevices ? "all" : "current"}; Path=/; SameSite=Strict; Max-Age=2592000${secure ? "; Secure" : ""}`;
    chatDrafts.clear();
    clearTabSession(allDevices);
    setSigningOut(true);
    setRevocation(allDevices);
    void detachBrowserPush().catch(()=>undefined);
    void discardAttendanceDrafts().finally(()=>completeSignOut(allDevices));
  };

  return (
    <div className="session-controls">
      {!signingOut && showRoleSwitch && session.personas.length > 1 && (
        <label>{text.switch}
          <select value={session.activePersona} disabled={!hydrated||pending}
            onChange={event=>{
              const persona=event.currentTarget.value as Persona;
              if(persona!==session.activePersona){confirmationOpener.current=event.currentTarget;setConfirmation({kind:"role",persona});}
            }}>
            {session.personas.map((persona) => <option key={persona} value={persona}>{dictionary(locale)[persona]}</option>)}
          </select>
        </label>
      )}
      {!signingOut && (
        <div className="header-actions">
          <button type="button" className="plain-button" disabled={!hydrated||pending||!controlsEnabled} onClick={event=>{confirmationOpener.current=event.currentTarget;setConfirmation({kind:"signout",allDevices:false});}}><AccountIcon name="logout"/>{text.signOut}</button>
          <button type="button" className="plain-button" disabled={!hydrated||pending||!controlsEnabled} onClick={event=>{confirmationOpener.current=event.currentTarget;setConfirmation({kind:"signout",allDevices:true});}}><AccountIcon name="logout"/>{text.all}</button>
        </div>
      )}
      {signingOut && revocation !== null && (
        <NativeButton id="session-revoke-retry" type="button" busy={revoking||!error} busyLabel={dictionary(locale).loading} onClick={() => void completeSignOut(revocation)}>{dictionary(locale).retry}</NativeButton>
      )}
      <NativeOverlay open={!!confirmation} trigger={confirmationOpener} onDismiss={()=>setConfirmation(undefined)} className="scope-sheet auth-form" aria-label={confirmText}>
        <p>{confirmText}</p>
        <NativeActionGroup>
          <NativeButton autoFocus onClick={()=>setConfirmation(undefined)}>{locale==="ar"?"إلغاء":"Abbrechen"}</NativeButton>
          <NativeButton variant={confirmation?.kind==="role"?"primary":"destructive"} onClick={()=>{
            if(!confirmation)return;
            setConfirmation(undefined);
            if(confirmation.kind==="role")void switchPersona(confirmation.persona);
            else signOut(confirmation.allDevices);
          }}>{confirmation?.kind==="role"?text.switch:confirmation?.allDevices?text.all:text.signOut}</NativeButton>
        </NativeActionGroup>
      </NativeOverlay>
      {error && <p role="alert">{error}</p>}
    </div>
  );
}

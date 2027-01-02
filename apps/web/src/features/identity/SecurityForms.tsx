"use client";
import {PasswordChecklist} from "@/features/identity/PasswordChecklist";

import {NativeActionGroup,NativeButton} from "@/ui/NativeControls";
import Link from "next/link";
import Image from "next/image";
import {Icon} from "@/ui/Icon";
import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from "react";
import { NativeOverlay } from "@/ui/NativeOverlays";
import confirmationStyles from "./ProfileEditor.module.css";
import { z } from "zod";
import { newPasswordMinimum, newPasswordMaximum, newPasswordSchema, type Persona, type Locale } from "@madrasty/contracts";
import { ApiResponseError, requestApi } from "@/api/client";
import { dictionary, localizedError } from "@/i18n";
import { webHeaders } from "./SessionControls";
import { PasswordField } from "./PasswordField";
import { chatDrafts } from "@/features/comms/chat-drafts";
import { discardAttendanceDrafts } from "@/features/attendance/draft-store";
import { detachBrowserPush } from "@/features/comms/push-device";

const labels = {
  ar: {
    security: "أمان الحساب", reset: "استعادة كلمة السر", activate: "تفعيل حساب الإدارة",
    email: "البريد الإلكتروني", newEmail: "البريد الإلكتروني الجديد", newPassword: "كلمة السر الجديدة",
    currentPassword: "كلمة السر الحالية", send: "إرسال رابط", sent: "إذا كان الحساب متاحًا، فسيصلك رابط عبر البريد الإلكتروني.",
    confirm: "تأكيد", signin: "تسجيل الدخول", verified: "تم التحقق",
    passwordChange: "تغيير كلمة السر", repeat: "تأكيد كلمة السر الجديدة", mismatch: "كلمتا السر غير متطابقتين.", passwordNotice: "بعد التغيير ستحتاج لتسجيل الدخول من جديد. قد تُحذف المسودات غير المرسلة.", emailPending: "أُرسل طلب التغيير. أكّد الرابط في كل من البريد القديم والجديد.", emailNotice: "يلزم تأكيد العنوان القديم والجديد قبل اكتمال التغيير.", address: "تغيير البريد الإلكتروني", expired: "الرابط غير متاح. اطلب رابطًا جديدًا.",
  },
  de: {
    security: "Kontosicherheit", reset: "Passwort zurücksetzen", activate: "Verwaltungskonto aktivieren",
    email: "E-Mail-Adresse", newEmail: "Neue E-Mail-Adresse", newPassword: "Neues Passwort",
    currentPassword: "Aktuelles Passwort", send: "Link senden", sent: "Falls das Konto verfügbar ist, erhalten Sie einen Link per E-Mail.",
    confirm: "Bestätigen", signin: "Anmelden", verified: "Verifiziert",
    passwordChange: "Passwort ändern", repeat: "Neues Passwort bestätigen", mismatch: "Die Passwörter stimmen nicht überein.", passwordNotice: "Nach der Änderung melden Sie sich erneut an. Nicht gesendete Entwürfe können verloren gehen.", emailPending: "Änderung angefordert. Bestätigen Sie den Link in beiden Postfächern.", emailNotice: "Bestätigen Sie die bisherige und die neue E-Mail-Adresse, um die Änderung abzuschließen.", address: "E-Mail-Adresse ändern", expired: "Der Link ist ungültig. Fordern Sie einen neuen Link an.",
  },
} as const;

const accepted = z.object({ accepted: z.literal(true) });

function message(locale: Locale, error: unknown) {
  return error instanceof ApiResponseError ? localizedError(locale, error.messageKey) : dictionary(locale)["error.unavailable"];
}

function requestBody(body: unknown, persona?: Persona): RequestInit {
  return { method: "POST", headers: webHeaders(persona), body: JSON.stringify(body) };
}

export function RecoveryLink({ locale }: { locale: Locale }) {
  return <Link className="plain-button" href={`/${locale}/account/security/recover`}>{labels[locale].reset}</Link>;
}

export function EmailAction({ locale, action, token }: {
  locale: Locale;
  action: "recover" | "email" | "activate";
  token?: string;
}) {
  const text = labels[locale];
  const [pending, setPending] = useState(false);
  const [done, setDone] = useState(false);
  const [failure, setFailure] = useState("");
  const [invalidField, setInvalidField] = useState<"email" | "password" | "confirmPassword" | null>(null);
  useEffect(()=>{
    if(!pending&&invalidField)document.getElementById(invalidField==="email"?"recovery-email":invalidField==="password"?"recovery-new-password":"recovery-confirm-password")?.focus();
  },[pending,invalidField]);
  const requesting = action === "recover" && !token;
  const title = { recover: text.reset, email: text.address, activate: text.activate }[action];

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const input = new FormData(form);
    setInvalidField(null);
    if (token && action !== "email") {
      if (input.get("password") !== input.get("confirmPassword")) { setFailure(text.mismatch); setInvalidField("confirmPassword"); form.querySelector<HTMLInputElement>('input[name="confirmPassword"]')?.focus(); return; }
      if (!newPasswordSchema.safeParse(input.get("password")).success) {
        setFailure(dictionary(locale)["password.requirements"]); setInvalidField("password"); form.querySelector<HTMLInputElement>('input[name="password"]')?.focus(); return;
      }
    }
    setPending(true);
    setFailure("");
    try {
      if (requesting) {
        await requestApi("/auth/recovery/request", accepted, requestBody({ email: input.get("email"), locale }));
      } else {
        const path = { recover: "recovery/complete", email: "email-change/confirm", activate: "bootstrap/complete" }[action];
        const response = await fetch(`/api/v1/auth/${path}`, requestBody({
          challenge: token, ...(action !== "email" && { newPassword: input.get("password") }),
        }));
        if (!response.ok) {
          const body = await response.json().catch(() => null);
          const failure = body?.error;
          const key = failure?.fields?.newPassword ? "password.requirements"
            : failure?.code === "validation" && action !== "email" ? "password.rejected"
            : failure?.messageKey ?? "error.unavailable";
          if (response.status === 401) { setFailure(text.expired); return; }
          if(action!=="email"&&failure?.fields?.newPassword)setInvalidField("password");
          throw new ApiResponseError(response.status, failure?.code ?? "unavailable", key);
        }
        history.replaceState(null, "", location.pathname);
      }
      setDone(true);
    } catch (error) {
      if(requesting&&error instanceof ApiResponseError&&error.fields?.email)setInvalidField("email");
      setFailure(message(locale, error));
    } finally {
      setPending(false);
    }
  }

  return (
    <section className="auth-card">
      <h1>{title}</h1>
      {done ? (
        <div className="auth-form">
          <p role="status">{requesting ? text.sent : action === "email" ? text.verified : dictionary(locale)[action === "recover" ? "password.changed" : "password.created"]}</p>
          <Link className="primary-button" href={`/${locale}/account/sign-in`}>{requesting || action === "email" ? text.signin : dictionary(locale)["password.continue"]}</Link>
        </div>
      ) : (token || requesting) ? (
        <form className="auth-form" method="post" onSubmit={submit} aria-busy={pending}>
          {requesting && <div className="account-preference-field"><label htmlFor="recovery-email">{text.email}</label><input id="recovery-email" name="email" type="email" dir="ltr" autoCapitalize="none" spellCheck={false} autoComplete="email" required aria-invalid={invalidField==="email"} aria-describedby={invalidField==="email"?"recovery-error":undefined}/>{failure&&invalidField==="email"&&<p id="recovery-error" role="alert">{failure}</p>}</div>}
          {token && action !== "email" && <><div className="account-preference-field"><label htmlFor="recovery-new-password">{text.newPassword}</label><PasswordField locale={locale} id="recovery-new-password" name="password" aria-invalid={invalidField === "password"} aria-describedby={invalidField==="password"?"recovery-password-hint recovery-error":"recovery-password-hint"} autoComplete="new-password" minLength={newPasswordMinimum} maxLength={newPasswordMaximum} disabled={pending} required />{failure && invalidField === "password" && <p id="recovery-error" role="alert">{failure}</p>}<PasswordChecklist locale={locale} id="recovery-password-hint" passwordName="password" confirmationName="confirmPassword"/></div>
          <div className="account-preference-field"><label htmlFor="recovery-confirm-password">{text.repeat}</label><PasswordField locale={locale} id="recovery-confirm-password" name="confirmPassword" aria-invalid={invalidField === "confirmPassword"} aria-describedby={invalidField==="confirmPassword"?"recovery-password-hint-match recovery-error":"recovery-password-hint-match"} autoComplete="new-password" minLength={newPasswordMinimum} maxLength={newPasswordMaximum} disabled={pending} required />{failure && invalidField === "confirmPassword" && <p id="recovery-error" role="alert">{failure}</p>}</div></>}
          {failure && !invalidField && <p id="recovery-error" role="alert">{failure}</p>}
          <NativeActionGroup><NativeButton type="submit" variant="primary" busy={pending} busyLabel={dictionary(locale).loading}>{requesting ? text.send : text.confirm}</NativeButton></NativeActionGroup>
        </form>
      ) : <p role="alert">{text.expired}</p>}
    </section>
  );
}

export function AccountSecurity({ locale, persona, action, backHref }: { locale: Locale; persona: Persona; action?: "email" | "password"; backHref?:string }) {
  const text = labels[locale];
  const [pendingAction, setPendingAction] = useState<"email" | "password" | null>(null);
  const pending=pendingAction!==null;
  const [failure, setFailure] = useState("");
  const [invalidField,setInvalidField]=useState<"currentPassword"|"newPassword"|"confirmPassword"|"newEmail"|"reauthProof"|null>(null);
  const confirmation=useRef<{form:HTMLFormElement;input:FormData}|null>(null);
  const confirmationOpener=useRef<HTMLElement|null>(null);
  const confirmationAccepted=useRef(false);
  const [confirmOpen,setConfirmOpen]=useState(false);
  function cancelConfirmation(){confirmation.current=null;confirmationAccepted.current=false;setConfirmOpen(false);}
  useLayoutEffect(()=>{
    confirmation.current=null;confirmationOpener.current=null;confirmationAccepted.current=false;setConfirmOpen(false);setInvalidField(null);setFailure("");
  },[action,persona]);
  useEffect(()=>{
    if(!pending&&invalidField)document.getElementById(`change-${invalidField}`)?.focus();
  },[pending,invalidField]);
  function rejectPassword(form:HTMLFormElement,field:NonNullable<typeof invalidField>,error:string){
    setFailure(error);
    setInvalidField(field);
    form.querySelector<HTMLInputElement>(`input[name="${field}"]`)?.focus();
  }
  const [sent, setSent] = useState(false);
  const [passwordChanged, setPasswordChanged] = useState(false);
  async function run(kind: "email" | "password", action: () => Promise<void>) {
    setPendingAction(kind);
    setInvalidField(null);
    setFailure("");
    try { await action(); } catch (error) {
      if(kind==="email"&&error instanceof ApiResponseError){
        if(error.fields?.newEmail)setInvalidField("newEmail");
        else if(error.fields?.reauthProof)setInvalidField("reauthProof");
      }
      setFailure(message(locale, error));
    }
    finally { setPendingAction(null); }
  }

  async function changeEmail(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if(pending||confirmation.current||sent)return;
    const form = event.currentTarget;
    const input = new FormData(form);
    await run("email", async () => {
      await requestApi("/auth/email-change", accepted, requestBody({
        newEmail: input.get("email"), reauthProof: input.get("password"), locale,
      }, persona));
      form.reset();
      setSent(true);
    });
  }

  function changePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form=event.currentTarget, input=new FormData(form);
    if(input.get("newPassword")!==input.get("confirmPassword")){rejectPassword(form,"confirmPassword",text.mismatch);return}
    if(!newPasswordSchema.safeParse(input.get("newPassword")).success){rejectPassword(form,"newPassword",dictionary(locale)["password.requirements"]);return}
    if(input.get("currentPassword")===input.get("newPassword")){rejectPassword(form,"newPassword",dictionary(locale)["password.sameAsCurrent"]);return}
    if(pending||confirmation.current)return;
    confirmationAccepted.current=false;
    confirmation.current={form,input};
    confirmationOpener.current=document.activeElement instanceof HTMLElement?document.activeElement:null;
    setConfirmOpen(true);
  }
  async function confirmPasswordChange(){
    const captured=confirmation.current;
    if(!captured||pending||!captured.form.isConnected)return;
    const {form,input}=captured;
    confirmationAccepted.current=true;
    confirmation.current=null;
    setConfirmOpen(false);
    await run("password",async()=>{
      const response=await fetch("/api/v1/auth/password-change",{...requestBody({currentPassword:input.get("currentPassword"),newPassword:input.get("newPassword")},persona),cache:"no-store"});
      if(!response.ok){
        const body=await response.json().catch(()=>null);
        const failure=body?.error;
        const key=failure?.fields?.currentPassword==="password.wrongCurrent" ? "password.wrongCurrent"
          : failure?.fields?.newPassword==="password.rejected" ? "password.rejected"
          : failure?.fields?.newPassword ? "password.requirements"
          : failure?.messageKey??"error.unavailable";
        if(failure?.fields?.currentPassword==="password.wrongCurrent")setInvalidField("currentPassword");
        else if(failure?.fields?.newPassword)setInvalidField("newPassword");
        throw new ApiResponseError(response.status,failure?.code??"unavailable",key);
      }
      form.reset();
      chatDrafts.clear();
      await Promise.allSettled([discardAttendanceDrafts(),detachBrowserPush(false)]);
      setPasswordChanged(true);
    });
  }

  const title=passwordChanged||action==="password"?text.passwordChange:action==="email"?text.address:text.security;
  const heading=backHref?<header className="security-task-header">
    <Link className="plain-button more-back-link" href={backHref}><Icon name="back"/>{dictionary(locale).back}</Link>
    <h1>{title}</h1>
    <Link className="brand security-brand" href={`/${locale}`} aria-label={dictionary(locale).school}><Image src="/school-192.png" width={32} height={32} alt=""/></Link>
  </header>:null;

  if (passwordChanged) return (
    <>{heading}<section className="auth-card">
      {!heading&&<h1>{text.passwordChange}</h1>}
      <div className="auth-form">
        <p role="status">{dictionary(locale)["password.changed"]}</p>
        <Link className="primary-button" href={`/${locale}/account/sign-in`}>{dictionary(locale)["password.continue"]}</Link>
      </div>
    </section></>
  );

  return (
    <>{heading}<section className="auth-card">
      {!heading&&<h1>{title}</h1>}
      {action!=="password" && <form className="auth-form" method="post" onSubmit={changeEmail} aria-busy={pendingAction==="email"}>
        {action!=="email"&&<h2>{text.address}</h2>}
        <div className="account-preference-field"><label htmlFor="change-newEmail">{text.newEmail}</label><input id="change-newEmail" name="email" type="email" dir="ltr" autoCapitalize="none" spellCheck={false} autoComplete="email" aria-invalid={invalidField==="newEmail"} aria-describedby={invalidField==="newEmail"?"change-email-error":undefined} required />{failure&&invalidField==="newEmail"&&<p id="change-email-error" role="alert">{failure}</p>}</div>
        <div className="account-preference-field"><label htmlFor="change-reauthProof">{text.currentPassword}</label><PasswordField locale={locale} id="change-reauthProof" name="password" aria-invalid={invalidField==="reauthProof"} aria-describedby={invalidField==="reauthProof"?"change-email-error":undefined} autoComplete="current-password" disabled={pending} required maxLength={1024}/>{failure&&invalidField==="reauthProof"&&<p id="change-email-error" role="alert">{failure}</p>}</div>
        <p>{text.emailNotice}</p>
        <NativeActionGroup><NativeButton type="submit" variant="primary" disabled={sent||pending} busy={pendingAction==="email"} busyLabel={dictionary(locale).loading}>{text.send}</NativeButton></NativeActionGroup>
        {sent && <p role="status">{text.emailPending}</p>}
      </form>}
      {action!=="email" && <form className="auth-form" method="post" onSubmit={changePassword} aria-busy={pendingAction==="password"}>
        {action!=="password"&&<h2>{text.passwordChange}</h2>}
        <div className="account-preference-field"><label htmlFor="change-currentPassword">{text.currentPassword}</label><PasswordField locale={locale} id="change-currentPassword" name="currentPassword" aria-invalid={invalidField==="currentPassword"} aria-describedby={invalidField==="currentPassword"?"change-password-error":undefined} autoComplete="current-password" maxLength={1024} disabled={pending} required/>{failure&&invalidField==="currentPassword"&&<p id="change-password-error" role="alert">{failure}</p>}</div>
        <div className="account-preference-field"><label htmlFor="change-newPassword">{text.newPassword}</label><PasswordField locale={locale} id="change-newPassword" name="newPassword" aria-invalid={invalidField==="newPassword"} aria-describedby={invalidField==="newPassword"?"change-password-hint change-password-error":"change-password-hint"} autoComplete="new-password" minLength={newPasswordMinimum} maxLength={newPasswordMaximum} disabled={pending} required/>{failure&&invalidField==="newPassword"&&<p id="change-password-error" role="alert">{failure}</p>}<PasswordChecklist locale={locale} id="change-password-hint" passwordName="newPassword" confirmationName="confirmPassword"/></div>
        <div className="account-preference-field"><label htmlFor="change-confirmPassword">{text.repeat}</label><PasswordField locale={locale} id="change-confirmPassword" name="confirmPassword" aria-invalid={invalidField==="confirmPassword"} aria-describedby={invalidField==="confirmPassword"?"change-password-hint-match change-password-error":"change-password-hint-match"} autoComplete="new-password" minLength={newPasswordMinimum} maxLength={newPasswordMaximum} disabled={pending} required/>{failure&&invalidField==="confirmPassword"&&<p id="change-password-error" role="alert">{failure}</p>}</div>
        <p>{text.passwordNotice}</p>
        <NativeActionGroup><NativeButton type="submit" variant="primary" disabled={pending} busy={pendingAction==="password"} busyLabel={dictionary(locale).pending}>{text.passwordChange}</NativeButton></NativeActionGroup>
      </form>}
      {failure&&!invalidField&&<p role="alert">{failure}</p>}
      {action!=="email"&&<NativeOverlay open={confirmOpen} trigger={confirmationOpener} restoreFallback onDismiss={cancelConfirmation} shouldRestoreFocus={()=>!confirmationAccepted.current||!invalidField}
        className={confirmationStyles.discardConfirmation} aria-label={text.passwordChange} aria-describedby="password-confirmation-notice">
        <p id="password-confirmation-notice">{text.passwordNotice}</p>
        <NativeActionGroup>
          <NativeButton autoFocus onClick={cancelConfirmation}>{locale==="ar"?"إلغاء":"Abbrechen"}</NativeButton>
          <NativeButton variant="primary" onClick={()=>void confirmPasswordChange()}>{text.passwordChange}</NativeButton>
        </NativeActionGroup>
      </NativeOverlay>}
    </section></>
  );
}

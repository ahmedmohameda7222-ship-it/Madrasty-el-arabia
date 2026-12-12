"use client";

import {NativeActionGroup,NativeButton} from "@/ui/NativeControls";
import Link from "next/link";
import Image from "next/image";
import {Icon} from "@/ui/Icon";
import { useState, type FormEvent } from "react";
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
  const requesting = action === "recover" && !token;
  const title = { recover: text.reset, email: text.address, activate: text.activate }[action];

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const input = new FormData(event.currentTarget);
    if (token && action !== "email") {
      if (input.get("password") !== input.get("confirmPassword")) { setFailure(text.mismatch); return; }
      if (!newPasswordSchema.safeParse(input.get("password")).success) {
        setFailure(dictionary(locale)["password.requirements"]); return;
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
          throw new ApiResponseError(response.status, failure?.code ?? "unavailable", key);
        }
        history.replaceState(null, "", location.pathname);
      }
      setDone(true);
    } catch (error) {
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
          {requesting && <label>{text.email}<input name="email" type="email" dir="ltr" autoCapitalize="none" spellCheck={false} autoComplete="email" required /></label>}
          {token && action !== "email" && <><div className="account-preference-field"><label htmlFor="recovery-new-password">{text.newPassword}</label><PasswordField locale={locale} id="recovery-new-password" name="password" aria-describedby="recovery-password-hint" autoComplete="new-password" minLength={newPasswordMinimum} maxLength={newPasswordMaximum} disabled={pending} required /></div>
          <p id="recovery-password-hint">{dictionary(locale)["password.requirements"]}</p>
          <div className="account-preference-field"><label htmlFor="recovery-confirm-password">{text.repeat}</label><PasswordField locale={locale} id="recovery-confirm-password" name="confirmPassword" autoComplete="new-password" minLength={newPasswordMinimum} maxLength={newPasswordMaximum} disabled={pending} required /></div></>}
          {failure && <p role="alert">{failure}</p>}
          <NativeActionGroup><NativeButton type="submit" variant="primary" busy={pending} busyLabel={dictionary(locale).loading}>{requesting ? text.send : text.confirm}</NativeButton></NativeActionGroup>
        </form>
      ) : <p role="alert">{text.expired}</p>}
    </section>
  );
}

export function AccountSecurity({ locale, persona, action, backHref }: { locale: Locale; persona: Persona; action?: "email" | "password"; backHref?:string }) {
  const text = labels[locale];
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState("");
  const [sent, setSent] = useState(false);
  const [passwordChanged, setPasswordChanged] = useState(false);
  async function run(action: () => Promise<void>) {
    setPending(true);
    setFailure("");
    try { await action(); } catch (error) { setFailure(message(locale, error)); }
    finally { setPending(false); }
  }

  async function changeEmail(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const input = new FormData(form);
    await run(async () => {
      await requestApi("/auth/email-change", accepted, requestBody({
        newEmail: input.get("email"), reauthProof: input.get("password"), locale,
      }, persona));
      form.reset();
      setSent(true);
    });
  }

  async function changePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form=event.currentTarget, input=new FormData(form);
    if(input.get("newPassword")!==input.get("confirmPassword")){setFailure(text.mismatch);return}
    if(!newPasswordSchema.safeParse(input.get("newPassword")).success){setFailure(dictionary(locale)["password.requirements"]);return}
    if(input.get("currentPassword")===input.get("newPassword")){setFailure(dictionary(locale)["password.sameAsCurrent"]);return}
    if(pending||!window.confirm(text.passwordNotice))return;
    await run(async()=>{
      const response=await fetch("/api/v1/auth/password-change",{...requestBody({currentPassword:input.get("currentPassword"),newPassword:input.get("newPassword")},persona),cache:"no-store"});
      if(!response.ok){
        const body=await response.json().catch(()=>null);
        const failure=body?.error;
        const key=failure?.fields?.currentPassword==="password.wrongCurrent" ? "password.wrongCurrent"
          : failure?.fields?.newPassword==="password.rejected" ? "password.rejected"
          : failure?.fields?.newPassword ? "password.requirements"
          : failure?.messageKey??"error.unavailable";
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
      {action!=="password" && <form className="auth-form" method="post" onSubmit={changeEmail}>
        {action!=="email"&&<h2>{text.address}</h2>}
        <label>{text.newEmail}<input name="email" type="email" dir="ltr" autoCapitalize="none" spellCheck={false} autoComplete="email" required /></label>
        <div className="account-preference-field"><label htmlFor="email-current-password">{text.currentPassword}</label><PasswordField locale={locale} id="email-current-password" name="password" autoComplete="current-password" disabled={pending} required maxLength={1024}/></div>
        <p>{text.emailNotice}</p>
        <NativeActionGroup><NativeButton type="submit" variant="primary" disabled={sent} busy={pending} busyLabel={dictionary(locale).loading}>{text.send}</NativeButton></NativeActionGroup>
        {sent && <p role="status">{text.emailPending}</p>}
      </form>}
      {action!=="email" && <form className="auth-form" method="post" onSubmit={changePassword}>
        {action!=="password"&&<h2>{text.passwordChange}</h2>}
        <div className="account-preference-field"><label htmlFor="change-currentPassword">{text.currentPassword}</label><PasswordField locale={locale} id="change-currentPassword" name="currentPassword" autoComplete="current-password" maxLength={1024} disabled={pending} required/></div>
        <div className="account-preference-field"><label htmlFor="change-newPassword">{text.newPassword}</label><PasswordField locale={locale} id="change-newPassword" name="newPassword" aria-describedby="change-password-hint" autoComplete="new-password" minLength={newPasswordMinimum} maxLength={newPasswordMaximum} disabled={pending} required/></div>
        <p id="change-password-hint">{dictionary(locale)["password.requirements"]}</p>
        <div className="account-preference-field"><label htmlFor="change-confirmPassword">{text.repeat}</label><PasswordField locale={locale} id="change-confirmPassword" name="confirmPassword" autoComplete="new-password" minLength={newPasswordMinimum} maxLength={newPasswordMaximum} disabled={pending} required/></div>
        <p>{text.passwordNotice}</p>
        <NativeActionGroup><NativeButton type="submit" variant="primary" busy={pending} busyLabel={dictionary(locale).loading}>{text.passwordChange}</NativeButton></NativeActionGroup>
      </form>}
      {failure && <p role="alert">{failure}</p>}
    </section></>
  );
}

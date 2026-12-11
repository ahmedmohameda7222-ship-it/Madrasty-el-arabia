"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { z } from "zod";
import { type Persona, type Locale } from "@madrasty/contracts";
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
    passwordChange: "تغيير كلمة السر", repeat: "تأكيد كلمة السر الجديدة", mismatch: "كلمتا السر غير متطابقتين.", passwordNotice: "بعد التغيير ستحتاج لتسجيل الدخول من جديد. قد تُحذف المسودات غير المرسلة.", emailPending: "أُرسل طلب التغيير. أكّد الرابط في كل من البريد القديم والجديد.", emailNotice: "يلزم تأكيد العنوان القديم والجديد قبل اكتمال التغيير.", address: "تغيير البريد الإلكتروني", activated: "الحساب جاهز لتسجيل الدخول", expired: "الرابط غير متاح. اطلب رابطًا جديدًا.",
  },
  de: {
    security: "Kontosicherheit", reset: "Passwort zurücksetzen", activate: "Verwaltungskonto aktivieren",
    email: "E-Mail-Adresse", newEmail: "Neue E-Mail-Adresse", newPassword: "Neues Passwort",
    currentPassword: "Aktuelles Passwort", send: "Link senden", sent: "Falls das Konto verfügbar ist, erhalten Sie einen Link per E-Mail.",
    confirm: "Bestätigen", signin: "Anmelden", verified: "Verifiziert",
    passwordChange: "Passwort ändern", repeat: "Neues Passwort bestätigen", mismatch: "Die Passwörter stimmen nicht überein.", passwordNotice: "Nach der Änderung melden Sie sich erneut an. Nicht gesendete Entwürfe können verloren gehen.", emailPending: "Änderung angefordert. Bestätigen Sie den Link in beiden Postfächern.", emailNotice: "Bestätigen Sie die bisherige und die neue E-Mail-Adresse, um die Änderung abzuschließen.", address: "E-Mail-Adresse ändern", activated: "Sie können sich jetzt anmelden", expired: "Der Link ist ungültig. Fordern Sie einen neuen Link an.",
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
        if (!response.ok) throw new ApiResponseError(response.status, "invalid_link",
          response.status >= 500 ? "error.unavailable" : "error.validation");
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
          <p role="status">{requesting ? text.sent : action === "email" ? text.verified : text.activated}</p>
          <Link href={`/${locale}/account/sign-in`}>{text.signin}</Link>
        </div>
      ) : (token || requesting) ? (
        <form className="auth-form" method="post" onSubmit={submit} aria-busy={pending}>
          {requesting && <label>{text.email}<input name="email" type="email" autoComplete="email" required /></label>}
          {token && action !== "email" && <div className="account-preference-field"><label htmlFor="recovery-new-password">{text.newPassword}</label><PasswordField locale={locale} id="recovery-new-password" name="password" autoComplete="new-password" minLength={12} maxLength={128} disabled={pending} required /></div>}
          {failure && <p role="alert">{failure}</p>}
          <button className="primary-button" disabled={pending}>{requesting ? text.send : text.confirm}</button>
        </form>
      ) : <p role="alert">{text.expired}</p>}
    </section>
  );
}

export function AccountSecurity({ locale, persona, action }: { locale: Locale; persona: Persona; action?: "email" | "password" }) {
  const text = labels[locale];
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState("");
  const [sent, setSent] = useState(false);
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
    if(pending||!window.confirm(text.passwordNotice))return;
    await run(async()=>{
      const response=await fetch("/api/v1/auth/password-change",{...requestBody({currentPassword:input.get("currentPassword"),newPassword:input.get("newPassword")},persona),cache:"no-store"});
      if(!response.ok){
        const body=await response.json().catch(()=>null);
        throw new ApiResponseError(response.status,body?.error?.code??"unavailable",body?.error?.messageKey??"error.unavailable");
      }
      form.reset();
      chatDrafts.clear();
      await Promise.allSettled([discardAttendanceDrafts(),detachBrowserPush(false)]);
      window.location.replace(`/${locale}/account/sign-in?passwordChanged=1`);
    });
  }

  return (
    <section className="auth-card">
      <h1>{action==="email"?text.address:action==="password"?text.passwordChange:text.security}</h1>
      {action!=="password" && <form className="auth-form" method="post" onSubmit={changeEmail}>
        <h2>{text.address}</h2>
        <label>{text.newEmail}<input name="email" type="email" dir="ltr" autoComplete="email" required /></label>
        <div className="account-preference-field"><label htmlFor="email-current-password">{text.currentPassword}</label><PasswordField locale={locale} id="email-current-password" name="password" autoComplete="current-password" disabled={pending} required maxLength={1024}/></div>
        <p>{text.emailNotice}</p>
        <button className="primary-button" disabled={pending || sent}>{text.send}</button>
        {sent && <p role="status">{text.emailPending}</p>}
      </form>}
      {action!=="email" && <form className="auth-form" method="post" onSubmit={changePassword}>
        <h2>{text.passwordChange}</h2>
        <div className="account-preference-field"><label htmlFor="change-currentPassword">{text.currentPassword}</label><PasswordField locale={locale} id="change-currentPassword" name="currentPassword" autoComplete="current-password" maxLength={1024} disabled={pending} required/></div>
        <div className="account-preference-field"><label htmlFor="change-newPassword">{text.newPassword}</label><PasswordField locale={locale} id="change-newPassword" name="newPassword" autoComplete="new-password" minLength={12} maxLength={128} disabled={pending} required/></div>
        <div className="account-preference-field"><label htmlFor="change-confirmPassword">{text.repeat}</label><PasswordField locale={locale} id="change-confirmPassword" name="confirmPassword" autoComplete="new-password" minLength={12} maxLength={128} disabled={pending} required/></div>
        <p>{text.passwordNotice}</p>
        <button className="primary-button" disabled={pending}>{text.passwordChange}</button>
      </form>}
      {failure && <p role="alert">{failure}</p>}
    </section>
  );
}

"use client";

import { NativeButton } from "@/ui/NativeControls";
import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  activatedInvitationSchema, batchChoiceSchema, batchOutputSchema, invitationSchema, invitationToken,
  newPasswordMinimum, newPasswordMaximum, newPasswordSchema, providerInviteProof, type Invitation, type Locale,
} from "@madrasty/contracts";
import { ApiResponseError, requestApi } from "@/api/client";
import { useAdminCommand } from "@/api/commands";
import { dictionary, localizedError } from "@/i18n";
import { webHeaders } from "./SessionControls";
import {PasswordField} from "./PasswordField";

const names = {
  ar: {
    title: "الدعوات", invited: "دعوة إلى مدرستي العربية", continue: "متابعة الدعوة",
    newPassword: "كلمة سر جديدة", repeat: "تأكيد كلمة السر", activate: "تفعيل الحساب",
    current: "عندي حساب بالفعل", email: "البريد الإلكتروني", password: "كلمة السر", verify: "تأكيد الدعوة",
    expired: "الدعوة غير متاحة. تواصل مع المدرسة لطلب رابط جديد.", success: "تم تفعيل الدعوة. سجّل الدخول للمتابعة.",
    signIn: "تسجيل الدخول", mismatch: "كلمتا السر غير متطابقتين.",
    staff: "دعوة مدرس", name: "الاسم", language: "لغة المراسلات", send: "جدولة إرسال الدعوة",
    guardian: "ولي أمر", teacher: "مدرس", batch: "دعوات ملف الأسر", select: "اختر المستلمين",
    pending: "صالحة للتفعيل", expiredState: "منتهية", replaced: "مستبدلة", revoked: "ملغاة", activated: "مفعّلة",
    queued: "في قائمة الإرسال", sent: "قبلها مزود البريد", bounced: "ارتدت", ready: "جاهزة", any: "الكل",
    reissue: "إعادة إصدار", correct: "عنوان مصحح (اختياري)", save: "تأكيد", more: "عرض المزيد",
    done: "تمت جدولة الدعوة.", batchQueued: "دعوات جديدة", alreadyPending: "دعوات صالحة موجودة بالفعل",
  },
  de: {
    title: "Einladungen", invited: "Einladung zu Madrasty El Arabia", continue: "Einladung öffnen",
    newPassword: "Neues Passwort", repeat: "Passwort bestätigen", activate: "Konto aktivieren",
    current: "Ich habe bereits ein Konto", email: "E-Mail-Adresse", password: "Passwort", verify: "Einladung bestätigen",
    expired: "Die Einladung ist nicht verfügbar. Bitten Sie die Schule um einen neuen Link.",
    success: "Die Einladung wurde aktiviert. Melden Sie sich an.",
    signIn: "Anmelden", mismatch: "Die Passwörter stimmen nicht überein.",
    staff: "Lehrkraft einladen", name: "Name", language: "Sprache für Mitteilungen", send: "Einladung zum Versand vormerken",
    guardian: "Sorgeberechtigte", teacher: "Lehrkraft", batch: "Einladungen aus dem Familienimport", select: "Empfänger auswählen",
    pending: "Aktivierbar", expiredState: "Abgelaufen", replaced: "Ersetzt", revoked: "Widerrufen", activated: "Aktiviert",
    queued: "In der Warteschlange", sent: "Vom E-Mail-Anbieter angenommen", bounced: "Unzustellbar", ready: "Bereit", any: "Alle",
    reissue: "Neu ausstellen", correct: "Korrigierte Adresse (optional)", save: "Bestätigen", more: "Weitere anzeigen",
    done: "Die Einladung wurde vorgemerkt.", batchQueued: "Neue Einladungen", alreadyPending: "Gültige Einladungen vorhanden",
  },
} as const;

function failure(locale: Locale, error: unknown) {
  return error instanceof ApiResponseError ? localizedError(locale, error.messageKey) : dictionary(locale)["error.unavailable"];
}

export function InvitationLanding({ locale }: { locale: Locale }) {
  const text = names[locale];
  const [initialized, setInitialized] = useState(false);
  const [secret, setSecret] = useState<{ token: string; proof?: string }>();
  const [open, setOpen] = useState(false);
  const [existing, setExisting] = useState(false);
  const [completed, setCompleted] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [invalidField, setInvalidField] = useState<"email" | "password" | "repeat" | null>(null);
  const attempt = useRef<string | undefined>(undefined);
  useEffect(()=>{
    if(!pending&&invalidField)document.getElementById(`invite-${invalidField}`)?.focus();
  },[pending,invalidField]);
  useEffect(() => {
    const params = new URLSearchParams(window.location.hash.slice(1));
    const token = invitationToken.safeParse(params.get("token"));
    const proof = providerInviteProof.safeParse(params.get("proof"));
    if (token.success) setSecret({ token: token.data, proof: proof.success ? proof.data : undefined });
    if (window.location.hash) window.history.replaceState(window.history.state, "", window.location.pathname);
    setInitialized(true);
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!secret) return;
    const form = event.currentTarget;
    const fields = new FormData(form);
    setInvalidField(null);
    if (!existing && fields.get("password") !== fields.get("repeat")) { setError(text.mismatch); setInvalidField("repeat"); form.querySelector<HTMLInputElement>('input[name="repeat"]')?.focus(); return; }
    if (!existing && !newPasswordSchema.safeParse(fields.get("password")).success) { setError(dictionary(locale)["password.requirements"]); setInvalidField("password"); form.querySelector<HTMLInputElement>('input[name="password"]')?.focus(); return; }
    const key = attempt.current ?? crypto.randomUUID();
    attempt.current = key;
    setPending(true); setError("");
    try {
      await requestApi(existing || !secret.proof ? "/invitations/existing" : "/invitations/activate",
        activatedInvitationSchema, {
          method: "POST", headers: { ...webHeaders(), "Idempotency-Key": key },
          body: JSON.stringify({ token: secret.token, password: fields.get("password"),
            ...(existing || !secret.proof ? { email: fields.get("email") } : { proof: secret.proof }) }),
        });
      setSecret(undefined);
      setCompleted(true);
    } catch (cause) {
      if (cause instanceof ApiResponseError && [401,403,404].includes(cause.status)) setError(text.expired);
      else {
        if(cause instanceof ApiResponseError&&cause.code==="validation"){
          if(existing&&cause.fields?.email)setInvalidField("email");
          else if(cause.fields?.password)setInvalidField("password");
        }
        setError(failure(locale, cause));
      }
    } finally { setPending(false); }
  }

  const signin = <Link className="plain-button" href={`/${locale}/account/sign-in`}>{text.signIn}</Link>;
  return <section className="auth-card">
    <h1>{text.invited}</h1>
    {completed ? <div className="auth-form"><p role="status">{existing ? text.success : dictionary(locale)["password.created"]}</p><Link className="primary-button" href={`/${locale}/account/sign-in`}>{dictionary(locale)["password.continue"]}</Link></div>
      : !initialized ? <div className="auth-form"><p role="status">{dictionary(locale).loading}</p></div>
      : !secret ? <div className="auth-form"><p role="alert">{text.expired}</p>{signin}</div>
      : !open ? <div className="auth-form"><NativeButton variant="primary" onClick={() => { setOpen(true); setExisting(!secret.proof); }}>{text.continue}</NativeButton></div>
      : <div className="auth-form">
        <form className="auth-form" method="post" onSubmit={submit} aria-busy={pending} key={String(existing)}>
          {existing && <div className="account-preference-field"><label htmlFor="invite-email">{text.email}</label><input id="invite-email" name="email" type="email" dir="ltr" inputMode="email" autoCapitalize="none" spellCheck={false} required autoComplete="username" aria-invalid={invalidField==="email"} aria-describedby={error&&(!invalidField||invalidField==="email")?"invite-error":undefined}/>{error&&invalidField==="email"&&<p id="invite-error" role="alert">{error}</p>}</div>}
          <div className="account-preference-field"><label htmlFor="invite-password">{existing ? text.password : text.newPassword}</label><PasswordField locale={locale} id="invite-password" name="password" required disabled={pending}
            aria-invalid={invalidField === "password"} aria-describedby={[existing?undefined:"invite-password-hint",error&&(!invalidField||invalidField==="password")?"invite-error":undefined].filter(Boolean).join(" ")||undefined} minLength={existing ? 1 : newPasswordMinimum} maxLength={existing ? 1024 : newPasswordMaximum} autoComplete={existing ? "current-password" : "new-password"} />{error && invalidField === "password" && <p id="invite-error" role="alert">{error}</p>}{!existing && <p id="invite-password-hint">{dictionary(locale)["password.requirements"]}</p>}</div>
          {!existing && <div className="account-preference-field"><label htmlFor="invite-repeat">{text.repeat}</label><PasswordField locale={locale} id="invite-repeat" name="repeat" aria-invalid={invalidField === "repeat"} aria-describedby={invalidField==="repeat"?"invite-error":undefined} required disabled={pending} minLength={newPasswordMinimum} maxLength={newPasswordMaximum} autoComplete="new-password" />{error && invalidField === "repeat" && <p id="invite-error" role="alert">{error}</p>}</div>}
          {error && !invalidField && <p id="invite-error" role="alert">{error}</p>}
          <NativeButton type="submit" variant="primary" busy={pending} busyLabel={dictionary(locale).loading}>{existing ? text.verify : text.activate}</NativeButton>
        </form>
        {!existing && <button className="plain-button" disabled={pending} onClick={() => { setExisting(true); setError(""); setInvalidField(null); }}>{text.current}</button>}
      </div>}
  </section>;
}

const list = invitationSchema.array();
const choices = batchChoiceSchema.array();

export function InviteWorkspace({ locale, guardians, batchId, invitationId }: {
  locale: Locale; guardians: boolean; batchId?: string; invitationId?: string;
}) {
  const text = names[locale], command = useAdminCommand();
  const [rows, setRows] = useState<Invitation[]>([]);
  const [available, setAvailable] = useState<import("zod").infer<typeof choices>>([]);
  const [selected, setSelected] = useState<string[]>([]);
  const [next, setNext] = useState<string>();
  const [recipientNext, setRecipientNext] = useState<string>();
  const [filter, setFilter] = useState("");
  const [generation, setGeneration] = useState(0);
  const [pending, setPending] = useState(false);
  const [pendingAction, setPendingAction] = useState<"recipients" | "batch" | "list" | "reissue">();
  const [error, setError] = useState("");
  const [saved, setSaved] = useState("");
  const [change, setChange] = useState<Invitation>();

  const endpoint = `/invitations?limit=25${invitationId ? `&id=${invitationId}` : ""}${filter ? `&status=${filter}` : ""}${batchId ? `&batchId=${batchId}` : ""}` as const;
  useEffect(() => {
    const cancel = new AbortController();
    requestApi(endpoint, list, { signal: cancel.signal }).then(({ data, meta }) => { setRows(data); setNext(meta?.nextCursor); })
      .catch((error) => { if (!cancel.signal.aborted) setError(failure(locale,error)); });
    if (batchId && guardians) requestApi(`/invitations/batches/${batchId}?limit=50`, choices, { signal: cancel.signal })
      .then(({ data, meta }) => { setAvailable(data); setRecipientNext(meta?.nextCursor); })
      .catch((error) => { if (!cancel.signal.aborted) setError(failure(locale,error)); });
    return () => cancel.abort();
  }, [batchId, endpoint, guardians, generation]);

  async function run(kind: NonNullable<typeof pendingAction>, action: () => Promise<void>) {
    setPendingAction(kind); setPending(true); setError(""); setSaved("");
    try { await action(); }
    catch (cause) { setError(failure(locale, cause)); }
    finally { setPending(false); setPendingAction(undefined); }
  }


  const status = (row: Invitation) => row.validity === "expired" ? text.expiredState : text[row.validity];

  return <>
    <h1>{text.title}</h1>
    {batchId && guardians && <section className="auth-card">
      <h2>{text.batch}</h2><p>{text.select}</p>
      <div className="auth-form">{available.map((option) => <label key={option.id} className="access-check">
        <input type="checkbox" checked={selected.includes(option.id)} disabled={pending}
          onChange={(event) => setSelected(event.target.checked ? [...selected, option.id] : selected.filter((id) => id !== option.id))} />
        <bdi>{option.name}</bdi><bdi dir="ltr">{option.email}</bdi><bdi>{option.locale}</bdi>
      </label>)}</div>
      {recipientNext && <NativeButton disabled={pending} busy={pending && pendingAction === "recipients"} busyLabel={dictionary(locale).loading} onClick={() => void run("recipients", async () => {
        const page = await requestApi(`/invitations/batches/${batchId}?cursor=${recipientNext}&limit=50`, choices);
        setAvailable([...available, ...page.data]); setRecipientNext(page.meta?.nextCursor);
      })}>{text.more}</NativeButton>}
      <NativeButton variant="primary" disabled={pending || selected.length === 0 || selected.length > 100} busy={pending && pendingAction === "batch"} busyLabel={dictionary(locale).pending} onClick={() => void run("batch", async () => {
        const receipt = await command("/invitations/batches", "POST", { committedBatchId: batchId, recipientIds: selected }, batchOutputSchema);
        setSelected([]); setGeneration(generation + 1);
        setSaved(`${text.batchQueued} ${receipt.issued} · ${text.alreadyPending} ${receipt.alreadyPending}`);
      })}>{text.send} · {selected.length}</NativeButton>
    </section>}


    <section className="auth-card">
      <div className="auth-form">
        <label>{dictionary(locale).more}<select aria-label={text.title} value={filter} onChange={(event) => {
          setRows([]); setFilter(event.target.value); setChange(undefined);
        }}>
          <option value="">{text.any}</option>
          {(["pending","expired","replaced","revoked","activated"] as const).map((value) =>
            <option key={value} value={value}>{value === "expired" ? text.expiredState : text[value]}</option>)}
        </select></label>
        {rows.length === 0 && <p>{dictionary(locale).empty}</p>}
        <ul className="group-list">{rows.map((row) => <li key={row.id} className="group-row">
          <bdi dir="ltr">{row.email}</bdi><span>{text[row.kind]} · {status(row)} · {text[row.delivery]}</span>
          {["pending","expired"].includes(row.validity) && <button className="plain-button" disabled={pending} onClick={() => setChange(row)}>{text.reissue}</button>}
        </li>)}</ul>
        {next && <NativeButton disabled={pending} busy={pending && pendingAction === "list"} busyLabel={dictionary(locale).loading} onClick={() => void run("list", async () => {
          const page = await requestApi(`${endpoint}&cursor=${next}`, list);
          setRows([...rows, ...page.data]); setNext(page.meta?.nextCursor);
        })}>{text.more}</NativeButton>}
      </div>
      {change && <form className="auth-form" key={change.id} onSubmit={(event) => {
        event.preventDefault();
        const input = new FormData(event.currentTarget).get("email");
        void run("reissue", async () => {
          await command(`/invitations/${change.id}/reissue`, "POST",
            { revision: change.revision, ...(input && { correctedEmail: input }) }, invitationSchema);
          setChange(undefined); setSaved(text.done); setGeneration(generation + 1);
        });
      }}>
        <h2>{text.reissue}</h2>
        <p><bdi dir="ltr">{change.email}</bdi></p>
        <label>{text.correct}<input name="email" type="email" dir="ltr" /></label>
        <NativeButton type="submit" variant="primary" disabled={pending} busy={pending && pendingAction === "reissue"} busyLabel={dictionary(locale).pending}>{text.save}</NativeButton>
        <button type="button" className="plain-button" onClick={() => setChange(undefined)}>{dictionary(locale).close}</button>
      </form>}
    </section>
    {error && <p role="alert">{error}</p>}
    {saved && <p role="status">{saved}</p>}
  </>;
}

export function InviteGuardianButton({ locale, id, correspondenceLocale }: { locale: Locale; id: string; correspondenceLocale: Locale }) {
  const text = names[locale], send = useAdminCommand();
  const [working, setWorking] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  return <>
    <button className="plain-button" disabled={working} onClick={() => {
      setWorking(true); setStatus(""); setError("");
      void send("/invitations", "POST", { recipientId: id, kind: "guardian", locale: correspondenceLocale }, invitationSchema)
        .then(() => setStatus(text.done)).catch((cause) => setError(failure(locale, cause))).finally(() => setWorking(false));
    }}>{text.send}</button>
    {status && <p role="status">{status}</p>}
    {error && <p role="alert">{error}</p>}
  </>;
}

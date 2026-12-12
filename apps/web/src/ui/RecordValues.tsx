"use client";

import { useEffect, useRef, useState } from "react";
import { NativeButton, NativeIconButton } from "./NativeControls";
import type { Locale } from "@madrasty/contracts";
import { dictionary } from "@/i18n";

export function formatSchoolDate(value: string, locale: Locale) {
  return new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeZone: "UTC" })
    .format(new Date(`${value}T00:00:00Z`));
}

export function formatMoney(minorUnits: number, currency: string, locale: Locale) {
  const format = new Intl.NumberFormat(locale, { style: "currency", currency });
  return format.format(minorUnits / 10 ** (format.resolvedOptions().maximumFractionDigits ?? 2));
}

export function ConfirmedAt({ locale, value }: { locale: Locale; value: string }) {
  const formatted = new Intl.DateTimeFormat(locale, { dateStyle: "short", timeStyle: "short" }).format(new Date(value));
  return <small className="status">{dictionary(locale).confirmedAt} <time dateTime={value} style={{fontVariantNumeric:"tabular-nums"}}><bdi>{formatted}</bdi></time></small>;
}

export function CopyValue({ locale, label, value, display, compact=false }: {
  locale: Locale; label: string; value: string; display?: string; compact?: boolean;
}) {
  const text = dictionary(locale);
  const [result, setResult] = useState<{value:string;message:string;failed:boolean}>();
  const sequence=useRef(0);
  const feedback=result?.value===value?result:undefined;
  useEffect(()=>{
    if(!feedback||feedback.failed)return;
    const timeout=setTimeout(()=>setResult(current=>current===feedback?undefined:current),3000);
    return()=>clearTimeout(timeout);
  },[feedback]);
  const copy = async () => {
    const attempt=++sequence.current;
    try {
      await navigator.clipboard.writeText(value);
      if(attempt===sequence.current)setResult({value,message:`${text.copied} · ${label}`,failed:false});
    } catch {
      if(attempt===sequence.current)setResult({value,message:text.copyFailed,failed:true});
    }
  };
  const CopyAction = compact ? NativeIconButton : NativeButton;
  return (
    <div className="copy-value">
      <span>{label}</span>
      <bdi dir="ltr" style={{fontVariantNumeric:"tabular-nums",overflowWrap:"anywhere"}}>{feedback?.failed ? value : display ?? value}</bdi>
      <CopyAction onClick={copy} aria-label={`${text.copy} ${label}`}>{compact?<svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/></svg>:text.copy}</CopyAction>
      <span role={feedback?.failed?"alert":"status"} className="status">{feedback?.message??""}</span>
    </div>
  );
}

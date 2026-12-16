"use client";

import { createContext, useContext, useEffect, useRef, useState, useTransition, type ReactNode } from "react";
import { dictionary } from "@/i18n";
import type { Locale } from "@madrasty/contracts";
import { NativeButton } from "./NativeControls";
import { useRouter } from "next/navigation";
import { Icon } from "./Icon";
import { ConfirmedAt } from "./RecordValues";

export type AsyncShape = "generic" | "list" | "card" | "detail" | "home" | "queue" | "directory" |
  "homework" | "finance" | "records" | "roster" | "calendar" | "month" | "timeline" | "inbox" | "media" | "settings" | "excuse" | "notifications";
const Region = createContext<AsyncShape>("generic");

export function AsyncRegion({ shape, children }: { shape: AsyncShape; children: ReactNode }) {
  return <Region.Provider value={shape}>{children}</Region.Provider>;
}

export type AsyncState =
  | { kind: "initialLoading"; shape?: AsyncShape }
  | { kind: "ready"; content: ReactNode }
  | { kind: "refreshing"; content: ReactNode; lastConfirmed?: string }
  | { kind: "stale"; content: ReactNode; lastConfirmed: string; retry: () => void }
  | { kind: "empty"; message?: string; filtered?: boolean; action?: ReactNode }
  | { kind: "error" | "offline"; retry: () => void; message?: string }
  | { kind: "offlineDraft"; content: ReactNode; lastConfirmed?: string }
  | { kind: "conflict" | "readOnly"; content: ReactNode; message?: string }
  | { kind: "forbidden"; action?: ReactNode };

// A failed server setup read must not fabricate a ready shell or authorize
// a destination. Retry re-reads the exact current route with its own session.
export function RouteReadFailure({locale,denied}:{locale:Locale;denied:boolean}){
  const router=useRouter(), labels=dictionary(locale);
  const [pending,startRetry]=useTransition();
  const active=useRef(false);
  useEffect(()=>{if(!pending)active.current=false},[pending]);
  if(denied)return <AsyncSurface locale={locale} state={{kind:"forbidden"}}/>;
  return <section className="notice" data-async-state="error">
    <p role="alert"><Icon name="warning"/>{labels.error}</p>
    <NativeButton busy={pending} busyLabel={labels.loading} onClick={()=>{
      if(active.current)return;
      active.current=true;
      startRetry(()=>router.refresh());
    }}>{labels.retry}</NativeButton>
  </section>;
}

export function AsyncSurface({ locale, state }: { locale: Locale; state: AsyncState }) {
  const text = dictionary(locale);
  const region = useContext(Region);
  if (state.kind === "initialLoading") return <ColdLoad locale={locale} shape={state.shape ?? region} />;
  if (state.kind === "forbidden") return <Forbidden locale={locale} action={state.action} />;
  if (state.kind === "empty") return (
    <div className="notice" role="status" data-async-state={state.filtered ? "filtered-empty" : "empty"}>{state.message ?? (state.filtered ? text.filteredEmpty : text.empty)}{state.action}</div>
  );
  if (state.kind === "error" || state.kind === "offline") return (
    <div className="notice" data-async-state={state.kind}>
      <p role="alert"><Icon name="warning" />{state.message ?? text[state.kind]}</p>
      <Retry locale={locale} retry={state.retry} />
    </div>
  );

  return (
    <>
      {state.kind === "refreshing" && <DelayedStatus label={text.refreshing} slowLabel={text.stillLoading} />}
      {state.kind === "stale" && (
        <div className="notice">
          <p role="status"><Icon name="warning" />{text.error}</p>
          <Retry locale={locale} retry={state.retry} />
        </div>
      )}
      {state.kind === "offlineDraft" && <p className="notice" role="status"><Icon name="clock" />{text.offlineDraft}</p>}
      {state.kind === "conflict" && <p className="notice" role="alert">{state.message ?? text.conflict}</p>}
      {state.kind === "readOnly" && <p className="notice"><Icon name="lock" />{state.message ?? text.readOnly}</p>}
      {"lastConfirmed" in state && state.lastConfirmed && (state.kind==="refreshing"
        ? <div className="screen-reader-only"><ConfirmedAt locale={locale} value={state.lastConfirmed}/></div>
        : <ConfirmedAt locale={locale} value={state.lastConfirmed}/>)}
      {"content" in state && state.content}
    </>
  );
}

const skeletonDelay = 180, slowDelay = 2500;

export function usePendingTiming() {
  const [delayed,setDelayed]=useState(false),[slow,setSlow]=useState(false);
  useEffect(()=>{
    const reveal=setTimeout(()=>setDelayed(true),skeletonDelay);
    const announce=setTimeout(()=>setSlow(true),slowDelay);
    return()=>{clearTimeout(reveal);clearTimeout(announce);};
  },[]);
  return {delayed,slow};
}

function ColdLoad({ locale, shape }: { locale: Locale; shape: AsyncShape }) {
  const text = dictionary(locale);
  const {delayed,slow}=usePendingTiming();
  return <>
    <p role="status" data-async-state="loading" className={slow ? "status" : "screen-reader-only"}>{slow ? text.stillLoading : text.loading}</p>
    {delayed&&<SkeletonLayout shape={shape}/>}
  </>;
}

export function SkeletonLayout({shape}:{shape:AsyncShape}) {
  // The actual excuse read resolves child/date and either a reason form or receipt history.
  if(shape==="excuse")return <div className="skeleton skeleton-excuse" aria-hidden="true">
    <div className="skeleton-excuse-context"><span/><span/></div>
    <div className="skeleton-excuse-reason"/><div className="skeleton-excuse-action"/>
  </div>;
  const tiles=shape==="media"?6:shape==="month"?35:shape==="calendar"?7:0;
  const rows=shape==="card"?2:shape==="generic"||shape==="month"?3:shape==="home"||shape==="finance"?3:5;
  const avatar=shape==="directory"||shape==="roster"||shape==="inbox"||shape==="notifications";
  const trailing=shape==="queue"||shape==="records"||shape==="roster"||shape==="inbox"||shape==="homework";
  return <div className={`skeleton skeleton-${shape}`} aria-hidden="true">
    {(shape==="home"||shape==="finance"||shape==="detail")&&<div className="skeleton-summary"><span/><span/></div>}
    {shape==="finance"&&<div className="skeleton-bars">{[48,68,58,82,66,74].map((height)=><span key={height} style={{blockSize:height}}/>)}</div>}
    {tiles>0&&<div className="skeleton-grid">{Array.from({length:tiles},(_,index)=><span key={index}/>)}</div>}
    {shape!=="media"&&Array.from({length:rows},(_,index)=><div className="skeleton-row" key={index}
      data-avatar={avatar||undefined} data-trailing={trailing||undefined} data-side={shape==="timeline"?(index%3===0?"end":"start"):undefined}>
      {avatar&&<i className="skeleton-avatar"/>}
      <div className="skeleton-copy"><span/><span/></div>
      {trailing&&<i className="skeleton-value"/>}
    </div>)}
  </div>;
}

function DelayedStatus({ label, slowLabel }: { label: string; slowLabel: string }) {
  const {delayed,slow}=usePendingTiming();
  return <span className="async-refresh-feedback" role="status">{slow ? slowLabel : delayed ? label : ""}</span>;
}

function Forbidden({ locale, action }: { locale: Locale; action?: ReactNode }) {
  const notice = useRef<HTMLDivElement>(null);
  useEffect(() => notice.current?.focus(), []);
  return (
    <div className="notice" data-async-state="forbidden" tabIndex={-1} ref={notice}>
      <p><Icon name="lock" />{dictionary(locale).forbidden}</p>{action}
    </div>
  );
}

function Retry({ locale, retry }: { locale: Locale; retry: () => void }) {
  return <NativeButton onClick={retry}>{dictionary(locale).retry}</NativeButton>;
}

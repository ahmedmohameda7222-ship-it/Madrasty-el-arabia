"use client";

import { useCallback,useEffect,useId,useLayoutEffect,useRef,useState,type ReactNode,type RefObject } from "react";
import type { z } from "zod";
import { childSummarySchema,type CurriculumOffering,type Locale } from "@madrasty/contracts";
import { ApiResponseError,requestApi,requestScopedRead } from "@/api/client";
import { timetableError } from "@/features/school/timetable/shared";
import { useAccountScope } from "@/ui/AccountScope";
import { AsyncSurface } from "@/ui/AsyncSurface";
import { Icon } from "@/ui/Icon";
import { NativeActionGroup,NativeButton } from "@/ui/NativeControls";
import { dictionary } from "@/i18n";
import { NativeOverlay } from "@/ui/NativeOverlays";
import { guardHistoryExit } from "@/ui/history-exit";

const denied=(error:unknown)=>error instanceof ApiResponseError&&[401,403,404].includes(error.status);

type AcademicGuardianChildren=z.infer<typeof childSummarySchema>[];
export type AcademicDraftExitGate={pending:boolean;dirty:boolean;requestExit:(action:()=>void,origin?:HTMLElement|null,keepOwner?:boolean)=>void};

export async function loadAcademicGuardianChildren(path:`/${string}`,read:(path:`/${string}`)=>ReturnType<typeof requestApi<AcademicGuardianChildren>>){
  const result:AcademicGuardianChildren=[],seen=new Set<string>(),cursors=new Set<string>();
  let next:`/${string}`|undefined=path;
  while(next){
    const {data,meta}=await read(next);
    for(const child of data){
      if(seen.has(child.id))throw new ApiResponseError(422,"unavailable","error.unavailable");
      seen.add(child.id);result.push(child);
    }
    const cursor=meta?.nextCursor;
    if(cursor&&cursors.has(cursor))throw new ApiResponseError(422,"unavailable","error.unavailable");
    if(cursor)cursors.add(cursor);
    next=cursor?`/me/children?limit=100&cursor=${encodeURIComponent(cursor)}`:undefined;
  }
  return result;
}

export function useAcademicDraftExit({locale,gate,active,dirty,busy,flight,pendingNote,beforeHistoryBack,ownerRestoresFocusOnDiscard=false}:{
  locale:Locale;gate:RefObject<AcademicDraftExitGate|null>;active:boolean;dirty:boolean;busy:boolean;flight:RefObject<boolean>;pendingNote:()=>void;beforeHistoryBack?:()=>void;ownerRestoresFocusOnDiscard?:boolean;
}){
  const [asking,setAsking]=useState<{action:()=>void;keepOwner:boolean}>();
  const trigger=useRef<HTMLElement|null>(null),detach=useRef<(() => void)|null>(null),exiting=useRef(false);
  const skipDiscardRestore=useRef(false);
  const id=useId(),note=useRef(pendingNote),onTraversal=useRef(beforeHistoryBack);
  note.current=pendingNote;onTraversal.current=beforeHistoryBack;
  const requestExit=useCallback((action:()=>void,origin?:HTMLElement|null,keepOwner=false)=>{
    if(flight.current){note.current();return;}
    if(!dirty){action();return;}
    skipDiscardRestore.current=false;
    trigger.current=origin??(document.activeElement instanceof HTMLElement?document.activeElement:null);
    setAsking({action,keepOwner});
  },[dirty,flight]);
  useLayoutEffect(()=>{
    if(!active)return;
    const registered={dirty,pending:busy,requestExit};
    gate.current=registered;
    return ()=>{if(gate.current===registered)gate.current=null;};
  },[gate,active,dirty,busy,requestExit]);
  useEffect(()=>{
    if(!active||!dirty&&!busy)return;
    const unload=(event:BeforeUnloadEvent)=>{if(!exiting.current){event.preventDefault();event.returnValue="";}};
    const release=guardHistoryExit((window as Window&{navigation?:EventTarget}).navigation,()=>requestExit(()=>{onTraversal.current?.();window.history.back();}));
    detach.current=release;
    const click=(event:MouseEvent)=>{
      if(exiting.current||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey||!(event.target instanceof Element))return;
      const link=event.target.closest<HTMLAnchorElement>("a[href]");
      if(!link||link.target==="_blank"||link.hasAttribute("download")||link.getAttribute("href")?.startsWith("#"))return;
      event.preventDefault();event.stopPropagation();
      requestExit(()=>link.isConnected?link.click():window.location.assign(link.href),link);
    };
    window.addEventListener("beforeunload",unload);document.addEventListener("click",click,true);
    return ()=>{release();if(detach.current===release)detach.current=null;window.removeEventListener("beforeunload",unload);document.removeEventListener("click",click,true);};
  },[active,dirty,busy,requestExit]);
  const dialog=<NativeOverlay open={!!asking} trigger={trigger} restoreFallback shouldRestoreFocus={()=>!skipDiscardRestore.current} role="alertdialog" aria-labelledby={id} onDismiss={()=>setAsking(undefined)}>
    <h3 id={id}>{locale==="ar"?"هل تريد تجاهل التغييرات غير المحفوظة؟":"Ungespeicherte Änderungen verwerfen?"}</h3>
    <NativeActionGroup>
      <NativeButton autoFocus onClick={()=>setAsking(undefined)}>{locale==="ar"?"متابعة التعديل":"Weiter bearbeiten"}</NativeButton>
      <NativeButton variant="destructive" onClick={()=>{
        const request=asking;
        // A local editor may restore its remounted opener. Do not let the
        // overlay's later cleanup redirect focus to a different heading.
        skipDiscardRestore.current=!!request?.keepOwner&&ownerRestoresFocusOnDiscard;
        if(!request?.keepOwner){exiting.current=true;detach.current?.();}
        setAsking(undefined);request?.action();
      }}>
        {locale==="ar"?"تجاهل التغييرات":"Änderungen verwerfen"}
      </NativeButton>
    </NativeActionGroup>
  </NativeOverlay>;
  return {requestExit,dialog,asking:!!asking};
}

type PageSeed<T>={items:T[];nextCursor?:string};
export function useAcademicPage<T>(path:`/${string}`|null,schema:z.ZodType<T[]>,refresh:number,retainOnRefreshError=false,preservePagination=false,seed?:PageSeed<T>|null,restoreCount=0){
  const {accountId,sessionId,persona}=useAccountScope();
  const scope=JSON.stringify([accountId,sessionId,persona,path]);
  const [read,setRead]=useState<{scope:string;refresh:number;items?:T[];cursor?:string;error?:unknown;seed?:PageSeed<T>|null;confirmedAt?:string}>();
  const [retry,setRetry]=useState(0);
  const [busy,setBusy]=useState<string>();
  const morePending=useRef<string|undefined>(undefined);
  const [notice,setNotice]=useState<{scope:string;error:unknown}>();
  const visible=read?.scope===scope&&read.seed===seed?read:undefined;
  const latest=useRef(visible);
  latest.current=visible;
  const [loading,setLoading]=useState(false);
  useEffect(()=>{
    if(!path)return;
    // A caller may own the first page in an authenticated aggregate read.
    // null means its new scope is pending, not permission to re-fetch separately.
    if(seed!==undefined){
      setRead(seed?{scope,refresh,seed,items:seed.items,cursor:seed.nextCursor}:undefined);
      setNotice(undefined);
      return;
    }
    const abort=new AbortController();
    const loaded=preservePagination?Math.max(latest.current?.items?.length??0,restoreCount):0;
    if(preservePagination)setLoading(true);
    const read=requestScopedRead(scope,path,schema,persona,abort.signal,refresh===0&&retry===0);
    read.then(async(result)=>{
      if(!preservePagination)return result;
      let items=result.data,cursor=result.meta?.nextCursor;
      const visited=new Set<string>();
      while(!abort.signal.aborted&&cursor&&items.length<loaded){
        if(visited.has(cursor))throw new Error("Pagination cursor did not advance");
        visited.add(cursor);
        const next=await requestApi(`${path}&cursor=${encodeURIComponent(cursor)}`,schema,{signal:abort.signal,headers:{"X-School-Persona":persona}});
        items=[...items,...next.data];
        if(cursor===next.meta?.nextCursor)throw new Error("Pagination cursor did not advance");
        cursor=next.meta?.nextCursor;
      }
      return {data:items,meta:{...result.meta,nextCursor:cursor}};
    }).then(
      ({data,meta})=>{if(!abort.signal.aborted){setRead({scope,refresh,items:data,cursor:meta?.nextCursor,confirmedAt:new Date().toISOString()});if(retainOnRefreshError)setNotice(undefined);}},
      (error)=>{if(!abort.signal.aborted){if(retainOnRefreshError&&!denied(error)){setRead(old=>old?.scope===scope&&old.items?{...old,refresh}:{scope,refresh,error});setNotice({scope,error});}else setRead({scope,refresh,error});}},
    ).finally(()=>{if(!abort.signal.aborted)setLoading(false);});
    return ()=>abort.abort();
  },[path,persona,refresh,retry,schema,scope,retainOnRefreshError,preservePagination,seed,restoreCount]);
  async function more(){
    if(!path||!visible?.cursor||busy===scope||morePending.current===scope||(preservePagination&&loading))return;
    morePending.current=scope;setBusy(scope);setNotice(undefined);
    try{
      const {data,meta}=await requestApi(`${path}&cursor=${encodeURIComponent(visible.cursor)}`,schema,{headers:{"X-School-Persona":persona}});
      if(preservePagination&&meta?.nextCursor===visible.cursor)throw new Error("Pagination cursor did not advance");
      setRead((old)=>old===visible?{scope,refresh,seed,items:[...(visible.items??[]),...data],cursor:meta?.nextCursor,confirmedAt:visible.confirmedAt}:old);
    }catch(error){
      if(denied(error))setRead((old)=>old===visible?{scope,refresh,seed,error}:old);
      else setNotice({scope,error});
    }finally{if(morePending.current===scope)morePending.current=undefined;setBusy(current=>current===scope?undefined:current);}
  }
  return {visible,retry:()=>setRetry((count)=>count+1),more,busy:busy===scope||(preservePagination&&loading),refreshing:preservePagination&&loading,notice:notice?.scope===scope?notice.error:undefined};
}

export function offeringText(value:CurriculumOffering,locale:Locale){
  return `${value.classCode} · ${locale==="ar"?value.classNameAr:value.classNameDe} · ${value.yearStart} – ${value.yearEnd}`;
}

export function AcademicReadError({locale,error,retry}:{locale:Locale;error:unknown;retry:()=>void}){
  return <AsyncSurface locale={locale} state={denied(error)?{kind:"forbidden"}:{kind:"error",message:timetableError(locale,error),retry}}/>;
}

export function AcademicPageItems<T>({locale,page,children,emptyMessage,filteredEmpty=false,moreId,onMore,moreDisabled=false}:{locale:Locale;emptyMessage?:string;filteredEmpty?:boolean;moreId?:string;onMore?:()=>void;moreDisabled?:boolean;page:ReturnType<typeof useAcademicPage<T>>;children:(items:T[])=>ReactNode}){
  const read=page.visible;
  if(read?.error)return <AcademicReadError locale={locale} error={read.error} retry={page.retry}/>;
  if(!read?.items)return <AsyncSurface locale={locale} state={{kind:"initialLoading"}}/>;
  return <>
    {read.items.length?children(read.items):<AsyncSurface locale={locale} state={{kind:"empty",message:emptyMessage,filtered:filteredEmpty}}/>}
    {read.cursor&&<NativeButton id={moreId} type="button" disabled={moreDisabled} busy={page.busy} busyLabel={dictionary(locale).loading} onClick={()=>{onMore?.();void page.more();}}>{locale==="ar"?"عرض المزيد":"Weitere anzeigen"}</NativeButton>}
    {page.notice!==undefined&&<p role="alert">{timetableError(locale,page.notice)}</p>}
  </>;
}

export function scoreInput(raw:string){
  const normalized=raw.trim().replace(/[٠-٩]/g,(digit)=>String(digit.charCodeAt(0)-0x660))
    .replace(/[۰-۹]/g,(digit)=>String(digit.charCodeAt(0)-0x6f0)).replace(/[٬]/g,"").replace(/[,٫]/g,".");
  if(!normalized)return null;
  return /^\d+(?:\.\d{1,4})?$/.test(normalized)?Number(normalized):Number.NaN;
}
export function AcademicOfferingScope({ offering, locale, subject }: { offering: CurriculumOffering; locale: Locale; subject?: string }) {
  const name = locale === "ar" ? offering.classNameAr : offering.classNameDe;
  return <AcademicScopeValue>
    {subject && <>{subject}{" · "}</>}
    <bdi dir="ltr">{offering.classCode}</bdi>{" · "}{name}{" · "}
    <bdi dir="ltr"><span className="assessment-scope-date">{offering.yearStart}</span>{" – "}<span className="assessment-scope-date">{offering.yearEnd}</span></bdi>
  </AcademicScopeValue>;
}

export function AcademicScopeValue({ children }: { children: ReactNode }) {
  return <span className="assessment-scope-value" aria-hidden="true">
    <bdi>{children}</bdi>
    <Icon name="chevronDown" />
  </span>;
}

// Guardian display only; dates are school-calendar days, not local instants.
export function guardianAcademicDate(locale:Locale,day:string){
  return new Intl.DateTimeFormat(locale==="de"?"de-DE":"ar-EG",{day:"2-digit",month:"2-digit",year:"numeric",timeZone:"UTC"}).format(new Date(day+"T12:00:00Z"));
}
export function guardianAcademicPeriod(locale:Locale,from:string,to:string){
  const first=guardianAcademicDate(locale,from),last=guardianAcademicDate(locale,to);
  if(from===to)return last;
  return (locale==="de"&&from.slice(0,4)===to.slice(0,4)?first.slice(0,6):first)+" – "+last;
}
export function groupAcademicRows<T>(items:readonly T[],key:(item:T)=>string){
  const groups=new Map<string,T[]>();
  for(const item of items){const id=key(item);const group=groups.get(id);if(group)group.push(item);else groups.set(id,[item]);}
  return [...groups];
}

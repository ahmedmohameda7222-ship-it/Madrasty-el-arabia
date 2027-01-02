"use client";

import { NativeActionGroup,NativeButton,NativeScopeSelect,NativeSurface } from "../../ui/NativeControls";
import { ActiveTask } from "../../ui/ScreenMode";
import { useCallback,useEffect,useId,useLayoutEffect,useRef,useState,type FormEvent,type RefObject } from "react";
import type { z } from "zod";
import {
  assessmentPupil,evaluationChange,evaluationCorrect,evaluationCreate,evaluationEntry,evaluationPublication,
  evaluationPublicationReceipt,evaluationPublish,lessonReceipt,schoolDateSchema,type EvaluationEntry,type Locale,
} from "@madrasty/contracts";
import { ApiResponseError,requestApi } from "@/api/client";
import { useSchoolCommand } from "@/api/commands";
import { dictionary } from "@/i18n";
import { TimetableRead,timetableError,useTimetableRead } from "@/features/school/timetable/shared";
import { useAccountScope } from "@/ui/AccountScope";
import { AssessmentScope,type AssessmentContext } from "./AssessmentScope";
import { AcademicPageItems,AcademicReadError,useAcademicPage,guardianAcademicPeriod,groupAcademicRows,
  useAcademicDraftExit,type AcademicDraftExitGate } from "./shared";
import { AsyncRegion,AsyncSurface } from "@/ui/AsyncSurface";
import { ConfirmedAt } from "@/ui/RecordValues";
import { useAcademicBack } from "@/ui/Shell";
import { Icon } from "@/ui/Icon";
import {TeacherPeriodEvaluations} from "./TeacherPeriodEvaluations";

const copy={
  ar:{title:"التقييمات الدورية",newEvaluation:"إضافة تقييم",edit:"تعديل المسودة",pupil:"الطالب",subject:"المادة",
    periodStart:"بداية الفترة",periodEnd:"نهاية الفترة",label:"عنوان التقييم",draft:"مسودة",published:"منشور",
    unpublished:"تعديلات المسودة بانتظار النشر",participation:"المشاركة",understanding:"الفهم",preparation:"التحضير",
    strengths:"نقاط القوة",improvements:"نقاط التحسين",unfilled:"غير محدد",save:"حفظ المسودة",back:"العودة إلى التقييمات",
    review:"مراجعة للنشر",publish:"نشر التقييم",correct:"تصحيح تقييم منشور",confirm:"اعتماد التصحيح",
    cancel:"إلغاء",reason:"سبب التصحيح",history:"النسخ المنشورة",done:"تم حفظ التقييم.",live:"نُشر التقييم.",
    updated:"نُشر التصحيح.",refresh:"تحديث",more:"عرض المزيد"},
  de:{title:"Regelmäßige Beurteilungen",newEvaluation:"Beurteilung anlegen",edit:"Entwurf bearbeiten",pupil:"Schülerin oder Schüler",subject:"Fach",
    periodStart:"Beginn des Zeitraums",periodEnd:"Ende des Zeitraums",label:"Titel der Beurteilung",draft:"Entwurf",published:"Veröffentlicht",
    unpublished:"Entwurf enthält unveröffentlichte Änderungen",participation:"Mitarbeit",understanding:"Verständnis",preparation:"Vorbereitung",
    strengths:"Stärken",improvements:"Entwicklungsmöglichkeiten",unfilled:"Offen",save:"Entwurf speichern",back:"Zurück zu den Beurteilungen",
    review:"Veröffentlichung prüfen",publish:"Beurteilung veröffentlichen",correct:"Veröffentlichte Beurteilung korrigieren",confirm:"Korrektur bestätigen",
    cancel:"Abbrechen",reason:"Begründung der Korrektur",history:"Veröffentlichte Fassungen",done:"Beurteilung gespeichert.",live:"Beurteilung veröffentlicht.",
    updated:"Korrektur veröffentlicht.",refresh:"Aktualisieren",more:"Weitere anzeigen"},
} as const;
const evaluationRows=evaluationEntry.array(),pupils=assessmentPupil.array(),publications=evaluationPublication.array();
const dimensions=["participation","understanding","preparation"] as const;
type Fields=Pick<EvaluationEntry,"title"|"participation"|"understanding"|"preparation"|"strengths"|"improvements">;
const blank:Fields={title:"",participation:null,understanding:null,preparation:null,strengths:"",improvements:""};

const denied=(problem:unknown)=>problem instanceof ApiResponseError&&[401,403,404].includes(problem.status);
type EvaluationOrigin={opener:string;offset:number;keyboard:boolean};
function scopedEvaluationRows(input:EvaluationEntry[],child?:string,offering?:string){
  const rows=new Map<string,EvaluationEntry>();
  for(const item of input){
    const prior=rows.get(item.id);
    if(child&&(item.studentId!==child||!item.publishedId||item.publishedRevision!==item.revision||item.canEdit||item.canPublish||item.hasCorrections)||
      offering&&item.offeringId!==offering||
      prior&&(prior.revision!==item.revision||prior.publishedRevision!==item.publishedRevision||prior.publishedId!==item.publishedId||prior.studentId!==item.studentId))return undefined;
    if(!prior)rows.set(item.id,item);
  }
  return [...rows.values()];
}
function evaluationListPath(child?:string,offering?:string):`/${string}`|null{
  if(child&&!offering)return `/academics/evaluations?limit=25&childId=${encodeURIComponent(child)}`;
  if(offering&&!child)return `/academics/evaluations?limit=25&offeringId=${encodeURIComponent(offering)}`;
  return null;
}
export function Evaluations({locale}:{locale:Locale}){
  const gate=useRef<AcademicDraftExitGate|null>(null);
  const guardian=useAccountScope().persona==="guardian",heading=useRef<HTMLHeadingElement>(null);
  return <>
    <h1 ref={heading} tabIndex={guardian?-1:undefined}>{guardian?(locale==="ar"?"التقييمات":"Beurteilungen"):copy[locale].title}</h1>

    <AssessmentScope compactGuardian={guardian} locale={locale} gate={gate} allow={offering=>offering.canGrade||offering.canPublish}
      staffEmptyMessage={locale==="ar"?"لا توجد فصول متاحة لإعداد التقييمات حاليًا.":"Für Sie sind derzeit keine Klassen zur Beurteilung verfügbar."}>
      {scope=>guardian?<EvaluationList key={scope.child??"record"} locale={locale} scope={scope} gate={gate} guardianHeading={heading}/>:<TeacherPeriodEvaluations key={scope.offering?.id??"teacher"} locale={locale} scope={scope} gate={gate}/>}
    </AssessmentScope>
  </>;
}
function EvaluationList({locale,scope,gate,guardianHeading}:{locale:Locale;scope:AssessmentContext;gate:RefObject<AcademicDraftExitGate|null>;guardianHeading:RefObject<HTMLHeadingElement|null>}){
  const text=copy[locale],labels=dictionary(locale),{child,offering,version,scopeReady,initial}=scope;
  const teacher=useAccountScope().persona==="teacher";
  const [selected,setSelected]=useState(initial),[newDraft,setNewDraft]=useState<string>(),[revise,setRevise]=useState(0),[message,setMessage]=useState("");
  const lastDirect=useRef(initial);
  useEffect(()=>{
    if(lastDirect.current===initial)return;
    const previous=lastDirect.current;lastDirect.current=initial;
    setSelected(value=>initial??(value===previous?undefined:value));
  },[initial]);
  const evaluationBrowseAnchor=useRef<EvaluationOrigin|null>(null),overview=useRef<HTMLHeadingElement>(null);
  const evaluationDetailExit=useRef<((origin?:HTMLElement)=>void)|null>(null);
  const evaluationSelection=useRef<{id:string;offering:string;pupil:string}|undefined>(undefined);
  const revision=version+revise,lease=useRef<number|undefined>(undefined);
  const desired=evaluationListPath(child,offering?.id);
  if(desired&&scopeReady)lease.current=revision;
  const path=lease.current!==undefined?desired:null;
  const list=useAcademicPage(path,evaluationRows,lease.current??revision,true,true);
  const raw=list.visible?.items,rows=raw&&scopedEvaluationRows(raw,child,offering?.id);
  const evaluationBrowseCurrent=scopeReady&&!!rows&&!!path&&list.visible?.refresh===revision&&!list.visible.error&&!list.busy&&list.notice===undefined;
  const evaluationCreateReady=teacher&&!!offering?.canGrade&&evaluationBrowseCurrent;
  const expected=evaluationSelection.current?.id===selected?evaluationSelection.current:undefined;
  const load=useCallback(async(path:`/${string}`,read:(path:`/${string}`)=>ReturnType<typeof requestApi<EvaluationEntry>>)=>{
    const {data}=await read(path);
    if(data.id!==selected||expected?.pupil&&expected.pupil!==data.studentId||!scopedEvaluationRows([data],child,expected?.offering))
      throw new ApiResponseError(404,"not_found","error.notFound");
    return data;
  },[selected,child,expected]);
  const detail=useTimetableRead(selected?`/academics/evaluations/${selected}${child?`?childId=${encodeURIComponent(child)}`:""}`:null,evaluationEntry,revision,load,false,!scopeReady);
  const detailCurrent=scopeReady&&detail.value?.data?.id===selected&&detail.value?.readRevision===revision&&!detail.pending&&!detail.value.error;
  const refresh=()=>setRevise(n=>n+1);
  function capture(origin:HTMLButtonElement,keyboard:boolean){
    evaluationBrowseAnchor.current={opener:origin.id,offset:document.getElementById("school-content")?.scrollTop??0,keyboard};
  }
  function restoreEvaluationAnchor(){
    const anchor=evaluationBrowseAnchor.current;
    if(!anchor)return;
    const host=document.getElementById("school-content");
    if(host)host.scrollTop=anchor.offset;
    if(anchor.keyboard){
      const node=document.getElementById(anchor.opener);
      (node instanceof HTMLButtonElement&&!node.disabled&&node.getAttribute("aria-disabled")!=="true"?node:(child?guardianHeading.current:overview.current))?.focus({preventScroll:true});
    }
    evaluationBrowseAnchor.current=null;
  }
  function leave(origin?:HTMLElement){
    if(selected&&evaluationDetailExit.current){evaluationDetailExit.current(origin);return;}
    const exit=()=>{
      if(selected){
        const url=new URL(window.location.href);
        if(url.searchParams.get("evaluation")===selected){url.searchParams.delete("evaluation");window.history.replaceState(null,"",url);}
        evaluationSelection.current=undefined;setSelected(undefined);setMessage("");
      }else setNewDraft(undefined);
    };
    if(gate.current)gate.current.requestExit(exit,origin);else exit();
  }
  const nested=!!selected||!!newDraft;
  const backInShell=useAcademicBack("evaluations",nested,leave);
  useLayoutEffect(()=>{if(!nested&&(evaluationBrowseCurrent||list.visible?.error))restoreEvaluationAnchor();},[nested,evaluationBrowseCurrent,list.visible?.error]);
  function open(row:EvaluationEntry,opener:HTMLButtonElement,keyboard:boolean){
    if(!evaluationBrowseCurrent)return;
    capture(opener,keyboard);evaluationSelection.current={id:row.id,offering:row.offeringId,pupil:row.studentId};setSelected(row.id);setMessage("");
  }
  const pageOffline=!raw&&!!list.visible?.error&&typeof navigator!=="undefined"&&!navigator.onLine&&!denied(list.visible.error);
  const detailOffline=!detail.value?.data&&!!detail.value?.error&&typeof navigator!=="undefined"&&!navigator.onLine&&!denied(detail.value.error);
  return <section className={teacher?"auth-card auth-form teacher-academic-work":selected?"auth-card auth-form guardian-academic-detail guardian-evaluation-detail":"auth-card auth-form guardian-academic-list guardian-evaluation-list"}>
    {message&&<p role="status">{message}</p>}
    {nested&&!backInShell&&<NativeButton onClick={event=>leave(event.currentTarget)}>{text.back}</NativeButton>}
    <div hidden={nested}><div className="auth-form">
      {!child&&<h2 ref={overview} tabIndex={-1}>{locale==="ar"?"قائمة التقييمات":"Beurteilungsübersicht"}</h2>}
      {teacher&&offering?.canGrade&&<NativeButton id="evaluation-create" variant="primary" className="teacher-academic-create" disabled={!evaluationCreateReady}
        onClick={event=>{if(evaluationCreateReady){capture(event.currentTarget,event.detail===0);setNewDraft(offering.id);setMessage("");}}}>{text.newEvaluation}</NativeButton>}
      {path&&<AsyncRegion shape="roster">
        {rows&&list.refreshing&&<p role="status">{labels.loading}</p>}
        {!!rows?.length&&!evaluationBrowseCurrent&&<p role="status">{labels.readOnly}</p>}
        {list.notice!==undefined&&list.visible?.confirmedAt&&<ConfirmedAt locale={locale} value={list.visible.confirmedAt}/>}
        {list.notice!==undefined&&!!rows?.length&&<NativeButton onClick={list.retry}>{labels.retry}</NativeButton>}
        {raw&&!rows?<AsyncSurface locale={locale} state={{kind:"forbidden"}}/>:
          pageOffline?<AsyncSurface locale={locale} state={{kind:"offline",retry:list.retry}}/>:
          rows?.length===0&&!evaluationBrowseCurrent?list.notice!==undefined?<AcademicReadError locale={locale} error={list.notice} retry={list.retry}/>:null:
          <AcademicPageItems locale={locale} page={list} moreDisabled={!evaluationBrowseCurrent} emptyMessage={child
            ?(locale==="ar"?"لا توجد تقييمات منشورة لهذا الطفل حاليًا.":"Für dieses Kind sind noch keine Beurteilungen veröffentlicht.")
            :(locale==="ar"?"لم يتم تسجيل تقييمات لهذا الفصل حتى الآن.":"Für diese Klasse sind noch keine Beurteilungen erfasst.")}>{()=>child?
            <div className="reference-assessment guardian-evaluation-periods">{groupAcademicRows(rows??[],row=>row.periodStart+"|"+row.periodEnd).sort((a,b)=>{const [aStart,aEnd]=a[0].split("|"),[bStart,bEnd]=b[0].split("|");return bEnd!.localeCompare(aEnd!)||bStart!.localeCompare(aStart!);}).map(([period,group])=>
              <section className="reference-assessment-section" key={period}><h2><bdi>{guardianAcademicPeriod(locale,group[0].periodStart,group[0].periodEnd)}</bdi></h2>
                <ul className="reference-assessment-group" role="list">{group.map(row=><li key={row.id}><button id={`evaluation-row-${row.id}`} className="reference-assessment-row"
                  type="button" aria-disabled={!evaluationBrowseCurrent||undefined} onClick={event=>open(row,event.currentTarget,event.detail===0)}>
                  <span><bdi>{locale==="ar"?row.subjectNameAr:row.subjectNameDe}</bdi><small><bdi>{row.title}</bdi></small><span className="guardian-evaluation-scores">{dimensions.map(key=><span key={key}><small>{text[key]}</small> <strong>{guardianScore(locale,row[key])}</strong></span>)}</span></span><Icon name="chevron"/>
                </button></li>)}</ul></section>)}</div>:
            <ul className="group-list">{(rows??[]).map(row=><li key={row.id}><button id={`evaluation-row-${row.id}`} className="group-row" type="button"
              aria-disabled={!evaluationBrowseCurrent||undefined} onClick={event=>open(row,event.currentTarget,event.detail===0)}>
              <bdi>{row.title}</bdi><bdi>{row.studentName}</bdi><bdi>{guardianAcademicPeriod(locale,row.periodStart,row.periodEnd)}</bdi>
              <span className="academic-record-state" style={row.publishedId?{color:"var(--success)"}:undefined}><span aria-hidden="true">{row.publishedId?"✓":"○"}</span> {row.publishedId?text.published:text.draft}</span>
            </button></li>)}</ul>}</AcademicPageItems>}
      </AsyncRegion>}
    </div></div>
    {newDraft&&<DraftForm locale={locale} offering={newDraft} current={evaluationCreateReady&&offering?.id===newDraft} version={revision} gate={gate}
      cancel={()=>setNewDraft(undefined)} reload={()=>{refresh();scope.refresh();}} saved={(id,_,pupil)=>{
        if(pupil)evaluationSelection.current={id,offering:newDraft,pupil};
        setNewDraft(undefined);setSelected(id);setMessage(text.done);refresh();
      }}/>}
    {selected&&<AsyncRegion shape="detail">{detailOffline?<AsyncSurface locale={locale} state={{kind:"offline",retry:detail.retry}}/>:
      <TimetableRead locale={locale} result={detail} showRefresh>{value=><EvaluationDetails key={value.id} locale={locale} value={value} current={detailCurrent} gate={gate} detailExit={evaluationDetailExit} detailRevision={revision}
        changed={notice=>{if(notice)setMessage(notice);refresh();}}/>}</TimetableRead>}</AsyncRegion>}
  </section>;
}
function FieldsEditor({locale,value,change,attrs=()=>({})}:{
  locale:Locale;value:Fields;change:(value:Fields)=>void;attrs?:(name:keyof Fields)=>{name?:string;disabled?:boolean;"aria-invalid"?:boolean;"aria-describedby"?:string};
}){
  const text=copy[locale],number=new Intl.NumberFormat(locale);
  return <>
    <label>{text.label}<input {...attrs("title")} value={value.title} maxLength={200} dir="auto" required
      onChange={(event)=>change({...value,title:event.target.value})}/></label>
    {dimensions.map((key)=><label key={key}>{text[key]}
      <NativeScopeSelect {...attrs(key)} value={value[key]??""} onChange={(event)=>change({...value,[key]:event.target.value?Number(event.target.value):null})}>
        <option value="">{text.unfilled}</option>{[1,2,3,4,5].map((score)=><option key={score} value={score}>{number.format(score)}</option>)}
      </NativeScopeSelect>
    </label>)}
    {(["strengths","improvements"] as const).map((key)=><label key={key}>{text[key]}
      <textarea {...attrs(key)} maxLength={6000} rows={3} dir="auto" value={value[key]} onChange={(event)=>change({...value,[key]:event.target.value})}/>
    </label>)}
  </>;
}
function matchingEvaluationDraftReceipt(receipt:z.infer<typeof lessonReceipt>,baseline?:EvaluationEntry){
  return baseline?receipt.id===baseline.id&&receipt.revision===baseline.revision+1:receipt.revision===1;
}
function verifiedEvaluationPupils(raw:z.infer<typeof assessmentPupil>[]){
  const choices=new Map<string,z.infer<typeof assessmentPupil>>();
  for(const row of raw){
    const old=choices.get(row.studentId);
    if(old&&old.enrollmentId!==row.enrollmentId)return undefined;
    if(!old)choices.set(row.studentId,row);
  }
  return [...choices.values()];
}
function evaluationPupilAllowed(choices:readonly z.infer<typeof assessmentPupil>[]|undefined,pupil:string,enrollment:string|undefined,current:boolean){
  return current&&!!enrollment&&!!choices?.some(row=>row.studentId===pupil&&row.enrollmentId===enrollment);
}
function evaluationFields(item:EvaluationEntry):Fields{
  const {title,participation,understanding,preparation,strengths,improvements}=item;
  return {title,participation,understanding,preparation,strengths,improvements};
}
function DraftForm({locale,offering,item,cancel,saved,current,version=0,gate:externalGate,reload=()=>{}}:{
  locale:Locale;offering:string;item?:EvaluationEntry;cancel:()=>void;saved:(id:string,revision:number,pupil?:string)=>void;
  current:boolean;version?:number;gate?:RefObject<AcademicDraftExitGate|null>;reload?:()=>void;
}){
  const {persona,accountId,sessionId}=useAccountScope(),text=copy[locale],labels=dictionary(locale),command=useSchoolCommand(persona);
  const [baseline]=useState(item),[original]=useState(item?evaluationFields(item):blank),[value,setValue]=useState<Fields>(original);
  const [from,setFrom]=useState(baseline?.periodStart??""),[to,setTo]=useState(baseline?.periodEnd??"");
  const [pupil,setPupil]=useState(baseline?.studentId??""),[enrollment,setEnrollment]=useState<string>();
  const [busy,setBusy]=useState(false),[error,setError]=useState(""),[invalid,setInvalid]=useState<string>();
  const evaluationFlight=useRef(false),form=useRef<HTMLFormElement>(null),heading=useRef<HTMLHeadingElement>(null),message=useRef<HTMLParagraphElement>(null),messageId=useId();
  const localGate=useRef<AcademicDraftExitGate|null>(null),gate=externalGate??localGate;
  const actor=`${accountId}:${sessionId}:${persona}`,latest=useRef({actor,current});latest.current={actor,current};
  const dirty=from!==(baseline?.periodStart??"")||to!==(baseline?.periodEnd??"")||pupil!==(baseline?.studentId??"")||
    (Object.keys(original) as (keyof Fields)[]).some(key=>original[key]!==value[key]);
  const {requestExit,dialog,asking}=useAcademicDraftExit({locale,gate,active:true,dirty,busy,flight:evaluationFlight,pendingNote:()=>setError(labels.pending)});
  const dated=schoolDateSchema.safeParse(to).success;
  const path=!baseline&&dated&&current?`/academics/evaluations/roster?offeringId=${encodeURIComponent(offering)}&date=${to}&limit=30` as const:null;
  const options=useAcademicPage(path,pupils,version,true,true);
  const raw=options.visible?.items,choices=raw&&verifiedEvaluationPupils(raw);
  const rosterCurrent=current&&!!path&&!!choices&&options.visible?.refresh===version&&!options.visible.error&&!options.busy&&options.notice===undefined;
  const pupilAllowed=!!baseline||evaluationPupilAllowed(choices,pupil,enrollment,rosterCurrent);
  const rosterOffline=!raw&&!!options.visible?.error&&typeof navigator!=="undefined"&&!navigator.onLine&&!denied(options.visible.error);
  useLayoutEffect(()=>{heading.current?.focus({preventScroll:true});},[]);
  function fail(messageText:string,key?:string){
    setError(messageText);setInvalid(key);
    requestAnimationFrame(()=>{const control=key?form.current?.elements.namedItem(key):undefined;(control instanceof HTMLElement?control:message.current)?.focus();});
  }
  function attrs(name:string){return {name,disabled:busy,"aria-invalid":invalid===name||undefined,"aria-describedby":invalid===name?messageId:undefined};}
  async function save(event:FormEvent){
    event.preventDefault();
    if(evaluationFlight.current||asking||!latest.current.current||persona!=="teacher")return;
    const body={...value,periodStart:from,periodEnd:to};
    const parsed=baseline?evaluationChange.safeParse({...body,revision:baseline.revision}):
      evaluationCreate.safeParse({...body,offeringId:offering,studentId:pupil});
    if(!parsed.success){fail(labels["error.validation"],String(parsed.error.issues[0]?.path[0]??"")||undefined);return;}
    if(!pupilAllowed){fail(labels["error.validation"],"studentId");return;}
    evaluationFlight.current=true;if(gate.current)gate.current.pending=true;
    setBusy(true);setError("");setInvalid(undefined);
    try{
      const receipt=await command(baseline?`/academics/evaluations/${baseline.id}`:"/academics/evaluations",baseline?"PATCH":"POST",parsed.data,
        lessonReceipt.refine(result=>matchingEvaluationDraftReceipt(result,baseline)));
      if(latest.current.actor===actor)saved(receipt.id,receipt.revision,pupil);
    }catch(problem){
      const name=problem instanceof ApiResponseError?Object.keys(problem.fields??{}).find(key=>key in value||["periodStart","periodEnd","studentId"].includes(key)):undefined;
      fail(timetableError(locale,problem),name);
      if(denied(problem)||problem instanceof ApiResponseError&&problem.status===409)reload();
    }finally{evaluationFlight.current=false;setBusy(false);}
  }
  return <form className="auth-form" onSubmit={save} ref={form} noValidate>
    <ActiveTask/>
    <h3 ref={heading} tabIndex={-1}>{baseline?text.edit:text.newEvaluation}</h3>
    <label>{text.periodStart}<input {...attrs("periodStart")} type="date" required readOnly={Boolean(baseline?.publishedId)} value={from}
      onChange={event=>setFrom(event.target.value)}/></label>
    <label>{text.periodEnd}<input {...attrs("periodEnd")} type="date" min={from||undefined} required readOnly={Boolean(baseline?.publishedId)} value={to}
      onChange={event=>{setTo(event.target.value);if(!baseline){setPupil("");setEnrollment(undefined);}}}/></label>
    {!baseline&&dated&&<>
      {pupil&&!pupilAllowed&&<p role="status">{labels.readOnly}</p>}
      {options.notice!==undefined&&!!choices?.length&&<NativeButton onClick={options.retry}>{labels.retry}</NativeButton>}
      {raw&&!choices?<AsyncSurface locale={locale} state={{kind:"forbidden"}}/>:
        rosterOffline?<AsyncSurface locale={locale} state={{kind:"offline",retry:options.retry}}/>:
        current&&<AcademicPageItems locale={locale} page={options} moreDisabled={!rosterCurrent}>{()=><label>{text.pupil}
          <NativeScopeSelect {...attrs("studentId")} value={pupil} onChange={event=>{
            const id=event.target.value,choice=choices?.find(row=>row.studentId===id);
            if(!id||rosterCurrent&&choice){setPupil(id);setEnrollment(choice?.enrollmentId);}
          }} required>
            <option value="">{labels.choose}</option>
            {pupil&&!choices?.some(row=>row.studentId===pupil)&&<option value={pupil}>{text.pupil}</option>}
            {choices?.map(row=><option value={row.studentId} key={row.studentId} disabled={!rosterCurrent}>{row.studentName} · {row.officialNumber??row.studentNumber}</option>)}
          </NativeScopeSelect>
        </label>}</AcademicPageItems>}
    </>}
    <FieldsEditor locale={locale} value={value} change={setValue} attrs={attrs}/>
    {!current&&<p role="status">{labels.readOnly}</p>}
    {error&&<p id={messageId} ref={message} tabIndex={-1} role="alert">{error}</p>}
    <NativeActionGroup className="header-actions">
      <NativeButton type="submit" variant="primary" busy={busy} busyLabel={labels.pending} disabled={!current||!pupilAllowed}>{text.save}</NativeButton>
      <NativeButton disabled={busy} onClick={event=>requestExit(cancel,event.currentTarget)}>{text.cancel}</NativeButton>
    </NativeActionGroup>
    {dialog}
  </form>;
}
function guardianScore(locale:Locale,score:number|null){
  const number=new Intl.NumberFormat(locale);
  return score===null?(locale==="ar"?"لم يُقيّم":"Nicht bewertet"):<bdi>{number.format(score)} / {number.format(5)}</bdi>;
}
function Values({locale,value,guardian=false}:{locale:Locale;value:Fields;guardian?:boolean}){
  const text=copy[locale],number=new Intl.NumberFormat(locale);
  return <>
    <dl className={guardian?"guardian-evaluation-values":undefined}>{dimensions.map((key)=><div key={key}><dt>{text[key]}</dt>
      <dd>{guardian?guardianScore(locale,value[key]):value[key]===null?text.unfilled:<bdi>{number.format(value[key])} / {number.format(5)}</bdi>}</dd></div>)}</dl>
    {(["strengths","improvements"] as const).map((key)=>value[key]&&<div key={key}><h3>{text[key]}</h3>
      <p dir="auto" style={{whiteSpace:"pre-wrap",overflowWrap:"anywhere"}}>{value[key]}</p>
    </div>)}
  </>;
}
type EvaluationAction="draft"|"review"|"correct";
type EvaluationPublication=z.infer<typeof evaluationPublication>;
type EvaluationBack=(origin?:HTMLElement)=>void;
function evaluationDetailActionCurrent(baseline:EvaluationEntry,current:EvaluationEntry,mode:EvaluationAction,ready:boolean){
  if(!ready||baseline.id!==current.id||baseline.studentId!==current.studentId||baseline.offeringId!==current.offeringId||
    baseline.revision!==current.revision||baseline.publishedId!==current.publishedId||baseline.publishedRevision!==current.publishedRevision)return false;
  if(mode==="draft")return current.canEdit;
  if(mode==="correct")return current.canPublish&&!!current.publishedId;
  return current.canPublish&&!current.publishedId&&dimensions.every(key=>current[key]!==null);
}
function validPublicationHistory(items:EvaluationPublication[],item:EvaluationEntry){
  const ids=new Set<string>();
  if(!item.publishedId||items[0]?.id!==item.publishedId||items[0]?.revision!==item.publishedRevision)return false;
  return items.every((version,index)=>{
    if(ids.has(version.id)||index>0&&version.revision>=items[index-1]!.revision)return false;
    ids.add(version.id);
    return true;
  });
}
function sameEvaluatedFields(a:Fields,b:Fields){
  return a.title===b.title&&a.participation===b.participation&&a.understanding===b.understanding&&
    a.preparation===b.preparation&&a.strengths===b.strengths&&a.improvements===b.improvements;
}
function matchesEvaluationPublication(receipt:z.infer<typeof evaluationPublicationReceipt>,baseline:EvaluationEntry,correction:boolean){
  return (correction?!!baseline.publishedId:!baseline.publishedId)&&receipt.publicationId!==baseline.publishedId&&
    receipt.revision===baseline.revision+(correction?1:0);
}
function evaluationPublishedTime(locale:Locale,time:string){
  return new Intl.DateTimeFormat(locale,{dateStyle:"medium",timeStyle:"short"}).format(new Date(time));
}
function EvaluationDetails({locale,value,changed,current,gate,detailExit,detailRevision}:{
  locale:Locale;value:EvaluationEntry;current:boolean;gate:RefObject<AcademicDraftExitGate|null>;detailExit:RefObject<EvaluationBack|null>;
  detailRevision:number;changed:(notice?:string)=>void;
}){
  const labels=dictionary(locale),{persona}=useAccountScope(),text=copy[locale],teacher=persona==="teacher";
  const [baselineForEvaluation,setTask]=useState<{mode:EvaluationAction;item:EvaluationEntry}>();
  const [showHistory,setShowHistory]=useState(false),[savedRevision,setSavedRevision]=useState(value.revision);
  const awaitingSavedDraft=value.revision<savedRevision;
  const evaluationDetailHeading=useRef<HTMLHeadingElement>(null),historyHeading=useRef<HTMLHeadingElement>(null);
  const opener=useRef<string|null>(null),historyId=useId();
  const active=baselineForEvaluation,awaitingHistory=teacher&&!!value.publishedId&&(showHistory||active?.mode==="correct");
  const history=useTimetableRead(awaitingHistory?`/academics/evaluations/${value.id}/history`:null,publications,detailRevision,undefined,false,!current);
  const entries=history.value?.data;
  const verifiedEvaluationHistory=!!entries&&validPublicationHistory(entries,value);
  const evaluationHistoryCurrent=current&&awaitingHistory&&verifiedEvaluationHistory&&history.value?.readRevision===detailRevision&&
    !history.pending&&!history.value.error;
  const confirmedPreviousEvaluation=evaluationHistoryCurrent?entries?.[0]:undefined;
  const historyOffline=!entries&&!!history.value?.error&&typeof navigator!=="undefined"&&!navigator.onLine&&!denied(history.value.error);
  const live=current&&!awaitingSavedDraft;
  useLayoutEffect(()=>{evaluationDetailHeading.current?.focus({preventScroll:true});},[]);
  useLayoutEffect(()=>{if(showHistory)historyHeading.current?.focus({preventScroll:true});},[showHistory]);
  function closeTask(){
    setTask(undefined);
    const id=opener.current;
    requestAnimationFrame(()=>{
      const button=id?document.getElementById(id):null;
      (button instanceof HTMLButtonElement&&!button.disabled?button:evaluationDetailHeading.current)?.focus({preventScroll:true});
    });
  }
  useLayoutEffect(()=>{
    if(!active)return;
    const close:EvaluationBack=origin=>{
      if(gate.current)gate.current.requestExit(closeTask,origin);else closeTask();
    };
    detailExit.current=close;
    return ()=>{if(detailExit.current===close)detailExit.current=null;};
  },[!!active,gate,detailExit]);
  function begin(mode:EvaluationAction,source:HTMLButtonElement){
    if(teacher&&evaluationDetailActionCurrent(value,value,mode,live)){
      opener.current=source.id;setTask({mode,item:value});
    }
  }
  const taskCurrent=!!active&&teacher&&evaluationDetailActionCurrent(active.item,value,active.mode,live);
  return <>
    <NativeSurface variant="content" className="auth-form" data-evaluation-detail>
      <h2 ref={evaluationDetailHeading} tabIndex={-1} dir="auto">{value.title}</h2>
      <p>{teacher&&<><bdi>{value.studentName}</bdi> · </>}<bdi>{value.classCode}</bdi> · <bdi>{locale==="ar"?value.subjectNameAr:value.subjectNameDe}</bdi></p>
      <p><bdi>{guardianAcademicPeriod(locale,value.periodStart,value.periodEnd)}</bdi></p>
      <p>{value.publishedAt?<>{text.published} · <time dateTime={value.publishedAt}><bdi>{evaluationPublishedTime(locale,value.publishedAt)}</bdi></time></>:text.draft}</p>
      {teacher&&value.publishedRevision&&value.publishedRevision!==value.revision&&<p>{text.unpublished}</p>}
      {!live&&<p role="status">{labels.readOnly}</p>}
      <Values locale={locale} value={value} guardian={!teacher}/>
    </NativeSurface>
    {teacher&&!active&&<NativeActionGroup className="header-actions">
      {value.canEdit&&<NativeButton id="evaluation-detail-draft" disabled={!live} onClick={event=>begin("draft",event.currentTarget)}>{text.edit}</NativeButton>}
      {value.canPublish&&!value.publishedId&&<NativeButton id="evaluation-detail-review" disabled={!evaluationDetailActionCurrent(value,value,"review",live)}
        onClick={event=>begin("review",event.currentTarget)}>{text.review}</NativeButton>}
      {value.canPublish&&value.publishedId&&<NativeButton id="evaluation-detail-correct" disabled={!live} onClick={event=>begin("correct",event.currentTarget)}>{text.correct}</NativeButton>}
      {value.publishedId&&<NativeButton disabled={!live&&!showHistory} aria-expanded={showHistory} aria-controls={historyId}
        onClick={()=>setShowHistory(open=>!open)}>{text.history}</NativeButton>}
      <NativeButton onClick={()=>changed()}>{text.refresh}</NativeButton>
    </NativeActionGroup>}
    {teacher&&active?.mode==="draft"&&<DraftForm locale={locale} offering={active.item.offeringId} item={active.item}
      current={taskCurrent} version={detailRevision} gate={gate} reload={()=>changed()} cancel={closeTask}
      saved={(_,revision)=>{setSavedRevision(revision);closeTask();changed(text.done);}}/>}
    {teacher&&active&&active.mode!=="draft"&&<PublishReview key={active.mode} locale={locale} value={active.item} correction={active.mode==="correct"}
      previous={confirmedPreviousEvaluation} current={taskCurrent&&(active.mode!=="correct"||!!confirmedPreviousEvaluation)}
      gate={gate} cancel={closeTask} saved={revision=>{
        setSavedRevision(revision);const message=active.mode==="correct"?text.updated:text.live;closeTask();changed(message);
      }} refresh={()=>changed()}/>}
    {teacher&&value.publishedId&&<AsyncRegion shape="records">
      <div id={historyId} hidden={!awaitingHistory}>{awaitingHistory&&<>
        {showHistory&&!active&&<h3 ref={historyHeading} tabIndex={-1}>{text.history}</h3>}
        {entries&&!verifiedEvaluationHistory&&history.value?.readRevision===detailRevision?<AsyncSurface locale={locale} state={{kind:"forbidden"}}/>:
          historyOffline?<AsyncSurface locale={locale} state={{kind:"offline",retry:history.retry}}/>:
          <TimetableRead locale={locale} result={history} showRefresh>{versions=>showHistory&&!active&&verifiedEvaluationHistory?
            <ul className="group-list">{versions.map(entry=><li className="timetable-day" key={entry.id}>
              <strong><bdi>{entry.title}</bdi></strong>
              <p><time dateTime={entry.publishedAt}><bdi>{evaluationPublishedTime(locale,entry.publishedAt)}</bdi></time>{entry.actorName&&<> · <bdi>{entry.actorName}</bdi></>}</p>
              <Values locale={locale} value={entry}/>
              {entry.reason&&<><h4>{text.reason}</h4><p dir="auto" style={{whiteSpace:"pre-wrap",overflowWrap:"anywhere"}}>{entry.reason}</p></>}
            </li>)}</ul>:null}</TimetableRead>}
      </>}</div>
    </AsyncRegion>}
  </>;
}
type EvaluationCorrection=z.infer<typeof evaluationCorrect>;
function PublishReview({locale,value,correction,previous,cancel,saved,refresh,current,gate}:{
  locale:Locale;value:EvaluationEntry;correction:boolean;previous?:EvaluationPublication;cancel:()=>void;saved:(revision:number)=>void;refresh:()=>void;
  current:boolean;gate:RefObject<AcademicDraftExitGate|null>;
}){
  const text=copy[locale],labels=dictionary(locale),{persona,accountId,sessionId}=useAccountScope(),command=useSchoolCommand(persona);
  const [initial]=useState(()=>evaluationFields(value)),[fields,setFields]=useState<Fields>(initial),[reason,setReason]=useState("");
  const [evaluationReviewSnapshot,setReview]=useState<EvaluationCorrection>();
  const [busy,setBusy]=useState(false),[error,setError]=useState(""),[invalid,setInvalid]=useState<string>();
  const publicationFlight=useRef(false),heading=useRef<HTMLHeadingElement>(null),message=useRef<HTMLParagraphElement>(null),form=useRef<HTMLFormElement>(null),messageId=useId();
  const actor=`${accountId}:${sessionId}:${persona}`,last=useRef({actor,current});last.current={actor,current};
  const draftDirty=!correction||!!evaluationReviewSnapshot||reason!==""||!sameEvaluatedFields(initial,fields);
  const {requestExit,dialog,asking}=useAcademicDraftExit({locale,gate,active:true,dirty:draftDirty,busy,flight:publicationFlight,pendingNote:()=>setError(labels.pending)});
  const reviewed=!correction||!!evaluationReviewSnapshot;
  useLayoutEffect(()=>{heading.current?.focus({preventScroll:true});},[reviewed]);
  function fail(errorText:string,field?:string){
    setError(errorText);setInvalid(field);
    requestAnimationFrame(()=>{const node=field?form.current?.elements.namedItem(field):undefined;(node instanceof HTMLElement?node:message.current)?.focus();});
  }
  function attrs(name:string){return {name,disabled:busy,"aria-invalid":invalid===name||undefined,"aria-describedby":invalid===name?messageId:undefined};}
  async function submit(event:FormEvent){
    event.preventDefault();
    if(!last.current.current||persona!=="teacher"||publicationFlight.current||asking)return;
    const start=evaluationPublish.safeParse({revision:value.revision});
    if(!start.success)return;
    if(correction){
      const parsed=evaluationCorrect.safeParse({revision:value.revision,changes:fields,reason});
      if(!parsed.success){
        fail(labels["error.validation"],String(parsed.error.issues[0]?.path.at(-1)??"")||undefined);return;
      }
      if(!previous||sameEvaluatedFields(previous,parsed.data.changes)){
        fail(locale==="ar"?"غيّر محتوى التقييم قبل اعتماد التصحيح.":"Ändere den Inhalt der Beurteilung vor der Bestätigung.");return;
      }
      if(!evaluationReviewSnapshot){setReview(parsed.data);setInvalid(undefined);setError("");return;}
      if(evaluationReviewSnapshot.revision!==parsed.data.revision||evaluationReviewSnapshot.reason!==parsed.data.reason||
        !sameEvaluatedFields(evaluationReviewSnapshot.changes,parsed.data.changes))return;
    }else if(value.publishedId||dimensions.some(key=>initial[key]===null))return;
    publicationFlight.current=true;if(gate.current)gate.current.pending=true;
    setBusy(true);setError("");setInvalid(undefined);
    try{
      const receipt=await command(`/academics/evaluations/${value.id}/${correction?"correct":"publish"}`,"POST",evaluationReviewSnapshot??start.data,
        evaluationPublicationReceipt.refine(out=>matchesEvaluationPublication(out,value,correction)));
      if(last.current.actor===actor)saved(receipt.revision);
    }catch(problem){
      fail(timetableError(locale,problem));
      if(denied(problem)||problem instanceof ApiResponseError&&problem.status===409)refresh();
    }finally{publicationFlight.current=false;setBusy(false);}
  }
  const content=evaluationReviewSnapshot?.changes??initial;
  return <form className="auth-form" onSubmit={submit} ref={form} noValidate>
    <ActiveTask/>
    <h3 ref={heading} tabIndex={-1}>{correction?text.correct:text.review}</h3>
    {reviewed?<NativeSurface variant="content" className="auth-form">
      <p><bdi>{value.studentName}</bdi> · <bdi>{locale==="ar"?value.subjectNameAr:value.subjectNameDe}</bdi></p>
      <p><bdi>{guardianAcademicPeriod(locale,value.periodStart,value.periodEnd)}</bdi></p>
      <p><bdi>{content.title}</bdi></p><Values locale={locale} value={content}/>
      {evaluationReviewSnapshot&&<><h4>{text.reason}</h4><p dir="auto" style={{whiteSpace:"pre-wrap",overflowWrap:"anywhere"}}>{evaluationReviewSnapshot.reason}</p></>}
    </NativeSurface>:<>
      <FieldsEditor locale={locale} value={fields} change={setFields} attrs={attrs}/>
      <label>{text.reason}<textarea {...attrs("reason")} rows={3} required maxLength={500} dir="auto" value={reason} onChange={event=>setReason(event.target.value)}/></label>
    </>}
    {!current&&<p role="status">{labels.readOnly}</p>}
    {error&&<p role="alert" id={messageId} ref={message} tabIndex={-1}>{error}</p>}
    <NativeActionGroup className="header-actions">
      <NativeButton type="submit" variant="primary" busy={busy} busyLabel={labels.pending} disabled={!current}>
        {reviewed?(correction?text.confirm:text.publish):text.review}</NativeButton>
      {evaluationReviewSnapshot&&<NativeButton disabled={busy} onClick={()=>setReview(undefined)}>{text.edit}</NativeButton>}
      <NativeButton disabled={busy} onClick={event=>requestExit(cancel,event.currentTarget)}>{text.cancel}</NativeButton>
    </NativeActionGroup>
    {dialog}
  </form>;
}

"use client";

import { NativeScopeSelect } from "../../ui/NativeControls";
import { useEffect,useLayoutEffect,useRef,useState,type ReactNode,type RefObject } from "react";
import { childSummarySchema,curriculumOffering,curriculumSubject,evaluationEntry,type EvaluationEntry,type CurriculumOffering,type Locale } from "@madrasty/contracts";
import { useSearchParams } from "next/navigation";
import { z } from "zod";
import { ApiResponseError } from "@/api/client";
import { dictionary } from "@/i18n";
import { useAccountScope,useGuardianSelection } from "@/ui/AccountScope";
import { authorizedChild,guardianSelectionLocation } from "@/features/school/guardian-selection";
import { GuardianChildMenu } from "@/features/school/GuardianChildMenu";
import { AsyncSurface } from "@/ui/AsyncSurface";
import { TimetableRead,useTimetableRead } from "@/features/school/timetable/shared";
import { AcademicScopeValue,loadAcademicGuardianChildren,offeringText,type AcademicDraftExitGate } from "./shared";

const children=childSummarySchema.array(),offerings=curriculumOffering.array(),subjects=curriculumSubject.array();
const denied=(problem:unknown)=>problem instanceof ApiResponseError&&[401,403,404].includes(problem.status);
function assessmentStaffChoice(items:CurriculumOffering[],allowed:(item:CurriculumOffering)=>boolean,requested:string){
  const eligible=items.filter(allowed);
  return requested?eligible.find(item=>item.id===requested):eligible[0];
}
export type AssessmentContext={child?:string;offering?:CurriculumOffering;version:number;initial?:string;initialEvaluation?:EvaluationEntry;scopeReady:boolean;refresh:()=>void};
export function AssessmentScope({locale,allow,children:render,staffEmptyMessage,gate,compactGuardian=false}:{
  locale:Locale;allow:(offering:CurriculumOffering)=>boolean;staffEmptyMessage?:string;compactGuardian?:boolean;
  children:(scope:AssessmentContext)=>ReactNode;gate:RefObject<AcademicDraftExitGate|null>;
}){
  const {persona}=useAccountScope(),route=useSearchParams(),selection=useGuardianSelection();
  const guardian=persona==="guardian",teacher=persona==="teacher";
  const rawChild=route.get("child"),explicitChild=z.uuid().safeParse(rawChild).data;
  const invalidChild=rawChild!==null&&!explicitChild;
  const initial=z.uuid().safeParse(route.get("evaluation")).data;
  const [selected,setSelected]=useState(""),prior=useRef<CurriculumOffering|undefined>(undefined);
  const [version,setVersion]=useState(0);
  const refresh=()=>setVersion(n=>n+1);
  useEffect(()=>{
    const reload=()=>{if(!gate.current?.pending&&!gate.current?.dirty)setVersion(n=>n+1);};
    window.addEventListener("focus",reload);window.addEventListener("online",reload);
    return ()=>{window.removeEventListener("focus",reload);window.removeEventListener("online",reload);};
  },[gate]);
  const pupils=useTimetableRead(guardian?"/me/children?limit=100":null,children,version,loadAcademicGuardianChildren);
  const courses=useTimetableRead(teacher?"/academics/offerings":null,offerings,version);
  const initialEvaluation=useTimetableRead(teacher&&initial&&!selected?`/academics/evaluations/${initial}`:null,evaluationEntry,version);
  const directRecord=initialEvaluation.value?.data?.id===initial?initialEvaluation.value?.data:undefined;
  const catalog=useTimetableRead(teacher?"/academics/subjects?limit=100":null,subjects,version);
  const childrenReady=guardian&&selection.ready&&!!pupils.value?.data&&!pupils.pending&&!pupils.value.error&&pupils.value.readRevision===version;
  const activeChild=guardian&&selection.ready&&!invalidChild?(explicitChild?pupils.value?.data?.find(item=>item.id===explicitChild):
    authorizedChild(pupils.value?.data,undefined,selection.childId)):undefined;
  const childRefused=childrenReady&&(invalidChild||!!explicitChild&&!activeChild);
  useLayoutEffect(()=>{
    if(childrenReady&&activeChild?.id&&selection.childId!==activeChild.id)selection.rememberChild(activeChild.id);
  },[childrenReady,activeChild?.id,selection.childId,selection.rememberChild]);
  function chooseChild(id:string){
    if(!childrenReady||activeChild?.id===id||!pupils.value?.data?.some(item=>item.id===id))return;
    const here=window.location.pathname+window.location.search+window.location.hash;
    const next=guardianSelectionLocation(here,id);
    if(next&&next!==here)window.history.replaceState(null,"",next);
  }
  const offeringsReady=teacher&&!!courses.value?.data&&!courses.pending&&!courses.value.error&&courses.value.readRevision===version;
  const choices=courses.value?.data?.filter(allow)??[];
  const requested=selected||directRecord?.offeringId||prior.current?.id||"";
  const offering=assessmentStaffChoice(choices,allow,requested);
  const retained=offering??(gate.current?.dirty||gate.current?.pending?prior.current:undefined);
  useLayoutEffect(()=>{if(offeringsReady&&offering)prior.current=offering;},[offeringsReady,offering?.id]);
  const subjectName=(row:CurriculumOffering)=>{
    const subject=catalog.value?.data?.find(item=>item.id===row.subjectId);
    return (locale==="ar"?row.subjectNameAr??subject?.nameAr:row.subjectNameDe??subject?.nameDe)??"";
  };
  const label=(row:CurriculumOffering)=>[subjectName(row),offeringText(row,locale)].filter(Boolean).join(" · ");
  const chosen=guardian?pupils:courses,offline=!chosen.value?.data&&!!chosen.value?.error&&typeof navigator!=="undefined"&&!navigator.onLine&&!denied(chosen.value.error);
  if(guardian)return <>
    {offline?<AsyncSurface locale={locale} state={{kind:"offline",retry:pupils.retry}}/>:
      <TimetableRead locale={locale} result={pupils} shape="roster" showRefresh>{items=>items.length?
        <div className={compactGuardian?"guardian-inline-scope guardian-evaluation-scope":"guardian-inline-scope"}><GuardianChildMenu locale={locale} choices={items} selected={activeChild} enabled={childrenReady} onSelect={chooseChild}/>{compactGuardian&&activeChild?.currentClass&&<small><bdi>{locale==="ar"?activeChild.currentClass.nameAr:activeChild.currentClass.nameDe}</bdi></small>}</div>:
        childrenReady&&!childRefused?<AsyncSurface locale={locale} state={{kind:"empty",message:locale==="ar"?"لا يوجد أطفال مرتبطون بحسابك حاليًا.":"Mit Ihrem Konto sind derzeit keine Kinder verknüpft."}}/>:null}</TimetableRead>}
    {childRefused&&<AsyncSurface locale={locale} state={{kind:"forbidden"}}/>}
    {activeChild&&!childRefused&&render({child:activeChild.id,version,initial,scopeReady:childrenReady,refresh})}
  </>;
  if(!teacher)return null;
  return <>
    {offline?<AsyncSurface locale={locale} state={{kind:"offline",retry:courses.retry}}/>:
      <TimetableRead locale={locale} result={courses} shape="roster" showRefresh>{()=>choices.length?<label className="auth-card academic-course-scope">
        {locale==="ar"?"المادة والفصل والسنة":"Fach, Klasse und Schuljahr"}
        <NativeScopeSelect value={offering?.id??""} disabled={!offeringsReady} onChange={event=>{
          const id=event.target.value;if(!offeringsReady||offering?.id===id||!choices.some(row=>row.id===id))return;
          const action=()=>setSelected(id),guard=gate.current;
          if(guard)guard.requestExit(action,event.currentTarget);else action();
        }}>
          {!offering&&<option value="">{dictionary(locale).choose}</option>}
          {choices.map(row=><option value={row.id} key={row.id}>{label(row)}</option>)}
        </NativeScopeSelect>
        {offering&&<AcademicScopeValue>{label(offering)}</AcademicScopeValue>}
      </label>:offeringsReady&&!requested&&!initial?<AsyncSurface locale={locale} state={{kind:"empty",message:staffEmptyMessage}}/>:null}</TimetableRead>}
    {initial&&!selected&&<TimetableRead locale={locale} result={initialEvaluation} shape="detail">{()=>null}</TimetableRead>}
    {offeringsReady&&!!requested&&!offering&&<AsyncSurface locale={locale} state={{kind:"forbidden"}}/>}
    {retained&&(!initial||selected||directRecord)&&render({offering:retained,version,initial:selected?undefined:initial,initialEvaluation:selected?undefined:directRecord,
      scopeReady:offeringsReady&&offering?.id===retained.id&&(!initial||!!selected||directRecord?.offeringId===offering?.id),refresh})}
  </>;
}

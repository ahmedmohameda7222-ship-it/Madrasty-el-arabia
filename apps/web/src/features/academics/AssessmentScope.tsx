"use client";

import { NativeScopeSelect } from "../../ui/NativeControls";
import { useEffect,useState,type ReactNode } from "react";
import { childSummarySchema,curriculumOffering,curriculumSubject,type CurriculumOffering,type Locale } from "@madrasty/contracts";
import { dictionary } from "@/i18n";
import { useAccountScope } from "@/ui/AccountScope";
import { useAuthorizedGuardianChild } from "@/features/school/useAuthorizedGuardianChild";
import { GuardianChildMenu } from "@/features/school/GuardianChildMenu";
import { AsyncSurface } from "@/ui/AsyncSurface";
import { TimetableRead,useTimetableRead } from "@/features/school/timetable/shared";
import { AcademicOfferingScope, AcademicScopeValue, offeringText } from "./shared";

const children=childSummarySchema.array(),offerings=curriculumOffering.array(),subjects=curriculumSubject.array();
export type AssessmentContext={child?:string;offering?:CurriculumOffering;version:number;initial?:string};
export function AssessmentScope({locale,initialChild,initial,allow,children:render,staffEmptyMessage}:{
  locale:Locale;initialChild?:string;initial?:string;allow:(offering:CurriculumOffering)=>boolean;staffEmptyMessage?:string;
  children:(scope:AssessmentContext)=>ReactNode;
}){
  const {persona}=useAccountScope();
  const guardian=persona==="guardian";
  const [selected,setSelected]=useState(guardian?initialChild??"":"");
  const [version,setVersion]=useState(0);
  useEffect(()=>{
    const reload=()=>setVersion((n)=>n+1);
    window.addEventListener("focus",reload);
    return ()=>window.removeEventListener("focus",reload);
  },[]);
  const pupils=useTimetableRead(guardian?"/me/children?limit=100":null,children,version);
  const courses=useTimetableRead(guardian?null:"/academics/offerings",offerings,version);
  const catalog=useTimetableRead(guardian?null:"/academics/subjects?limit=100",subjects,version);
  const childScope=useAuthorizedGuardianChild(pupils.value?.data,initialChild,guardian);
  if(guardian){
    const linked=childScope.selected;
    return <>
      <TimetableRead locale={locale} result={pupils}>{(items)=>items.length?<div className="guardian-inline-scope"><GuardianChildMenu locale={locale} choices={items} selected={linked} onSelect={childScope.choose}/></div>:<AsyncSurface locale={locale} state={{kind:"empty",message:locale==="ar"?"لا يوجد أطفال مرتبطون بحسابك حاليًا.":"Mit Ihrem Konto sind derzeit keine Kinder verknüpft."}}/>}</TimetableRead>
      {linked&&render({child:linked.id,version,initial:childScope.allowInitial?initial:undefined})}
    </>;
  }
  const options=courses.value?.data?.filter(item=>persona==="admin"||allow(item))??[];
  const picked=options.find((item)=>item.id===selected)??options[0];
  const subjectName = (offering: CurriculumOffering) => {
    const subject = catalog.value?.data?.find(entry => entry.id === offering.subjectId);
    return subject ? (locale === "ar" ? subject.nameAr : subject.nameDe) : "";
  };
  return <>
    <TimetableRead locale={locale} result={courses}>{()=>options.length?<label className="auth-card academic-course-scope">
      {locale==="ar"?"المادة والفصل والسنة":"Fach, Klasse und Schuljahr"}
      <NativeScopeSelect value={picked?.id??""} onChange={(event)=>setSelected(event.target.value)}>
        {options.map(item => <option value={item.id} key={item.id}>{[subjectName(item), offeringText(item, locale)].filter(Boolean).join(" · ")}</option>)}
      </NativeScopeSelect>
      {persona === "teacher" && picked && <AcademicOfferingScope offering={picked} locale={locale} subject={subjectName(picked)}/>}
    </label>:!initial&&<AsyncSurface locale={locale} state={{kind:"empty",message:staffEmptyMessage}}/>}</TimetableRead>
    {(picked||initial)&&render({offering:picked,version,initial:selected?undefined:initial})}
  </>;
}

"use client";
import {useEffect,useLayoutEffect,useRef,useState} from "react";
import Link from "next/link";
import {z} from "zod";
import {assignmentWithSubstitutesSchema,publishingOptions,type Locale,type SchoolClass,type SchoolYear} from "@madrasty/contracts";
import {ApiResponseError,requestApi} from "@/api/client";
import {dictionary,localizedError} from "@/i18n";
import {AsyncSurface} from "@/ui/AsyncSurface";
import {NativeButton} from "@/ui/NativeControls";
import type {ClassExitState,ClassExitStatus} from "./Enrollments";
import css from "./StaffWorkspace.module.css";
const rows=assignmentWithSubstitutesSchema.array();
type Assignment=z.infer<typeof assignmentWithSubstitutesSchema>;
export function ClassTeachersPanel({locale,schoolClass,year,canManage=true,exitState,onExitStatus}:{
  locale:Locale;schoolClass:SchoolClass;year:SchoolYear;canManage?:boolean;exitState?:ClassExitState;onExitStatus?:(status:ClassExitStatus)=>void;
}){
 const ar=locale==="ar",title=ar?"مدرسو الفصل":"Lehrkräfte dieser Klasse";
 const [assignments,setAssignments]=useState<Assignment[]>([]),[today,setToday]=useState("");
 const [loading,setLoading]=useState(true),[readProblem,setReadProblem]=useState<unknown>(),[attempt,reload]=useState(0);
 const [hasRead,setHasRead]=useState(false),retryFocus=useRef(false);
 useLayoutEffect(()=>{const clean=():ClassExitStatus=>"clean";if(exitState)exitState.current=clean;onExitStatus?.("clean");return()=>{if(exitState?.current===clean)exitState.current=null;};},[exitState,onExitStatus]);
 useEffect(()=>{
   const abort=new AbortController();setLoading(true);
   Promise.all([requestApi(`/school/classes/${schoolClass.id}/assignments`,rows,{signal:abort.signal}),requestApi("/school/publishing-options",publishingOptions,{signal:abort.signal})]).then(([a,b])=>{
     if(abort.signal.aborted)return;
     setAssignments(a.data.filter(row=>row.classId===schoolClass.id));setToday(b.data.schoolDate);setHasRead(true);setReadProblem(undefined);
   }).catch(error=>{if(!abort.signal.aborted){setReadProblem(error);if(error instanceof ApiResponseError&&[401,403,404].includes(error.status)){setAssignments([]);setToday("");setHasRead(false);}}})
   .finally(()=>{if(!abort.signal.aborted)setLoading(false);});
   return()=>abort.abort();
 },[schoolClass.id,attempt]);
 useLayoutEffect(()=>{if(!loading&&retryFocus.current){retryFocus.current=false;document.getElementById(readProblem?"classes-teacher-retry":"classes-teacher-heading")?.focus({preventScroll:true});}},[loading,readProblem]);
 const readDenied=readProblem instanceof ApiResponseError&&[401,403,404].includes(readProblem.status);
 const displayedDay=schoolClass.rosterDate??today;
 const exactAssignments=assignments.filter(a=>!!displayedDay&&a.classId===schoolClass.id&&!a.revoked&&a.from<=displayedDay&&displayedDay<a.untilExclusive);
 const visibleTeachers=exactAssignments.filter((item,index,all)=>all.findIndex(row=>row.staffId===item.staffId)===index);
 const detailUrl=`/${locale}/school/more/assignments?advanced=1&year=${year.id}&class=${schoolClass.id}`;
 if(readDenied)return <AsyncSurface locale={locale} state={{kind:"forbidden"}}/>;
 return <section className={`${css.card} class-teachers-surface`} aria-label={title} data-classes-restoring={loading&&!hasRead&&!readProblem?"true":undefined}>
   <h2 id="classes-teacher-heading" tabIndex={-1} className={css.cardTitle}>{title}</h2>
   {readProblem!=null&&<div><p role="alert" className={css.error}>{readProblem instanceof ApiResponseError?localizedError(locale,readProblem.messageKey):dictionary(locale)["error.unavailable"]}</p><NativeButton id="classes-teacher-retry" busy={loading} onClick={()=>{retryFocus.current=true;reload(v=>v+1);}}>{dictionary(locale).retry}</NativeButton></div>}
   {loading&&!hasRead&&!readProblem?<AsyncSurface locale={locale} state={{kind:"initialLoading",shape:"roster"}}/>:hasRead?<div className={css.assignmentList}>
     {!displayedDay?<p className={css.muted}>{ar?"التاريخ غير مؤكد":"Stichtag nicht bestätigt"}</p>:visibleTeachers.length===0?<p className={css.muted}>{ar?"لم يُعيَّن مدرس":"Keine Lehrkraft zugeordnet"}</p>:visibleTeachers.map(a=><div key={a.id} className={css.assignmentRow}><strong><bdi>{a.staffName}</bdi></strong></div>)}
   </div>:null}
   {canManage&&hasRead&&!loading&&!readProblem&&<Link id="classes-teacher-advanced" className={css.smallButton} href={detailUrl}>{ar?"تكليفات الفصل":"Klasseneinsätze"}</Link>}
 </section>;
}

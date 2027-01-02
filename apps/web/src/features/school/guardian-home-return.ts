import {homeTeachingContextSchema,schoolDateSchema,type Locale,type Persona} from '@madrasty/contracts';

// Only the four confirmed guardian Home entry routes opt in. Existing detail
// back chains retain their ownership; a route parameter is never authorization.
export function guardianHomeReturn(locale:Locale,pathname:string,persona:Persona,query:Pick<URLSearchParams,'get'|'has'>):string|undefined {
  const child=query.get('returnChild');
  if(persona!=='guardian'||query.get('from')!=='home'||!child||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(child))return undefined;
  if(['work','exam','invoice','receipt','item','evaluation','row','request'].some(key=>query.has(key)))return undefined;
  const root=`/${locale}/school`;
  if(![`${root}/children/${child}/excuse`,`${root}/more/homework`,`${root}/more/exams`,`${root}/more/finance-reports`].includes(pathname))return undefined;
  return `${root}/home`;
}

/** Only the exact internal contextual lesson route returns to Teacher Home. */
export function teacherLessonHomeReturn(locale:Locale,pathname:string,persona:Persona,query:Pick<URLSearchParams,"get"|"has">):string|undefined{
  const root=`/${locale}/school`;
  if(persona!=="teacher"||query.get("from")!=="home"||query.has("child")||query.has("activity"))return undefined;
  if(pathname===root+"/more/unterricht")return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(query.get("slot")??"")&&schoolDateSchema.safeParse(query.get("date")).success?root+"/home":undefined;
  if(pathname!==root+"/more/academics")return undefined;
  const target=homeTeachingContextSchema.safeParse({offeringId:query.get("offering"),classId:query.get("class"),assignmentId:query.get("assignment"),date:query.get("date")});
  return target.success?root+"/home":undefined;
}

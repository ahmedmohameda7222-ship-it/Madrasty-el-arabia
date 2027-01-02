import type {z} from "zod";
import type {assignmentWithSubstitutesSchema,Locale} from "@madrasty/contracts";
type Assignment=z.infer<typeof assignmentWithSubstitutesSchema>;
// Only exact-offering academic actions. Daily attendance and class-wide messages
// are intentionally NOT conferred by routine subject admission. Lesson attendance
// resolves the actual dated timetable teacher independently.
export const subjectAssignmentCapabilities=["academics.plan","academics.log","academics.grade","academics.publish"] as const;
export function assignmentKindLabel(row:Assignment,locale:Locale){
  if(row.kind==="subject")return (locale==="ar"?row.subjectNameAr:row.subjectNameDe)??(locale==="ar"?"مادة غير مؤكدة":"Fach nicht bestätigt");
  return row.kind==="primary"?(locale==="ar"?"مسؤول الفصل":"Klassenleitung"):(locale==="ar"?"مساندة الفصل":"Klassenunterstützung");
}
export function groupAssignmentsBySubject(rows:Assignment[],locale:Locale){
  const groups=new Map<string,{key:string;label:string;rows:Assignment[]}>();
  for(const row of rows){
    const key=row.kind==="subject"?"subject:"+(row.subjectId??row.id):row.kind;
    const group=groups.get(key)??{key,label:assignmentKindLabel(row,locale),rows:[]};
    group.rows.push(row);groups.set(key,group);
  }
  return [...groups.values()].sort((a,b)=>a.label.localeCompare(b.label,locale));
}
export function assignmentStatus(row:Pick<Assignment,"revoked"|"from"|"untilExclusive">,today:string,locale:Locale){
  const ar=locale==="ar";
  return row.revoked?(ar?"ملغى":"Widerrufen"):!today?(ar?"التاريخ غير مؤكد":"Stichtag nicht bestätigt"):row.untilExclusive<=today?(ar?"منتهٍ":"Beendet"):row.from>today?(ar?"قادِم":"Geplant"):(ar?"ساري":"Aktiv");
}

import type {Locale} from "@madrasty/contracts";
import {MoreLink} from "@/ui/MoreGroup";
import {NativeSurface} from "@/ui/NativeControls";
import {AsyncSurface} from "@/ui/AsyncSurface";

export type AdminMoreAccess={classes:boolean;staff:boolean;timetable:boolean;calendar:boolean;finance:boolean};

export function AdminMoreMenu({locale,access}:{locale:Locale;access:AdminMoreAccess}){
  const ar=locale==="ar",root=`/${locale}/school/more`;
  const rows=[
    {allowed:access.classes,path:"classes",label:ar?"الفصول وقيد الطلبة":"Klassen und Einschreibungen"},
    {allowed:access.staff,path:"assignments",label:ar?"المعلمون والإدارة":"Lehrkräfte und Verwaltung"},
    {allowed:access.timetable,path:"timetable",label:ar?"الجدول الأسبوعي":"Wochenplan"},
    {allowed:access.calendar,path:"calendar",label:ar?"السنة الدراسية والتقويم":"Schuljahr und Kalender"},
    {allowed:access.finance,path:"finance-reports",label:ar?"الحسابات":"Finanzen"},
  ].filter(row=>row.allowed);
  return <div className="more-index" data-admin-more>{rows.length?<section className="more-group" data-menu-section="admin">
    <NativeSurface><div className="more-rows">{rows.map(row=><MoreLink key={row.path} href={`${root}/${row.path}`}>{row.label}</MoreLink>)}</div></NativeSurface>
  </section>:<AsyncSurface locale={locale} state={{kind:"empty"}}/>}</div>;
}

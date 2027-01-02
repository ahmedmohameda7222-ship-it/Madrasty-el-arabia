"use client";

import { useSearchParams } from "next/navigation";
import type { Locale } from "@madrasty/contracts";
import { dictionary } from "@/i18n";
import { Icon } from "./Icon";
import { SchoolLink } from "./SchoolLink";
import { contextualBack } from "./contextual-back";

export function MoreBackLink({ locale, child, schoolClass, communication, guardianFallback, compact, className }: { locale: Locale; child?: string; schoolClass?: { year:string; id:string }; communication?: "chat"|"feed"|"calendar"|"home"; guardianFallback?:boolean; compact?: boolean; className?: string }) {
  const search=useSearchParams();
  // Retired guardian report-source bookmarks still return to the same child's
  // profile. Do not send a user through the removed presentation route.
  const legacyReportChild=search.get("returnReportChild"),legacyReportYear=search.get("returnReportYear");
  const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const legacyChild=legacyReportChild&&legacyReportYear&&uuid.test(legacyReportChild)&&uuid.test(legacyReportYear)?legacyReportChild:undefined;
  const route= {get:(key:string)=>key==="returnReportYear"||key==="returnReportChild"?null:search.get(key)};
  const {kind,href}=contextualBack({locale,child:child||legacyChild,schoolClass,communication,guardianFallback},route);
  const label = kind==="report"?(locale==="ar"?"العودة إلى التقرير":"Zurück zum Bericht"):kind==="calendar"?(locale==="ar"?"العودة إلى التقويم":"Zurück zum Kalender")
    :kind==="home"?(locale==="ar"?"العودة إلى الصفحة الرئيسية":"Zurück zu Start")
    :kind==="updates"?(locale==="ar"?"العودة إلى المستجدات":"Zurück zu Aktuelles")
    :kind==="communication"?(locale==="ar"?"العودة إلى التواصل":"Zurück zu Kontakt")
    :kind==="child"?(locale==="ar"?"العودة إلى ملف الطفل":"Zurück zum Kinderprofil")
    :kind==="family"?(locale==="ar"?"العودة إلى الأبناء":"Zurück zu den Kindern")
    :kind==="class"?(locale==="ar"?"العودة إلى الفصل":"Zurück zur Klasse"):dictionary(locale).backToMore;
  const shortLabel = kind==="report"?(locale==="ar"?"التقرير":"Bericht"):kind==="calendar"?(locale==="ar"?"التقويم":"Kalender")
    :kind==="home"?(locale==="ar"?"الرئيسية":"Start")
    :kind==="updates"?(locale==="ar"?"المستجدات":"Aktuelles")
    :kind==="communication"?(locale==="ar"?"التواصل":"Kontakt")
    :kind==="child"?(locale==="ar"?"ملف الطفل":"Kinderprofil")
    :kind==="family"?(locale==="ar"?"الأبناء":"Kinder")
    :kind==="class"?(locale==="ar"?"الفصل":"Klasse"):(locale==="ar"?"المزيد":"Mehr");
  return (
    <SchoolLink className={["plain-button", "more-back-link", className].filter(Boolean).join(" ")} href={href} aria-label={compact ? label : undefined} data-compact-family-back={compact&&kind==="family" ? "true" : undefined} data-compact-child-back={compact&&kind==="child" ? "true" : undefined} replace>
      <Icon name="back" />
      {compact ? shortLabel : label}
    </SchoolLink>
  );
}

export function ApplicationMoreBackLink({ locale }: { locale: Locale }) {
  const source = useSearchParams().get("from");
  return source === "more" ? <MoreBackLink locale={locale} /> : null;
}

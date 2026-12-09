"use client";

import { useSearchParams } from "next/navigation";
import type { Locale } from "@madrasty/contracts";
import { dictionary } from "@/i18n";
import { Icon } from "./Icon";
import { SchoolLink } from "./SchoolLink";
import { contextualBack } from "./contextual-back";

export function MoreBackLink({ locale, child, schoolClass, communication, guardianFallback, compact, className }: { locale: Locale; child?: string; schoolClass?: { year:string; id:string }; communication?: "chat"|"feed"|"calendar"|"home"; guardianFallback?:boolean; compact?: boolean; className?: string }) {
  const search=useSearchParams();
  const {kind,href}=contextualBack({locale,child,schoolClass,communication,guardianFallback},search);
  const label = kind==="report"?(locale==="ar"?"رجوع للتقرير":"Zurück zum Bericht"):kind==="calendar"?(locale==="ar"?"رجوع للتقويم":"Zurück zum Kalender")
    :kind==="home"?(locale==="ar"?"رجوع للصفحة الرئيسية":"Zurück zu Start")
    :kind==="updates"?(locale==="ar"?"رجوع للمستجدات":"Zurück zu Aktuelles")
    :kind==="communication"?(locale==="ar"?"رجوع للتواصل":"Zurück zu Kontakt")
    :kind==="child"?(locale==="ar"?"رجوع لملف الطفل":"Zurück zum Kinderprofil")
    :kind==="family"?(locale==="ar"?"رجوع للأبناء":"Zurück zu den Kindern")
    :kind==="class"?(locale==="ar"?"رجوع للفصل":"Zurück zur Klasse"):dictionary(locale).backToMore;
  const shortLabel = kind==="report"?(locale==="ar"?"التقرير":"Bericht"):kind==="calendar"?(locale==="ar"?"التقويم":"Kalender")
    :kind==="home"?(locale==="ar"?"الرئيسية":"Start")
    :kind==="updates"?(locale==="ar"?"المستجدات":"Aktuelles")
    :kind==="communication"?(locale==="ar"?"التواصل":"Kontakt")
    :kind==="child"?(locale==="ar"?"ملف الطفل":"Kinderprofil")
    :kind==="family"?(locale==="ar"?"الأبناء":"Kinder")
    :kind==="class"?(locale==="ar"?"الفصل":"Klasse"):(locale==="ar"?"المزيد":"Mehr");
  return (
    <SchoolLink className={["plain-button", "more-back-link", className].filter(Boolean).join(" ")} href={href} aria-label={compact ? label : undefined} replace>
      <Icon name="back" />
      {compact ? shortLabel : label}
    </SchoolLink>
  );
}

export function ApplicationMoreBackLink({ locale }: { locale: Locale }) {
  const source = useSearchParams().get("from");
  return source === "more" ? <MoreBackLink locale={locale} /> : null;
}

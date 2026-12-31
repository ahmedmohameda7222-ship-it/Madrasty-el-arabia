"use client";
import Link from "next/link";
import {usePathname} from "next/navigation";

export default function UnavailableSchoolResource(){
  const locale=usePathname().split("/")[1]==="de"?"de":"ar";
  return <main className="auth-card auth-form" dir={locale==="ar"?"rtl":"ltr"}>
    <h1>{locale==="ar"?"المحتوى غير متاح":"Inhalt nicht verfügbar"}</h1>
    <p>{locale==="ar"?"قد يكون المحتوى حُذف أو لم يعد منشورًا أو لم تعد تملك صلاحية الاطلاع عليه.":"Der Inhalt wurde möglicherweise entfernt, ist nicht mehr veröffentlicht oder du hast keinen Zugriff mehr."}</p>
    <Link className="plain-button native-button" href={`/${locale}/school/home`}>{locale==="ar"?"العودة إلى المدرسة":"Zur Schule zurück"}</Link>
  </main>;
}

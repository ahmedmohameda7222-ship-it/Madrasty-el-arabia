import { displayPath } from "@/i18n/presentation";
import { presentationParams } from "@/server/identity/ui-locale";
import { cookies } from "next/headers";
import type { Locale } from "@madrasty/contracts";
import { z } from "zod";
import { SchoolHeader } from "@/ui/Shell";
import { RecoveryLink } from "@/features/identity/SecurityForms";
import {safeSchoolResourceReturn} from "@/features/school/resourceDestination";
import { SignInForm } from "@/features/identity/SessionControls";
import { OptionalInstallLink } from "@/features/identity/OptionalInstallLink";

export default async function SignIn({ params, searchParams }: {
  params: Promise<{ locale: Locale }>;
  searchParams: Promise<{ next?: string; android?: string; passwordChanged?: string }>;
}) {
  const [{ locale }, { next, android, passwordChanged }, jar] = await Promise.all([presentationParams(params), searchParams, cookies()]);
  const home = `/${locale}/school/home`;
  const safePaths = ["home", "students", "attendance", "children", "messages", "calendar", "more"];
  const candidate = typeof next === "string" ? displayPath(next,locale) : undefined;
  const noticeInbox = `/${locale}/school/more/notifications`;
  const noticePrefix = noticeInbox + "?notice=";
  const noticeLink = candidate?.startsWith(noticePrefix) && z.uuid().safeParse(candidate.slice(noticePrefix.length)).success;
  const safe = safePaths.some((tab) => candidate === `/${locale}/school/${tab}`) || candidate === noticeInbox || noticeLink;
  const destination = safe && candidate ? candidate : safeSchoolResourceReturn(locale,candidate)??home;
  const refreshable = jar.has("__Host-madrasty-refresh") || jar.has("madrasty-refresh");
  return (
    <main className="public-page public-sign-in">
      <SchoolHeader locale={locale} />
      {android === "1" && <p className="notice">{locale === "ar"
        ? "افتح رابط المتابعة في التطبيق على الجهاز الذي بدأت منه، أو سجّل الدخول هنا."
        : "Öffnen Sie den Link in der App auf dem ursprünglichen Gerät oder melden Sie sich hier an."}</p>}
      {passwordChanged === "1" && <p className="notice" role="status">{locale === "ar" ? "سجّل الدخول بكلمة السر الجديدة." : "Bitte melden Sie sich mit Ihrem neuen Passwort an."}</p>}
      <SignInForm locale={locale} destination={destination} refreshable={refreshable} />
      <div className="public-sign-in-actions">
        <RecoveryLink locale={locale} />
        <p data-invitation-guidance>{locale==="ar"?"هل هذه أول مرة؟ افتح رابط الدعوة الذي أرسلته المدرسة لإنشاء حسابك.":"Zum ersten Mal hier? Öffnen Sie den Einladungslink Ihrer Schule, um Ihr Konto einzurichten."}</p>
        <OptionalInstallLink locale={locale} />
      </div>
    </main>
  );
}

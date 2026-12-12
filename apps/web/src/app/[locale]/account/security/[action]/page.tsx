import { presentationParams } from "@/server/identity/ui-locale";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Link from "next/link";
import type { Locale } from "@madrasty/contracts";
import { dictionary } from "@/i18n";
import { Icon } from "@/ui/Icon";
import { SchoolHeader } from "@/ui/Shell";
import { EmailAction } from "@/features/identity/SecurityForms";

export const metadata: Metadata = { referrer: "no-referrer", robots: { index: false, follow: false } };
type Route = { locale: Locale; action: string };

export default async function EmailActionPage({ params, searchParams }: {
  params: Promise<Route>;
  searchParams: Promise<{ token_hash?: string }>;
}) {
  const [{ locale, action }, values] = await Promise.all([presentationParams(params), searchParams]);
  if (action !== "recover" && action !== "email" && action !== "activate") notFound();
  const token = typeof values.token_hash === "string" ? values.token_hash : undefined;
  return (
    <main className="public-page public-security-action"><SchoolHeader locale={locale} />
      <Link className="plain-button more-back-link" href={`/${locale}/account/sign-in`}><Icon name="back"/>{dictionary(locale).back}</Link>
      <EmailAction locale={locale} action={action} token={token} />
    </main>
  );
}

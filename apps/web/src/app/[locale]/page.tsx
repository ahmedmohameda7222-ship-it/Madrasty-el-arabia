import { presentationParams } from "@/server/identity/ui-locale";
import { localeSchema, type Locale } from "@madrasty/contracts";
import { notFound, redirect } from "next/navigation";
import { webSchoolSession } from "@/server/identity/web-session";

export default async function Launch({ params }: { params: Promise<{ locale: Locale }> }) {
  const { locale } = await presentationParams(params);
  if (!localeSchema.safeParse(locale).success) notFound();
  const session = await webSchoolSession();
  redirect(session ? `/${locale}/school/home` : `/${locale}/account/sign-in`);
}

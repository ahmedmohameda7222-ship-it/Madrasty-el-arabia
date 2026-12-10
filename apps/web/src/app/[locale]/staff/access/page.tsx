import { presentationParams } from "@/server/identity/ui-locale";
import { redirect } from "next/navigation";
import type { Locale } from "@madrasty/contracts";

export default async function StaffAccessPage({ params }: { params: Promise<{ locale: Locale }> }) {
  const { locale } = await presentationParams(params);
  redirect(`/${locale}/school/more/assignments`);
}

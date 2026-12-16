"use client";

import { dictionary } from "@/i18n";
import { SkeletonLayout, usePendingTiming } from "@/ui/AsyncSurface";

/** Locale-aware route fallback; the authenticated shell remains mounted. */
export default function LoadingSchoolRoute() {
  const {delayed,slow}=usePendingTiming();
  return <section className="school-route-loading" data-async-state="loading" aria-busy="true">
    <p role="status" className={slow ? "status" : "screen-reader-only"}>
      <span className="route-loading-ar" lang="ar">{slow?dictionary("ar").stillLoading:dictionary("ar").loading}</span>
      <span className="route-loading-de" lang="de">{slow?dictionary("de").stillLoading:dictionary("de").loading}</span>
    </p>
    {delayed&&<SkeletonLayout shape="generic"/>}
  </section>;
}

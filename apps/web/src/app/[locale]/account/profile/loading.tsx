"use client";
import {dictionary} from "@/i18n";
import {SkeletonLayout,usePendingTiming} from "@/ui/AsyncSurface";
export default function LoadingProfileRoute(){
  const {delayed,slow}=usePendingTiming();
  return <main className="public-page profile-route-recovery profile-route-loading">
    <section className="school-route-loading" data-async-state="loading" aria-busy="true">
      {/* This explicit route must also be visibly non-private before hydration.
          Keep the existing delayed skeleton; no background refresh uses this fallback. */}
      <p role="status" className="status">
        <span className="route-loading-ar" lang="ar">{slow?dictionary("ar").stillLoading:dictionary("ar").loading}</span>
        <span className="route-loading-de" lang="de">{slow?dictionary("de").stillLoading:dictionary("de").loading}</span>
      </p>
      {delayed&&<SkeletonLayout shape="settings"/>}
    </section>
  </main>;
}

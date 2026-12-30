"use client";

import { useEffect, useState } from "react";
import { dictionary } from "@/i18n";
import type { Locale, Persona } from "@madrasty/contracts";
import { greetingAtHour } from "./greeting";

// A greeting is personal presentation, not an academic date calculation.
// Use the user's device-local clock; keep SSR/hydration deterministic.
export function HomeGreeting({ locale, name, persona }: { locale: Locale; name?: string | null; persona?: Persona }) {
  const [hour, setHour] = useState<number | null>(null);
  useEffect(() => {
    const update = () => setHour(new Date().getHours());
    update();
    const timer = window.setInterval(update, 1000 * 30);
    window.addEventListener("focus", update);
    window.addEventListener("pageshow", update);
    document.addEventListener("visibilitychange", update);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", update);
      window.removeEventListener("pageshow", update);
      document.removeEventListener("visibilitychange", update);
    };
  }, []);
  return <><h1 className="home-timed-greeting">{greetingAtHour(locale, hour)}{name?.trim() && <>{locale === "ar" ? "، " : ", "}<bdi>{name}</bdi></>}</h1>{persona && <small role="status" data-active-role={persona}>{dictionary(locale)[persona]}</small>}</>;
}

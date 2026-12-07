export function greetingAtHour(locale: "ar" | "de", hour: number | null): string {
  if (hour === null) return locale === "ar" ? "مرحبًا" : "Hallo";
  const morning = hour >= 5 && hour < 12;
  const day = hour >= 12 && hour < 18;
  return locale === "ar"
    ? morning ? "صباح الخير" : day ? "مرحبًا" : "مساء الخير"
    : morning ? "Guten Morgen" : day ? "Guten Tag" : "Guten Abend";
}

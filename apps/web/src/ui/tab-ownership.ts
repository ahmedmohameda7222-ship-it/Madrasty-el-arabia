import type { Persona } from "@madrasty/contracts";

export type Destination = "home" | "students" | "attendance" | "children" | "messages" | "calendar" | "more";
type CommunicationSection = "home" | "feed" | "chat";

/** Visual ownership is independent of route authorization, child choice and payer scope. */
export function resolveSchoolTab({persona,pathname,root,destinations,commSection,returnChild}: {
  persona: Persona;
  pathname: string;
  root: string;
  destinations: readonly Destination[];
  commSection?: CommunicationSection;
  returnChild?: string;
}): Destination {
  const relative = pathname.startsWith(root + "/") ? pathname.slice(root.length + 1) : "";
  if (persona === "guardian") {
    const childOwned = new Set(["academics","reports","homework","curriculum","exams","evaluations","timetable","attendance","enrollment-stops","invoices","finance-reports","receipts"]);
    const parts = relative.split("/");
    if (parts[0] === "children" || (parts[0] === "more" && childOwned.has(parts[1] ?? ""))) return "children";
    // A validated explicit child-origin navigation context affects shared pages, not permission checks.
    if (returnChild && (parts[0] === "calendar" || (parts[0] === "more" && ["calendar","events","news","updates","broadcasts"].includes(parts[1] ?? "")))) return "children";
  }
  return commSection === "home" || commSection === "feed" ? "home" : commSection ? "messages" :
    destinations.find(tab => pathname.startsWith(`${root}/${tab}/`) || pathname === `${root}/${tab}`) ??
      (pathname.includes("/account/") || pathname.endsWith("/directory") ? "more" : "home");
}

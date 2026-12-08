import type { Persona } from "@madrasty/contracts";

export type Destination = "home" | "students" | "attendance" | "children" | "messages" | "calendar" | "more";
type CommunicationSection = "home" | "feed" | "chat";

/** Visual ownership is independent of route authorization, child choice and payer scope. */
export function resolveSchoolTab({persona,pathname,root,destinations,commSection,returnChild,overlayCaller}: {
  persona: Persona;
  pathname: string;
  root: string;
  destinations: readonly Destination[];
  commSection?: CommunicationSection;
  returnChild?: string;
  overlayCaller?: string;
}): Destination {
  const relative = pathname.startsWith(root + "/") ? pathname.slice(root.length + 1) : "";
  if (persona === "guardian") {
    if (overlayCaller && (pathname === root.replace(/\/school$/, "/account/profile") || pathname === root+"/more/notifications")) {
      // Caller is sanitized by profileReturn; do not recurse through overlays.
      const caller = new URL(overlayCaller,"https://school.invalid");
      const path=caller.pathname;
      if(caller.origin==="https://school.invalid" && path!==pathname && path!==root+"/more/notifications"){
        const context=path===root.replace(/\/school$/,"/directory")?"chat":path===root+"/more/updates"?"home":[root+"/more/news",root+"/more/broadcasts"].includes(path)?"feed":undefined;
        const child=caller.searchParams.get("returnChild");
        return resolveSchoolTab({persona,pathname:path,root,destinations,commSection:context,returnChild:child&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(child)?child:undefined});
      }
    }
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

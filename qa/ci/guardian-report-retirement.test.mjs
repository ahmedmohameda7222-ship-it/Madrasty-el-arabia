import {readFileSync as read} from "node:fs";
import assert from "node:assert/strict";
import {test} from "node:test";

test("guardian and teacher formal report entry retired, Admin oversight and APIs unchanged",()=>{
 const family=read("apps/web/src/features/school/Families.tsx","utf8");
 const route=read("apps/web/src/app/[locale]/school/more/reports/page.tsx","utf8");
 const teacher=read("apps/web/src/app/[locale]/school/[tab]/page.tsx","utf8");
 const nativeFamily=read("apps/android/app/src/main/java/de/madrasty/app/school/FamiliesScreen.kt","utf8");
 const native=read("apps/android/app/src/main/java/de/madrasty/app/identity/SchoolWorkspace.kt","utf8");
 assert.doesNotMatch(family,/childLink\("more\/reports"/);
 assert.match(route,/if\(session\.activePersona==="guardian"\)/);
 assert.match(route,/redirect\(\x60\/\$\{locale\}\/school\/children/);
 assert.match(route,/if\(session\.activePersona==="admin"\)redirect/);
 assert.doesNotMatch(route,/<AcademicReport locale=/);
 assert.match(route,/redirect\(\x60\/\$\{locale\}\/school\/more\x60\)/);
 assert.doesNotMatch(teacher,/MoreLink href=.*\/more\/reports/);
 assert.doesNotMatch(nativeFamily,/ChildAction\(R\.string\.report_title|openReport:\(String\)/);
 assert.match(native,/is WorkspacePage\.Report -> persona==Persona\.Admin&&monitor/);
 assert.match(native,/requestedPage is WorkspacePage\.Report/);
 assert.match(native,/LaunchedEffect\(requestedPage\)\{state.switchRoot\(SchoolTab.More\)/);
 assert.doesNotMatch(native,/AcademicReportScreen/);
 assert.doesNotMatch(native,/rights\.allows\(WorkspacePage\.Report\(\)\)add/);
});
test("legacy report source Back points to the child without editing the frozen helper",()=>{
 const source=read("apps/web/src/ui/MoreBackLink.tsx","utf8");
 assert.match(source,/child:child\|\|legacyChild/);
 assert.match(source,/key==="returnReportYear"\|\|key==="returnReportChild"\?null:search\.get\(key\)/);
});

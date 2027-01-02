import assert from "node:assert/strict";
import {readFileSync as read} from "node:fs";
import test from "node:test";

const web=read("apps/web/src/features/school/Calendar.tsx","utf8");
const native=read("apps/android/app/src/main/java/de/madrasty/app/school/CalendarScreen.kt","utf8");
const de=read("apps/android/app/src/main/res/values-de/school_calendar.xml","utf8");
test("Calendar year presentation uses current real year, compact options, inclusive dates and explicit planned activation",()=>{
 assert.match(web,/chooseCalendarYear\(years \?\? \[\], today\)/);
 assert.match(web,/id="calendar-years"[\s\S]*?aria-label=\{t.options\}/);
 assert.doesNotMatch(web,/styles\.statCard|\{t.intro\}/);
 assert.match(web,/draft: "Geplant"/);
 assert.match(web,/endsExclusive: asExclusiveEnd\(yearEnd\).*state: "draft"/);
 assert.match(web,/years\.some\(y => y\.id !== chosen\.id && y\.state === "active"\)/);
 assert.match(native,/years\.firstOrNull\{it\.state=="active"&&today>=it\.start&&today<it\.end\}/);
 assert.match(native,/val state=year\?\.state\?:"draft"/);
 assert.match(native,/put\("endsExclusive",LocalDate\.parse\(end\)\.plusDays\(1\)\.toString\(\)\)/);
 assert.match(native,/label=if\(ending\)R.string.school_close_year else R.string.school_activate_year/);
 assert.match(native,/!ending\|\|confirmed/);
 assert.match(de,/<string name="school_draft">Geplant<\/string>/);
});
test("Calendar direct scope uses selected exception revision, exact scope and effective fallback without carrying other draft",()=>{
 assert.match(web,/classId: scope \|\| null, revision: direct\?\.revision \?\? 0/);
 assert.match(web,/if\(!dayChanged\)return/);
 assert.match(native,/directDay\(records,iso,scope\)\?:directDay\(records,iso,""\)/);
 assert.match(native,/date=iso;manualDate=iso;classId=scope/);
 assert.match(native,/reason=existing\?\.getString\("reason"\)\.orEmpty\(\);teaching=effectiveTeaching\(saved,iso,scope\)/);
 assert.match(native,/pick\(date,id\)/);
 assert.match(native,/manualDate==date.*reason\.isNotBlank\(\)&&dayValues\(\)!=baseline/);
 assert.match(native,/model.schoolCommand\(attempts,"\$path\/\$date","DELETE"/);
 assert.match(native,/check\(it.getBoolean\("deleted"\)&&it.getString\("id"\)==selectedDirect.getString\("id"\)\)/);
 assert.match(native,/if \(year\.state != "closed"\)/);
 assert.doesNotMatch(native,/ZoneId\.of\("Europe\/Berlin"\)/);
});

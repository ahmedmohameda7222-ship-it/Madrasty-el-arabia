import { fixtureApi } from "../support/api";
import { schoolClock as clock } from "./clock";
import type { FixtureSchool } from "./school";

// schoolFixtures refuses nonlocal targets. Seed only missing singleton settings
// in the disposable QA DB: the reporting clock requires a configured school.
export async function ensureReferenceSchool(school: FixtureSchool) {
  const admin = await school.bearer("admin", "admin");
  const settings = await fixtureApi(school, "/school/settings", {token:admin,persona:"admin"});
  if (settings.payload.data === null) {
    await fixtureApi(school, "/school/settings", {
      // Same idempotent command as setUpCalendar. Subsequent populated
      // journeys replay the creation rather than writing stale revision zero.
      method:"PATCH",token:admin,persona:"admin",key:school.run+".settings",
      body:{timezone:clock.timeZone,nameAr:"مدرسة اختبار",nameDe:"QA-Schule",currency:"EUR",dueDay:25,revision:0},
      status:[200,201],
    });
  }
}

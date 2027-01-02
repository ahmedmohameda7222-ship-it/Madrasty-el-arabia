import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";

const web=readFileSync(new URL("../apps/web/src/features/comms/NotificationCenter.tsx",import.meta.url),"utf8");
const native=readFileSync(new URL("../apps/android/app/src/main/java/de/madrasty/app/comms/NotificationCenter.kt",import.meta.url),"utf8");

test("All three school personas share the compact inbox and suppress per-row/filter/preferences actions",()=>{
  assert.match(web,/const compact=persona==="teacher"\|\|persona==="admin"\|\|persona==="guardian"/);
  assert.match(web,/\{!compact&&<>[\s\S]*?id="notice-filter-all"[\s\S]*?id="notice-filter-unread"/);
  assert.match(web,/!compact&&unread&&<div className="comms-notice-action"/);
  assert.match(web,/\{!compact&&<Link id="notice-preferences"/);
  assert.match(native,/val compact=actor\?\.persona==Persona\.Teacher\|\|actor\?\.persona==Persona\.Admin\|\|actor\?\.persona==Persona\.Guardian/);
  assert.match(native,/if\(!compact\)FlowRow\(horizontalArrangement/);
  assert.match(native,/if\(unread&&!compact\)Column/);
  assert.match(native,/if\(!compact\)item\(key="preferences"\)/);
});

test("Compact school unread dot supplies non-color status on both platforms",()=>{
  assert.match(web,/teacher-notice-dot/);
  assert.match(web,/teacher-notice-unread-label[^>]*>\{labels\.unread\}/);
  assert.match(native,/stateDescription=unreadLabel/);
  assert.match(native,/background\(MaterialTheme\.colorScheme\.primary,CircleShape\)/);
});

test("Compact school destination links cannot appear before an exact read receipt, including retry",()=>{
  const detail=web.split("function NoticeDetail(",2)[1].split("// An invitation",1)[0];
  assert.match(detail,/if\(exactReceipt\)setValue\(undefined\)/);
  assert.match(detail,/if\(!exactReceipt\)setValue\(data\)/);
  assert.match(detail,/receipt\.data\.id!==selected/);
  assert.ok(detail.indexOf('if(exactReceipt)setValue(data)')>detail.indexOf("receipt.data.id!==selected"));
  assert.match(native,/if\(exactReceipt\)check\(model.session\?\.actor==actor&&receipt\.getString\("id"\)==id/);
});

test("Compact school Web date/time uses short date and minute-level time as the Native short formatter",()=>{
  assert.match(web,/compact\?new Intl\.DateTimeFormat\(locale==="ar"\?"ar":"de-DE",\{dateStyle:"short",timeStyle:"short"\}\)\.format\(new Date\(entry\.createdAt\)\)/);
  assert.match(native,/DateTimeFormatter\.ofLocalizedDateTime\(FormatStyle\.SHORT\)/);
});

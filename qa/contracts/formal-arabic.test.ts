import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

test("Arabic loading, chat, notifications and school messaging copy is in Modern Standard Arabic", () => {
  const sources=[
    "apps/web/src/i18n/ar.json",
    "apps/web/src/features/comms/ThreadInbox.tsx",
    "apps/web/src/features/comms/NotificationCenter.tsx",
    "apps/web/src/server/comms/notifications.ts",
    "apps/android/app/src/main/res/values/strings.xml",
    "supabase/templates/recovery.html",
  ];
  for (const file of sources) {
    assert.doesNotMatch(readFileSync(file,"utf8"), /لسه|بتتحمّل|مفيش|دلوقتي|علشان|اتحدث الطلب|اتنشر|اتغيّر/,file);
  }
  const arabic=JSON.parse(readFileSync("apps/web/src/i18n/ar.json","utf8"));
  const german=JSON.parse(readFileSync("apps/web/src/i18n/de.json","utf8"));
  assert.equal(arabic.stillLoading,"جارٍ تحميل البيانات");
  assert.deepEqual(Object.keys(arabic).sort(),Object.keys(german).sort());
});

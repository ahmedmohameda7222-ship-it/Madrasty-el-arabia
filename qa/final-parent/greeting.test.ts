import assert from "node:assert/strict";
import { test } from "node:test";
import { greetingAtHour } from "../../apps/web/src/features/school/greeting.ts";

test("device-local greeting changes at 05:00, 12:00 and 18:00 in both languages", () => {
  for (const [hour, de, ar] of [
    [0, "Guten Abend", "مساء الخير"], [4, "Guten Abend", "مساء الخير"],
    [5, "Guten Morgen", "صباح الخير"], [11, "Guten Morgen", "صباح الخير"],
    [12, "Guten Tag", "مرحبًا"], [17, "Guten Tag", "مرحبًا"],
    [18, "Guten Abend", "مساء الخير"], [23, "Guten Abend", "مساء الخير"],
  ] as const) {
    assert.equal(greetingAtHour("de", hour), de);
    assert.equal(greetingAtHour("ar", hour), ar);
  }
  assert.equal(greetingAtHour("de", null), "Hallo");
  assert.equal(greetingAtHour("ar", null), "مرحبًا");
});

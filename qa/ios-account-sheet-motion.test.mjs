import {readFileSync} from "node:fs";
import test from "node:test";
import assert from "node:assert/strict";

const shell=readFileSync(new URL("../apps/web/src/ui/Shell.tsx",import.meta.url),"utf8");
const native=readFileSync(new URL("../apps/web/src/ui/NativeOverlays.tsx",import.meta.url),"utf8");

test("iPhone account options opt into in-place bottom-sheet motion without sweeping in other dialogs",()=>{
  const owners=shell.match(/<NativeOverlay[^>]*\banimatePresence\b[^>]*>/g)??[];
  assert.equal(owners.length,1);
  assert.match(owners[0],/account-actions/);
  assert.match(native,/closest\(["']\.school-shell\[data-platform="ios"\]["']/);
  assert.match(native,/prefers-reduced-motion: reduce/);
});

test("dismissal animates the existing dialog without retaining programmatic closes or duplicating callbacks",()=>{
  assert.match(native,/presenceAnimation\.current\?\.cancel\(\)[\s\S]{0,170}if \(dialog\.open\) dialog\.close\(\)/);
  assert.match(native,/function requestDismiss[\s\S]*?motion\.finished[\s\S]*?dismiss\.current\(\)/);
  assert.match(native,/data-sheet-close[\s\S]*?requestDismiss/);
});

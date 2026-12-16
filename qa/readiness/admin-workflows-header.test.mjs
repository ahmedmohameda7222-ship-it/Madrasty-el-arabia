import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const web = readFileSync("apps/web/src/ui/Shell.tsx", "utf8");
const native = readFileSync("apps/android/app/src/main/java/de/madrasty/app/ui/SchoolShell.kt", "utf8");
const workspace = readFileSync("apps/android/app/src/main/java/de/madrasty/app/identity/SchoolWorkspace.kt", "utf8");

test("authenticated web header offers actual independent settings route", () => {
  assert.match(web, /href=\{settingsHref\} className="plain-button app-settings-trigger account-settings-action"/);
  assert.match(web, /settingsHref=\{settingsHref\}/);
  assert.match(web, /onPreferences=pathname===.*account\/preferences/);
  const overlay = readFileSync("apps/web/src/ui/NativeOverlays.tsx", "utf8");
  assert.match(web, /<NativeOverlay[^>]*account-actions[\s\S]*?href=\{settingsHref\}[\s\S]*?<\/NativeOverlay>/);
  assert.match(overlay, /return <dialog[\s\S]*?dialog.showModal\(\)/);
  assert.match(web, /onProfile\|\|onPreferences\|\|noticeBack/);
  assert.match(web, /noticeBack=onNotifications&&\(noticeDetail\|\|noticeFromPreferences\|\|actor.persona==="guardian"\|\|!!noticeCaller\)/);
});
test("native shell keeps settings alongside profile and opens existing Account destination", () => {
  assert.match(native, /InterfaceSettingsAction\(settingsAction\)/);
  assert.doesNotMatch(native, /if\(profileAction==null\)InterfaceSettingsAction/);
  assert.match(workspace, /settingsAction=\{state.open\(WorkspacePage.Account\)\}/);
});

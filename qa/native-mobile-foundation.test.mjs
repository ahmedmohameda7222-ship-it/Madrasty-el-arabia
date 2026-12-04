import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const read = (file) => readFileSync(new URL("../" + file, import.meta.url), "utf8");
test("Android native theme uses approved blue, warm canvas, exact dark base, and Material shapes", () => {
  const theme = read("apps/android/app/src/main/java/de/madrasty/app/ui/SchoolTheme.kt");
  for (const token of ["primary = Color(0xFF365D91)", "background = Color(0xFFF7F5EF)", "background = Color(0xFF121212)", "shapes = schoolShapes"]) assert.ok(theme.includes(token), token);
  const hero = read("apps/android/app/src/main/java/de/madrasty/app/ui/RoleHero.kt");
  assert.ok(hero.includes("Color(0xFF2355A0) to R.drawable.notebook_admin"));
  assert.ok(hero.includes("RoundedCornerShape(28.dp)"));
  const home = read("apps/android/app/src/main/java/de/madrasty/app/school/SchoolHomeScreen.kt");
  assert.ok(home.includes("shape=RoundedCornerShape(28.dp)"));
});
test("iOS entry is a real SwiftUI app with native controls, no webview, and original artwork", () => {
  const app = read("apps/ios/App/MadrastyApp.swift");
  const root = read("apps/ios/App/RootView.swift");
  assert.ok(app.includes("@main"));
  assert.ok(app.includes("NavigationStack"));
  assert.ok(root.includes(".glassProminent"));
  assert.ok(app.includes("RoundedRectangle(cornerRadius: 26, style: .continuous)"));
  assert.ok(!/WKWebView|WebView/.test(app + root));
  assert.equal(read("apps/ios/App/Assets.xcassets/NotebookAdmin.imageset/notebook-admin.svg"), read("apps/web/public/notebook-admin.svg"));
});

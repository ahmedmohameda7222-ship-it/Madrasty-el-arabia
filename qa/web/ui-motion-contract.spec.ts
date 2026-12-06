import {readFileSync,mkdirSync} from "node:fs";
import {expect,test} from "@playwright/test";
import {schoolFixtures} from "../fixtures/school";
import {localOrigin} from "../support/target";

const source=readFileSync("apps/web/src/app/school.css","utf8").replace(/\/\*[\s\S]*?\*\//g,"");

test("whole-web motion CSS has no forbidden keyframes, all-transitions or zero-scale entrances",()=>{
  expect(source).not.toMatch(/transition\s*:\s*all\b/i);
  expect(source).not.toMatch(/scale\(\s*0(?:\.0+)?\s*\)/i);
  expect([...source.matchAll(/@keyframes\s+([\w-]+)/g)].map((m)=>m[1])).toEqual(["pulse","comms-send-in"]);
  // The explicitly scoped chat/menu entrance is brief and non-repeating, and only runs when motion is allowed.
  const chatMotion=source.split("\n").filter(line=>/animation:\s*comms-send-in\b/.test(line));
  expect(chatMotion).toHaveLength(3);
  for(const rule of chatMotion){
    expect(rule).toMatch(/@media\s*\(prefers-reduced-motion:\s*no-preference\)/);
    expect(rule).toMatch(/animation:\s*comms-send-in\s+(?:140|160)ms\s+ease-out\s+both/);
    expect(rule).not.toMatch(/infinite/);
  }
  expect(source).toMatch(/@media\s*\(prefers-reduced-motion:\s*no-preference\)\s*\{\s*\.skeleton-row span\s*\{\s*animation:\s*pulse/);
  expect(source).not.toMatch(/\.more-rows\s*\{[^}]*animation:/);
  expect(source).toMatch(/@media\s*\(hover:\s*hover\)\s*and\s*\(pointer:\s*fine\)\s*\{/);
  expect(source).toMatch(/@media\s*\(prefers-reduced-motion:\s*reduce\)\s*\{/);
});

test("More rows have no entry animation in either motion setting",async({page,context})=>{
  const school=schoolFixtures();
  try {
    await school.seed();
    const token=await school.bearer("admin","admin");
    await context.addCookies([{name:"madrasty-session",value:token,url:localOrigin,httpOnly:true,sameSite:"Lax"}]);
    await page.setViewportSize({width:390,height:844});
    await page.goto("/ar/school/more");
    const rows=page.locator(".more-rows").first();
    await expect(rows).toBeVisible();
    expect(await rows.evaluate(el=>getComputedStyle(el).animationName)).toBe("none");
    await page.emulateMedia({reducedMotion:"reduce"});
    await expect(rows).toBeVisible();
    expect(await rows.evaluate(el=>getComputedStyle(el).animationName)).toBe("none");
    mkdirSync("qa-artifacts/ui-after",{recursive:true});
    await page.screenshot({path:"qa-artifacts/ui-after/UIX15-admin-ar-more-390-reduced-motion.png",animations:"disabled"});
  }finally{await school.close();}
});

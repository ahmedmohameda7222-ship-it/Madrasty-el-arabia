import { mkdirSync } from "node:fs";
import { expect, test } from "@playwright/test";

test("public sign-in keeps localized text and controls readable at narrow 100 and 200 percent zoom",async({page,browserName},info)=>{
  test.setTimeout(60_000);
  await page.setViewportSize({width:393,height:852});
  await page.emulateMedia({reducedMotion:"reduce",colorScheme:"light"});
  for(const [locale,dir,label] of [["de","ltr","Anmelden"],["ar","rtl","تسجيل الدخول"]] as const){
    const response=await page.goto(`/${locale}/account/sign-in`);
    expect(response?.status()).toBe(200);
    await expect(page.locator("html")).toHaveAttribute("lang",locale);
    await expect(page.locator("html")).toHaveAttribute("dir",dir);
    const heading=page.getByRole("heading",{name:label,exact:true});
    const submit=page.getByRole("button",{name:label,exact:true});
    const email=page.locator("input[name=email]");
    await expect(submit).toBeEnabled();
    for(const scale of [1,2]){
      // Deterministic page-zoom reflow in the actual browser; not OS text
      // scaling or installed device evidence. Do not submit a login.
      await page.evaluate(async value=>{document.documentElement.style.zoom=String(value);await document.fonts.ready;},scale);
      await email.click();
      await expect(email).toBeFocused();
      await expect(email).toHaveValue("");
      const geometry=await page.evaluate(()=>{
        const h=document.querySelector<HTMLElement>(".public-sign-in .auth-card h1")!;
        const label=document.querySelector<HTMLElement>(".public-sign-in button[type=submit] > span:last-child")!;
        const button=label.closest("button")!;
        const bounds=(node:Element)=>{
          const box=node.getBoundingClientRect();
          return {left:box.left,right:box.right,height:box.height};
        };
        const content=(node:Element)=>{
          const range=document.createRange();range.selectNodeContents(node);const rect=range.getBoundingClientRect();
          return {left:rect.left,right:rect.right};
        };
        return {heading:bounds(h),headingText:content(h),button:bounds(button),buttonText:content(label),font:getComputedStyle(h).fontFamily};
      });
      expect(geometry.headingText.left).toBeGreaterThanOrEqual(geometry.heading.left-1);
      expect(geometry.headingText.right).toBeLessThanOrEqual(geometry.heading.right+1);
      // The label should preserve actual inset rather than hugging the
      // button edge; the spinner reservation must still exist.
      expect(geometry.buttonText.left).toBeGreaterThanOrEqual(geometry.button.left+8*scale);
      expect(geometry.buttonText.right).toBeLessThanOrEqual(geometry.button.right-8*scale);
      expect(geometry.button.height).toBeGreaterThanOrEqual(48*scale);
      await expect(submit.locator(".native-button-indicator")).toHaveCount(1);
      await expect(heading).toBeVisible();
      if(locale==="ar")expect(geometry.font).toContain("IBM Plex Sans Arabic");
      const directory=process.env.QA_V3_PUBLIC_SIGN_IN_ZOOM_EVIDENCE==="1"?"qa-artifacts/ui-after":null;
      if(directory)mkdirSync(directory,{recursive:true});
      const name=`sign-in-${browserName}-${locale}-zoom-${scale}.png`;
      await page.screenshot({path:directory?`${directory}/${name}`:info.outputPath(name),fullPage:true,animations:"disabled"});
    }
  }
});

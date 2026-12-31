import { existsSync, mkdirSync, statSync, writeFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { setUpCalendar } from "../fixtures/calendar";
import { schoolFixtures } from "../fixtures/school";
import { localOrigin } from "../support/target";

const widths = [320, 390, 430, 768, 1024, 1280] as const;

test("UIX17 teacher attendance is READY in Arabic and German with a real synthetic school calendar", async ({page, context}, testInfo) => {
  const school = schoolFixtures();
  const captures: {sha:string;role:string;locale:string;route:string;width:number;state:string;path:string}[] = [];
  try {
    await school.seed();
    // Only the loopback QA database is configured, after the independent 503 test.
    const admin = await school.bearer("admin", "admin");
    await setUpCalendar(school, admin);
    const token = await school.bearer("teacher", "teacher");
    await context.addCookies([{name:"madrasty-session",value:token,url:localOrigin,httpOnly:true,sameSite:"Lax"}]);
    mkdirSync("qa-artifacts/ui-after",{recursive:true});
    mkdirSync("qa-artifacts/ui-manifests",{recursive:true});
    for(const locale of ["ar","de"] as const){
      const route = `/${locale}/school/attendance`;
      const classLabel = locale==="ar" ? "اختر الفصل" : "Klasse auswählen";
      const openLabel = locale==="ar" ? "افتح كشف الحضور" : "Anwesenheitsliste öffnen";
      for(const width of widths){
        await page.setViewportSize({width,height:844});
        const classesResponse=page.waitForResponse(r => new URL(r.url()).pathname==="/api/v1/attendance/classes");
        const documentResponse=await page.goto(route);
        expect(documentResponse?.status()).toBe(200);
        const apiResponse=await classesResponse;
        expect(apiResponse.status(), `${locale} ${width}px must fetch a configured attendance catalogue`).toBe(200);
        await expect(page).toHaveURL(new RegExp(`${route}(?:\\?.*)?$`));
        const main=page.locator(".school-content");
        await expect(main).toBeVisible();
        await expect(main.locator('[data-async-state="loading"]')).toHaveCount(0,{timeout:30000});
        await expect(main.locator('[data-async-state="error"],[data-async-state="forbidden"]')).toHaveCount(0);
        const classes=main.getByRole("combobox",{name:classLabel});
        await expect(classes).toBeVisible();
        expect((await classes.boundingBox())!.height,`${locale} ${width}px class picker target`).toBeGreaterThanOrEqual(48);
        if(width>=960){
          const contrast=await classes.evaluate(select=>{
            const luminance=(rgb:string)=>{
              const ns=rgb.match(/\d+(?:\.\d+)?/g)?.slice(0,3).map(x=>Number(x)/255);
              if(!ns||ns.length!==3)throw new Error("Unmeasured picker color");
              const linear=ns.map(value=>value<=.04045?value/12.92:((value+.055)/1.055)**2.4);
              return linear[0]*.2126+linear[1]*.7152+linear[2]*.0722;
            };
            const styles=getComputedStyle(select),outline=luminance(styles.borderTopColor);
            return [styles.backgroundColor,getComputedStyle(select.closest("section")!).backgroundColor]
              .map(color=>{const surface=luminance(color);return (Math.max(outline,surface)+.05)/(Math.min(outline,surface)+.05);});
          });
          expect(Math.min(...contrast),`${locale} ${width}px picker outline against inner and outer surfaces`).toBeGreaterThanOrEqual(3);
        }
        await expect.poll(()=>classes.locator("option").count()).toBeGreaterThan(1);
        const values=await classes.locator("option").evaluateAll(options=>options.map(option=>(option as HTMLOptionElement).value).filter(Boolean));
        if(values.length===1){
          await expect(classes).toHaveValue(values[0]!);
          await expect.poll(()=>new URL(page.url()).searchParams.get("class")).toBe(values[0]);
        }else await classes.selectOption({index:1});
        await expect(main.getByRole("button",{name:openLabel})).toBeVisible();
        const overflow=await page.evaluate(()=>document.documentElement.scrollWidth-window.innerWidth);
        expect(overflow, `${locale} ${width}px attendance horizontal overflow`).toBeLessThanOrEqual(1);
        const path=`qa-artifacts/ui-after/UIX17-teacher-${locale}-attendance-ready-${width}.png`;
        await page.screenshot({path,animations:"disabled"});
        expect(existsSync(path)).toBe(true);
        expect(statSync(path).size).toBeGreaterThan(0);
        captures.push({sha:process.env.GITHUB_SHA??"local",role:"teacher",locale,route,width,state:"ready-configured-school-calendar",path});
        if(width===320){
          const open=main.getByRole("button",{name:openLabel,exact:true});
          await open.scrollIntoViewIfNeeded();
          await open.click();
          await expect(main.locator(".teacher-attendance-sheet")).toBeVisible({timeout:30000});
        }
      }
    }
    expect(captures).toHaveLength(12);
    writeFileSync("qa-artifacts/ui-manifests/UIX17-teacher-attendance-ready.json",JSON.stringify({
      head:process.env.GITHUB_SHA??"local",browser:testInfo.project.name,scenes:captures
    },null,2)+"\n");
  }finally{await school.close();}
});

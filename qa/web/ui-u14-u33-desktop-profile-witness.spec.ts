import {expect,test} from "@playwright/test";
import {schoolFixtures} from "../fixtures/school";
import {setUpCalendar} from "../fixtures/calendar";
import {prepareW19Profiles} from "../fixtures/w19-profiles";
import {localOrigin,performanceProduction} from "../support/target";

// U14/U33: desktop 1366 is the explicit reported width. Validate signed rows,
// keyboard-operated navigation/preview and the logical (not physical) side.
const names={
 ar:{search:"بحث عن طالب",query:"بحث بالاسم أو رقم الطالب أو ولي الأمر",preview:"ملخص الطالب",previewAction:"معاينة",open:"فتح ملف الطالب"},
 de:{search:"Schüler suchen",query:"Nach Name, Schülernummer oder Erziehungsberechtigten suchen",preview:"Schülervorschau",previewAction:"Vorschau",open:"Schülerprofil öffnen"},
} as const;
test("U14/U33 signed 1366px Arabic and German administration keyboard search and logical sibling preview",async({page,context},info)=>{
 test.setTimeout(180_000);
 const school=schoolFixtures();
 try{
  await school.seed();
  const token=await school.bearer("admin","admin");
  // One exact fixture for both locales; a second creation reuses the
  // deterministic fixture idempotency key with randomized official metadata.
  const record=await prepareW19Profiles(school,token,await setUpCalendar(school,token));
  const firstNumber=record.first.officialNumber??record.first.studentNumber;
  const secondNumber=record.second.officialNumber??record.second.studentNumber;
  for(const locale of ["ar","de"] as const){
   const copy=names[locale];
   await context.addCookies([{name:performanceProduction?"__Host-madrasty-session":"madrasty-session",value:token,url:localOrigin,httpOnly:true,secure:performanceProduction,sameSite:"Lax"},{name:"madrasty-ui-locale",value:locale,url:localOrigin}]);
   await page.setViewportSize({width:1366,height:900});
   const mutations:string[]=[],detailReads:string[]=[];
   const observe=(r:import("@playwright/test").Request)=>{const p=new URL(r.url()).pathname;if(!p.startsWith("/api/v1/"))return;if(!["GET","HEAD","OPTIONS"].includes(r.method()))mutations.push(p);if(/^\/api\/v1\/school\/students\/[0-9a-f-]+$/.test(p))detailReads.push(p);};
   page.on("request",observe);
   await page.goto(`/${locale}/school/home`);
   const homeSearch=page.getByRole("link",{name:copy.search,exact:true});
   await expect(homeSearch).toBeVisible({timeout:30000});
   await homeSearch.focus();await homeSearch.press("Enter");
   await expect(page).toHaveURL(new RegExp(`/${locale}/school/students$`));
   const nav=page.locator(".school-nav");await expect(nav.locator('a[aria-current="page"]')).toBeVisible();
   expect(await nav.evaluate(el=>getComputedStyle(el).flexDirection)).toBe("column");
   const search=page.getByRole("searchbox",{name:copy.query,exact:true});
   await search.focus();await search.fill(record.query);
   const results=page.locator(".family-directory-list .family-list-row");await expect(results).toHaveCount(2,{timeout:30000});
   const preview=page.getByRole("complementary",{name:copy.preview,exact:true});
   const previewAction=page.getByRole("button",{name:`${copy.previewAction} ${record.second.displayName} · ${secondNumber}`,exact:true});
   await previewAction.focus();await previewAction.press("Enter");
   await expect(previewAction).toHaveAttribute("aria-pressed","true");
   await expect(preview.getByRole("heading",{name:record.second.displayName,exact:true})).toBeVisible();
   await expect(preview).toContainText(secondNumber);await expect(preview).not.toContainText(firstNumber);
   expect(detailReads).toEqual([]); // preview uses only the signed directory projection
   expect(await preview.evaluate((el,direction)=>{const a=el.getBoundingClientRect(),b=el.parentElement!.querySelector("ul")!.getBoundingClientRect();return Math.abs(a.top-b.top)<2&&(direction==="rtl"?a.right<=b.left:a.left>=b.right);},locale==="ar"?"rtl":"ltr")).toBe(true);
   expect(await page.evaluate(()=>document.documentElement.scrollWidth-window.innerWidth)).toBeLessThanOrEqual(1);
   await page.screenshot({path:info.outputPath(`u14-u33-${locale}-1366-preview.png`),animations:"disabled"});
   const open=preview.getByRole("button",{name:copy.open,exact:true});await open.focus();await open.press("Enter");
   const profile=page.locator(".family-student-record");await expect(profile.getByRole("heading",{name:record.second.displayName,exact:true})).toBeVisible();
   await expect(profile.locator(".family-profile-header")).toContainText(secondNumber);
   const back=page.locator("button.family-back");await back.focus();await back.press("Enter");
   await expect(search).toHaveValue(record.query);await expect(results).toHaveCount(2);await expect(preview).toContainText(secondNumber);
   await expect(results.filter({hasText:secondNumber})).toBeFocused();
   // Filtering must drop the now-out-of-scope sibling preview.
   await search.focus();await search.fill(firstNumber);await expect(results).toHaveCount(1);await expect(preview).not.toContainText(secondNumber);
   await page.setViewportSize({width:390,height:844});await expect(preview).not.toBeVisible();
   expect(mutations).toEqual([]);
   page.off("request",observe);
  }
 }finally{await school.close();}
});

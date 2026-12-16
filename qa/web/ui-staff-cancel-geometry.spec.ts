import { mkdir,writeFile } from "node:fs/promises";
import { expect,test } from "@playwright/test";
import { schoolFixtures } from "../fixtures/school";
import { fixtureApi } from "../support/api";
import { browserOptionsFor } from "../support/editor-platform";
import { localOrigin,performanceProduction } from "../support/target";

const profile=process.env.QA_V3_STAFF_CANCEL_ADAPTER??"android";
test.use({...browserOptionsFor(profile),serviceWorkers:"block"});

test("UI-T02-02 authorized Staff creation Cancel measures and exits without writes",async({page,context})=>{
  const school=schoolFixtures();
  try{
    await school.seed();
    const token=await school.bearer("admin","admin");
    const staff=async()=>{
      const response=await fixtureApi(school,"/school/staff?limit=50",{token,persona:"admin"});
      expect(response.response.status).toBe(200);
      return response.payload.data;
    };
    const before=await staff();
    expect(before.length).toBeGreaterThan(0);
    await context.addCookies([{name:performanceProduction?"__Host-madrasty-session":"madrasty-session",value:token,
      url:localOrigin,httpOnly:true,sameSite:"Lax",secure:performanceProduction}]);
    const writes:string[]=[];
    page.on("request",r=>{
      const path=new URL(r.url()).pathname;
      if(/^\/api\/v1\/(?:school\/)?staff(?:\/|$)/.test(path)&&!["GET","HEAD","OPTIONS"].includes(r.method()))writes.push(r.method());
    });
    await page.goto("/de/school/more/assignments");
    await expect(page.locator(".school-shell")).toHaveAttribute("data-platform",profile);
    const directory=page.getByRole("heading",{name:"Teammitglieder",exact:true});
    await expect(directory).toBeVisible();
    const create=page.getByRole("button",{name:"Lehrkraft hinzufügen",exact:true});
    await create.click();
    const region=page.getByRole("region",{name:"Lehrkraft hinzufügen",exact:true});
    const form=region.locator("form");
    await expect(form.locator('input[name="displayName"]')).toBeVisible();
    const stage=form.locator('input[name="displayName"]');
    await stage.fill("Synthetic Staff Cancel QA");
    await stage.blur();
    const cancel=form.getByRole("button",{name:"Abbrechen",exact:true});
    const submit=form.getByRole("button",{name:"Konto erstellen",exact:true});
    await expect(cancel).toBeEnabled();
    await cancel.scrollIntoViewIfNeeded();
    const [a,b]=await Promise.all([cancel.boundingBox(),submit.boundingBox()]);
    expect(a).not.toBeNull();expect(b).not.toBeNull();
    const A=a!,B=b!;
    const dx=Math.max(0,B.x-(A.x+A.width),A.x-(B.x+B.width));
    const dy=Math.max(0,B.y-(A.y+A.height),A.y-(B.y+B.height));
    const gap=Math.hypot(dx,dy);
    const group=cancel.locator("..");
    const geometry={profile,fixture:"isolated-authorized-admin-staff",cancel:A,submit:B,gap};
    await mkdir("qa-artifacts/ui-after",{recursive:true});
    await mkdir("qa-artifacts/ui-manifests",{recursive:true});
    const manifest=`qa-artifacts/ui-manifests/staff-cancel-${profile}.json`;
    await group.screenshot({path:`qa-artifacts/ui-after/staff-cancel-${profile}.png`,animations:"disabled"});
    await writeFile(manifest,JSON.stringify({...geometry,stage:"measured"}));
    expect(A.height).toBeGreaterThanOrEqual(48);
    expect(B.height).toBeGreaterThanOrEqual(48);
    expect(gap).toBeGreaterThanOrEqual(12);
    const click={x:A.x+A.width/2,y:A.y+A.height-5};
    if(profile==="web")await page.mouse.click(click.x,click.y);
    else await page.touchscreen.tap(click.x,click.y);
    // The dirty form's existing data-safety guard must appear, not be bypassed.
    const discard=page.getByRole("dialog",{name:"Nicht gespeicherte Änderungen verwerfen?",exact:true});
    const keep=discard.getByRole("button",{name:"Abbrechen",exact:true});
    const confirm=discard.getByRole("button",{name:"Änderungen verwerfen",exact:true});
    await expect(discard).toBeVisible();
    await expect(keep).toBeFocused();
    expect(writes).toEqual([]);
    if(profile==="web")await keep.click();else await keep.tap();
    await expect(discard).toBeHidden();
    await expect(stage).toHaveValue("Synthetic Staff Cancel QA");
    await expect(cancel).toBeFocused();
    if(profile==="web")await cancel.click();else await cancel.tap();
    await expect(discard).toBeVisible();
    if(profile==="web")await confirm.click();else await confirm.tap();
    await expect(discard).toBeHidden();
    await expect(region).toHaveCount(0);
    await expect(directory).toBeVisible();
    await expect(page).toHaveURL(/\/de\/school\/more\/assignments$/);
    expect(await staff()).toEqual(before);
    expect(writes).toEqual([]);
    await create.click();
    await expect(stage).toHaveValue("");
    await writeFile(manifest,
      JSON.stringify({...geometry,stage:"verified",writeCount:writes.length,unchanged:true,pristineReopen:true}));
  }finally{await school.close();}
});

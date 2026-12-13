import {expect,type Locator,type Page} from "@playwright/test";

export function holdFinalResponse(){
  let release!:()=>void;
  const wait=new Promise<void>(resolve=>{release=resolve;});
  return {wait,release};
}

export async function repeatPhysicalFinalAction(page:Page,control:Locator,adapter:string){
  await expect(control).toBeDisabled();
  await control.scrollIntoViewIfNeeded();
  const hit=await control.evaluate(el=>{
    const r=el.getBoundingClientRect(), x=r.left+r.width/2,y=r.top+r.height/2;
    return {x,y,target:el.contains(document.elementFromPoint(x,y))};
  });
  expect(hit.target,"The genuine existing disabled control owns the physical input point").toBe(true);
  if(adapter==="web")await page.mouse.click(hit.x,hit.y);
  else await page.touchscreen.tap(hit.x,hit.y);
}

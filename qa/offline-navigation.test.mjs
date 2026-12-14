import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const source = readFileSync(new URL("../apps/web/public/school-sw.js", import.meta.url), "utf8");
const origin = "https://school.example";
function worker({online=false}={}) {
  const handlers = new Map(), precached = new Set();
  const cached = {addAll: async (paths) => paths.forEach(p => precached.add(p)), match: async path => precached.has(path) ? new Response(path) : undefined};
  const context = {URL, Response, self:{location:{origin}, addEventListener:(name, fn)=>handlers.set(name,fn),skipWaiting(){}},caches:{open:async()=>cached},fetch:async()=>{if(!online)throw new TypeError("network disconnected");return new Response("network");}};
  vm.runInNewContext(source,context);
  return {
    async install(){let done;handlers.get("install")({waitUntil(p){done=p;}});await done;},
    async request(path, {mode="navigate",method="GET"}={}) {
      let result;
      handlers.get("fetch")({request:{url:new URL(path,origin).href,method,mode},respondWith(p){result=p;}});
      return result ? await (await result).text() : undefined;
    }
  };
}
test("failed normal application navigations get a generic connection shell, never attendance drafts", async()=>{
  const sw=worker();await sw.install();
  for(const path of ["/","/de","/ar/","/de/school/home","/ar/school/home","/de/school/messages?thread=123","/de/school/calendar","/de/account/sign-in"]){
    assert.equal(await sw.request(path),"/offline/connection.html",path);
  }
});
test("attendance and excuse navigation keep attendance-specific offline functionality",async()=>{
  const sw=worker();await sw.install();
  for(const path of ["/de/school/attendance","/ar/school/more/attendance","/de/school/children/123/excuse?date=2026-12-05"]){
    assert.equal(await sw.request(path),"/offline/attendance.html",path);
  }
});
test("connected requests remain network first",async()=>{
  const sw=worker({online:true});await sw.install();
  assert.equal(await sw.request("/de/school/home"),"network");
  assert.equal(await sw.request("/de/school/attendance"),"network");
});
test("API, non-navigation and mutation requests never return offline HTML",async()=>{
  const sw=worker();await sw.install();
  assert.equal(await sw.request("/api/v1/auth/session"),undefined);
  assert.equal(await sw.request("/de/school/home",{mode:"cors"}),undefined);
  assert.equal(await sw.request("/de/school/attendance",{method:"POST"}),undefined);
});
import {offlineLocale,offlineHome} from "../apps/web/public/offline/recovery.mjs";
const attendanceSource=readFileSync(new URL("../apps/web/public/offline/attendance.mjs",import.meta.url),"utf8").replace(/import\s*\{[^}]*\}\s*from\s*"[^"]+";\s*/g,"");
async function renderWithoutScope({userAgent="Mozilla/5.0",maxTouchPoints=0}={}){
  const handlers=new Map(), transitions=[];
  // Model the DOM APIs used by the real offline document, including nested
  // accessible button labels and attributes; never skip its actual handlers.
  const makeNode=tag=>{
    let value="";
    const attributes=new Map();
    const element={
      tag,children:[],dataset:{},
      get textContent(){return value+this.children.map(child=>child.textContent).join("");},
      set textContent(text){value=String(text);this.children.splice(0);},
      addEventListener(name,fn){this[name]=()=>fn({currentTarget:this});},
      replaceChildren(...nodes){value="";this.children.splice(0,this.children.length,...nodes);},
      append(...nodes){this.children.push(...nodes);},
      hasChildNodes(){return this.children.length>0||value!=="";},
      setAttribute(name,text){attributes.set(name,String(text));},
      getAttribute(name){return attributes.get(name)??null;},
      removeAttribute(name){attributes.delete(name);},
      querySelector(selector){return descendantControls(this.children).find(child=>selector==="."+child.className)??null;},
    };
    return element;
  };
  const root=makeNode("main");
  const document={cookie:"madrasty-ui-locale=de",documentElement:{dataset:{}},getElementById:()=>root,querySelector:()=>null,createElement:makeNode,addEventListener(){}};
  const location={pathname:"/ar/school/attendance",reload(){transitions.push("reload");},replace(path){transitions.push(path);}};
  const navigator={userAgent,maxTouchPoints,onLine:false};
  vm.runInNewContext(attendanceSource,{document,location,navigator,performance,offlineLocale,offlineHome,activeAttendanceScope:async()=>null,window:{addEventListener:(name,fn)=>handlers.set(name,fn)},clearTimeout,setTimeout});
  await new Promise(resolve=>setImmediate(resolve));
  return {children:root.children,handlers,transitions,document};
}
function descendantControls(nodes){
  return nodes.flatMap(node=>[node,...descendantControls(node.children??[])]);
}
test("empty attendance scope honors local language and provides retry and home",async()=>{
  const ui=await renderWithoutScope();
  assert.equal(ui.document.documentElement.lang,"de");
  assert.ok(descendantControls(ui.children).some(node=>node.tag==="button"&&node.textContent==="Erneut versuchen"));
  const home=descendantControls(ui.children).find(node=>node.tag==="button"&&node.textContent==="Zur Startseite");
  assert.ok(home);
  home.click();
  await new Promise(resolve=>setImmediate(resolve));
  assert.deepEqual(ui.transitions,["/de/school/home"]);
});
test("offline attendance uses the existing Android and iPad presentation adapters",async()=>{
  for(const [userAgent,maxTouchPoints,platform] of [["Android",0,"android"],["Macintosh",5,"ios"],["Macintosh",0,"web"]]){
    const ui=await renderWithoutScope({userAgent,maxTouchPoints});
    assert.equal(ui.document.documentElement.dataset.platform,platform);
    const retry=descendantControls(ui.children).find(node=>node.tag==="button"&&node.textContent==="Erneut versuchen");
    assert.ok(retry,"localized original retry label must survive the reserved spinner slot");
    assert.equal(retry.children[0].getAttribute("aria-hidden"),"true");
    assert.equal(retry.children[1].textContent,"Erneut versuchen");
  }
});
test("online event retries attendance even without a selected draft",async()=>{
  const ui=await renderWithoutScope();
  ui.handlers.get("online")();
  await new Promise(resolve=>setImmediate(resolve));
  assert.deepEqual(ui.transitions,["reload"]);
});

test("every authenticated standalone school shell receives the verified session expiry for draft binding",()=>{
  for(const path of ["account/preferences/page.tsx","account/profile/page.tsx","directory/page.tsx","school/layout.tsx"]){
    const page=readFileSync(new URL("../apps/web/src/app/[locale]/"+path,import.meta.url),"utf8");
    assert.match(page,/expiresAt\s*:\s*session\.expiresAt/,path);
  }
  const shell=readFileSync(new URL("../apps/web/src/ui/Shell.tsx",import.meta.url),"utf8");
  assert.match(shell,/actor:\s*AccountPartition\s*&\s*\{\s*expiresAt:\s*string\s*\}/);
});

test("offline Home remains the same control through pageshow refresh and wins over a later reconnect",async()=>{
  const ui=await renderWithoutScope();
  const home=descendantControls(ui.children).find(node=>node.tag==="button"&&node.textContent==="Zur Startseite");
  assert.ok(home);
  ui.handlers.get("pageshow")({persisted:false});
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(descendantControls(ui.children).find(node=>node.textContent==="Zur Startseite"),home,"refresh must not detach the navigation control");
  home.click();
  ui.handlers.get("online")();
  await new Promise(resolve=>setImmediate(resolve));
  assert.deepEqual(ui.transitions,["/de/school/home"],"a reconnect must not override explicit Home");
});

test("session action controls cannot silently swallow a click before hydration",()=>{
 const source=readFileSync("apps/web/src/features/identity/SessionControls.tsx","utf8").split("export function SessionControls(")[1];
 assert.match(source,/const \[hydrated,setHydrated\]=useState\(false\)/);
 assert.match(source,/useEffect\(\(\)=>setHydrated\(true\),\[\]\)/);
 for(const allDevices of ["false","true"]){
   const trigger=source.split("\n").find(line=>line.includes(`allDevices:${allDevices}`));
   assert.ok(trigger?.includes("disabled={!hydrated||pending}"));
   assert.ok(trigger?.includes('setConfirmation({kind:"signout"'));
   assert.ok(!trigger?.includes("signOut("));
 }
 assert.match(source,/<NativeOverlay open=\{!!confirmation\}/);
 assert.match(source,/else signOut\(confirmation.allDevices\)/);
});

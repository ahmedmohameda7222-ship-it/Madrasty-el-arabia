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
async function renderWithoutScope({userAgent="Mozilla/5.0",maxTouchPoints=0,scope=null,records={},confirm=()=>false,writeResult=async()=>true,nativeDialog=false,scopeProvider}={}){
  const handlers=new Map(), transitions=[],writes=[],purges=[],timers=[];
  // Model the DOM APIs used by the real offline document, including nested
  // accessible button labels and attributes; never skip its actual handlers.
  const makeNode=tag=>{
    let value="";
    const attributes=new Map(),events=new Map();
    const element={
      tag,children:[],dataset:{},
      get textContent(){return value+this.children.map(child=>child.textContent).join("");},
      set textContent(text){value=String(text);this.children.splice(0);},
      addEventListener(name,fn){events.set(name,fn);if(["click","input","change"].includes(name))this[name]=()=>fn({currentTarget:this});},
      focus(){document.activeElement=this;},
      get isConnected(){return this===root||descendantControls(root.children).includes(this);},
      contains(other){return this===other||descendantControls(this.children).includes(other);},
      remove(){const index=root.children.indexOf(this);if(index>=0)root.children.splice(index,1);},
      replaceChildren(...nodes){value="";this.children.splice(0,this.children.length,...nodes);},
      append(...nodes){this.children.push(...nodes);},
      hasChildNodes(){return this.children.length>0||value!=="";},
      setAttribute(name,text){attributes.set(name,String(text));},
      getAttribute(name){return attributes.get(name)??null;},
      removeAttribute(name){attributes.delete(name);},
      querySelector(selector){return descendantControls(this.children).find(child=>selector==="."+child.className)??null;},
    };
    if(tag==="dialog"&&nativeDialog){
      element.showModal=()=>{element.open=true;};
      element.close=(value="")=>{if(!element.open)return;element.open=false;element.returnValue=value;events.get("close")?.();};
    }
    return element;
  };
  const root=makeNode("main");
  const document={cookie:"madrasty-ui-locale=de",documentElement:{dataset:{}},getElementById:()=>root,querySelector:()=>null,createElement:makeNode,addEventListener(){}};
  const location={pathname:"/ar/school/attendance",reload(){transitions.push("reload");},replace(path){transitions.push(path);}};
  const navigator={userAgent,maxTouchPoints,onLine:false};
  vm.runInNewContext(attendanceSource,{document,location,navigator,performance,offlineLocale,offlineHome,activeAttendanceScope:async()=>scopeProvider?scopeProvider(scope):scope,listAttendanceVaultRecords:async()=>Object.keys(records),readAttendanceVault:async(_,slot)=>records[slot]??null,structuredClone,clearAttendanceVault:async()=>{purges.push(true);scope=null;},writeAttendanceVault:async(scope,slot,record)=>{writes.push({scope,slot,record});return writeResult(record);},window:{addEventListener:(name,fn)=>handlers.set(name,fn),confirm},clearTimeout,setTimeout:(fn,delay)=>{timers.push({fn,delay});return setTimeout(fn,delay).unref();}});
  await new Promise(resolve=>setImmediate(resolve));
  return {children:root.children,handlers,transitions,document,writes,purges,timers};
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
  for(const path of ["account/profile/page.tsx","directory/page.tsx","school/layout.tsx"]){
    const page=readFileSync(new URL("../apps/web/src/app/[locale]/"+path,import.meta.url),"utf8");
    assert.match(page,/expiresAt\s*:\s*session\.expiresAt/,path);
  }
  const alias=readFileSync(new URL("../apps/web/src/app/[locale]/account/preferences/page.tsx",import.meta.url),"utf8");
  assert.match(alias,/webSchoolSession\(\)/);assert.match(alias,/if\(!session\)redirect[\s\S]*redirect\(`\/\$\{locale\}\/account\/profile\?returnTo=/);assert.doesNotMatch(alias,/<SchoolShell/);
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
   assert.ok(trigger?.includes("disabled={!hydrated||pending||!controlsEnabled}"));
   assert.ok(trigger?.includes('setConfirmation({kind:"signout"'));
   assert.ok(!trigger?.includes("signOut("));
 }
 assert.match(source,/<NativeOverlay open=\{!!confirmation\}/);
 assert.match(source,/else signOut\(confirmation.allDevices\)/);
});

const offlineFixtureScope={locale:"de",persona:"teacher",partition:"fixture-account/session/teacher",epoch:"fixture-epoch",expiresAt:Date.now()+60_000};
const offlineFixtureSlot="sheet/class-1/2026-12-05";
const offlineFixtureSheet={kind:"sheet",schoolDate:"2026-12-05",classroom:{nameDe:"Klasse 1",nameAr:"الصف الأول"},confirmedAt:"2026-12-05T07:30:00Z",validUntil:offlineFixtureScope.expiresAt,readonly:false,rows:[],drafts:{}};

test("offline cached record navigation groups real rows and isolates title, date and confirmed time",async()=>{
  const ui=await renderWithoutScope({scope:offlineFixtureScope,records:{[offlineFixtureSlot]:offlineFixtureSheet}});
  const list=descendantControls(ui.children).find(node=>node.tag==="ul"&&node.className==="offline-record-list");
  assert.ok(list,"cached records must be a semantic grouped list");
  const row=list.children[0].children[0];
  assert.equal(row.tag,"button");
  assert.equal(row.className,"offline-list-action");
  assert.equal(row.children[0].children[0].tag,"bdi");
  assert.equal(row.children[0].textContent,"Klasse 1");
  assert.equal(row.children[1].dir,"ltr");
  assert.equal(row.children[1].textContent,"2026-12-05");
  const timestamp=descendantControls(row.children).find(node=>node.tag==="time");
  assert.equal(timestamp.dateTime,offlineFixtureSheet.confirmedAt);
  assert.equal(timestamp.children[0].tag,"bdi");
  assert.equal(descendantControls(row.children).filter(node=>node.tag==="button").length,0,"no nested interactive target");
});

test("offline grouped list rows reserve a mirrored trailing chevron and inset separators",()=>{
  const css=readFileSync(new URL("../apps/web/public/offline/attendance.css",import.meta.url),"utf8");
  assert.match(css,/\.offline-list-action\{[^}]*grid-template-columns:minmax\(0,1fr\) 16px/);
  assert.match(css,/\.offline-list-action::after\{[^}]*grid-row:1\s*\/\s*4/);
  assert.match(css,/:root\[dir="rtl"\] \.offline-list-action::after\{[^}]*rotate\(225deg\)/);
  assert.match(css,/\.offline-record-list>li:not\(:last-child\)::after\{[^}]*inset-inline:16px 0/);
});

const offlineRosterRows=[
  {id:"editable",displayName:"أحمد Example",studentNumber:"1234",status:"present",revision:2,locked:false,arrival:false},
  {id:"locked",displayName:"Locked Student",studentNumber:"2345",status:"late",revision:1,locked:true,arrival:false},
  {id:"arrival",displayName:"Arrival Student",studentNumber:"3456",status:"present",revision:1,locked:false,arrival:true},
];
async function openCachedRecord(record,slot=offlineFixtureSlot,options={}){
  const ui=await renderWithoutScope({scope:offlineFixtureScope,records:{[slot]:structuredClone(record)},...options});
  descendantControls(ui.children).find(node=>node.className==="offline-list-action").click();
  await new Promise(resolve=>setImmediate(resolve));
  return ui;
}

test("cached roster isolates real identifiers and keeps editable and locked rows distinct",async()=>{
  const ui=await openCachedRecord({...offlineFixtureSheet,rows:offlineRosterRows});
  const nodes=descendantControls(ui.children);
  const list=nodes.find(node=>node.tag==="ul"&&node.className==="offline-roster");
  assert.ok(list,"roster must expose semantic list rows");
  const [editable,locked,arrival]=list.children;
  assert.equal(editable.children[0].children[0].tag,"bdi");
  assert.equal(editable.children[0].textContent,offlineRosterRows[0].displayName);
  assert.equal(editable.children[1].dir,"ltr");
  assert.equal(editable.children[1].textContent,"1234");
  const label=descendantControls(editable.children).find(node=>node.tag==="label");
  assert.equal(label.children[0].className,"offline-visually-hidden");
  assert.equal(label.children[0].textContent,offlineRosterRows[0].displayName);
  assert.equal(descendantControls(editable.children).filter(node=>node.tag==="select").length,1);
  assert.equal(descendantControls(locked.children).filter(node=>node.tag==="select").length,0);
  assert.match(locked.textContent,/Status gesperrt/);
  assert.equal(descendantControls(arrival.children).filter(node=>node.tag==="select").length,0);
  assert.match(arrival.textContent,/Ankunft bestätigt/);
  const count=nodes.find(node=>node.className==="offline-pending-count");
  assert.equal(count.children[0].tag,"bdi");
  assert.equal(count.children[0].textContent,"0");
  const title=nodes.find(node=>node.tag==="h2");
  assert.equal(title.children[0].tag,"bdi");
  const date=nodes.find(node=>node.tag==="bdi"&&node.textContent==="2026-12-05");
  assert.equal(date.dir,"ltr");
  assert.equal(nodes.find(node=>node.tag==="time").children[0].tag,"bdi");
});

test("cached roster keeps real draft write pending and confirms only the actual result",async()=>{
  let complete;
  const result=new Promise(resolve=>{complete=resolve;});
  const ui=await openCachedRecord({...offlineFixtureSheet,rows:offlineRosterRows},offlineFixtureSlot,{writeResult:()=>result});
  const nodes=descendantControls(ui.children);
  const input=nodes.find(node=>node.tag==="select");
  const count=nodes.find(node=>node.className==="offline-pending-count");
  const status=nodes.find(node=>node.className==="offline-save-status");
  input.value="late";input.change();
  assert.equal(count.children[0].textContent,"1");
  assert.equal(status.dataset.result,"pending");
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(ui.writes.length,1);
  assert.equal(ui.writes[0].record.drafts.editable.status,"late");
  assert.equal(ui.writes[0].record.drafts.editable.revision,2);
  assert.equal(ui.writes[0].record.sync,true);
  complete(false);
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(status.dataset.result,"error");
  assert.match(status.textContent,/konnte auf diesem Gerät nicht gespeichert werden/);
  assert.equal(input.value,"late");
});

test("cached readonly roster contains no editing controls",async()=>{
  const ui=await openCachedRecord({...offlineFixtureSheet,readonly:true,rows:offlineRosterRows});
  assert.equal(descendantControls(ui.children).filter(node=>node.tag==="select").length,0);
  assert.match(ui.children.map(node=>node.textContent).join(""),/Liste kann nur gelesen werden/);
  assert.equal(ui.writes.length,0);
});

test("closed cached excuse has the existing localized closed-day explanation and no editor",async()=>{
  const entry={kind:"excuse",child:{displayName:"Test Child"},schoolDate:"2026-12-05",confirmedAt:offlineFixtureSheet.confirmedAt,validUntil:offlineFixtureScope.expiresAt,teachingDay:false,reason:""};
  const ui=await openCachedRecord(entry,"excuse/child-1/2026-12-05");
  const nodes=descendantControls(ui.children);
  assert.ok(nodes.some(node=>node.tag==="p"&&node.textContent==="Für diesen Tag kann keine Entschuldigung gesendet werden."));
  assert.equal(nodes.filter(node=>node.tag==="textarea").length,0);
  assert.equal(ui.writes.length,0);
});

test("cached excuse preserves the original 500-character editor and real local write",async()=>{
  const entry={kind:"excuse",child:{displayName:"Test Child"},schoolDate:"2026-12-05",confirmedAt:offlineFixtureSheet.confirmedAt,validUntil:offlineFixtureScope.expiresAt,teachingDay:true,reason:"Original"};
  const ui=await openCachedRecord(entry,"excuse/child-1/2026-12-05");
  const input=descendantControls(ui.children).find(node=>node.tag==="textarea");
  assert.equal(input.maxLength,500);
  assert.equal(input.value,"Original");
  input.value="Changed";input.input();
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(ui.writes[0].record.reason,"Changed");
  assert.equal(descendantControls(ui.children).find(node=>node.className==="offline-save-status").dataset.result,"success");
});

function lockControl(ui){return descendantControls(ui.children).find(node=>node.tag==="button"&&node.className==="offline-destructive");}
function dialogControl(ui){return descendantControls(ui.children).find(node=>node.tag==="dialog"&&node.open);}
const tick=()=>new Promise(resolve=>setImmediate(resolve));

test("offline lock uses a modal with explicit localized destructive and safe cancel actions",async()=>{
  const ui=await renderWithoutScope({scope:offlineFixtureScope,records:{[offlineFixtureSlot]:offlineFixtureSheet},nativeDialog:true,confirm:()=>{throw Error("native fallback must not run when dialog is supported");}});
  const opener=lockControl(ui);opener.click();
  const dialog=dialogControl(ui);
  assert.ok(dialog,"native dialog must open without purging");
  assert.equal(ui.purges.length,0);
  const title=descendantControls(dialog.children).find(node=>node.tag==="h2");
  assert.equal(dialog.getAttribute("aria-labelledby"),title.id);
  const cancel=descendantControls(dialog.children).find(node=>node.tag==="button"&&node.textContent==="Abbrechen");
  assert.equal(cancel.autofocus,true);
  assert.equal(ui.document.activeElement,cancel);
  cancel.click();await tick();
  assert.equal(ui.purges.length,0);
  assert.equal(dialogControl(ui),undefined);
  assert.equal(ui.document.activeElement,opener);
  opener.click();
  const confirm=descendantControls(dialogControl(ui).children).find(node=>node.className==="offline-destructive");
  assert.equal(confirm.textContent,"Entwürfe vom Gerät entfernen");
  confirm.click();await tick();
  assert.equal(ui.purges.length,1);
});

test("offline lock keeps browser confirmation fallback and never purges on cancel",async()=>{
  for(const accepted of [false,true]){
    const warnings=[];
    const ui=await renderWithoutScope({scope:offlineFixtureScope,records:{[offlineFixtureSlot]:offlineFixtureSheet},confirm:warning=>{warnings.push(warning);return accepted;}});
    lockControl(ui).click();await tick();
    assert.deepEqual(warnings,["Entwürfe und gespeicherte Anwesenheit von diesem Gerät entfernen?"]);
    assert.equal(ui.purges.length,accepted?1:0);
  }
});

test("offline lock dismisses unconfirmed dialog on scope refresh and cannot purge stale records",async()=>{
  const ui=await renderWithoutScope({scope:offlineFixtureScope,records:{[offlineFixtureSlot]:offlineFixtureSheet},nativeDialog:true});
  lockControl(ui).click();
  const dialog=dialogControl(ui);
  assert.ok(dialog);
  const confirm=descendantControls(dialog.children).find(node=>node.className==="offline-destructive");
  ui.handlers.get("pageshow")({persisted:false});await tick();
  assert.equal(dialogControl(ui),undefined);
  confirm.click();await tick();
  assert.equal(ui.purges.length,0);
});

test("offline lock dialog and supported action states retain frozen geometry and pressed feedback",()=>{
  const css=readFileSync(new URL("../apps/web/public/offline/attendance.css",import.meta.url),"utf8");
  assert.match(css,/\.offline-lock-dialog\{[^}]*max-inline-size:min\(calc\(100% - 32px\),480px\)[^}]*padding:24px/);
  assert.match(css,/\.offline-lock-dialog\[open\]\{[^}]*display:grid/);
  assert.match(css,/\.offline-destructive:not\(\[aria-busy="true"\]\):active\{/);
  assert.match(css,/\.offline-reconnect:active\{/);
  assert.match(css,/\.offline-actions > \.offline-primary:not\(\[aria-busy="true"\]\):active/);
});

test("known cached-record expiry hides private content immediately before asynchronous scope revalidation",async()=>{
  let requests=0,resolveScope;
  const ui=await openCachedRecord({...offlineFixtureSheet,rows:offlineRosterRows},offlineFixtureSlot,{scopeProvider:scope=>{
    if(++requests<=2)return scope;
    return new Promise(resolve=>{resolveScope=resolve;});
  }});
  assert.ok(descendantControls(ui.children).some(node=>node.textContent===offlineRosterRows[0].displayName));
  const expiry=ui.timers.filter(timer=>timer.delay>2500).at(-1);
  assert.ok(expiry,"selected cached record must have an expiry timer");
  expiry.fn();
  assert.equal(descendantControls(ui.children).some(node=>node.textContent===offlineRosterRows[0].displayName),false,"expired private row must disappear synchronously");
  resolveScope(null);await tick();
  assert.equal(descendantControls(ui.children).some(node=>node.className==="offline-list-action"),false);
  assert.equal(ui.purges.length,0,"presentation expiry does not invent a storage mutation");
});

test("offline roster places actual save status with the unsent summary",async()=>{
  const ui=await openCachedRecord({...offlineFixtureSheet,rows:offlineRosterRows});
  const panel=descendantControls(ui.children).find(node=>node.tag==="section");
  assert.equal(panel.className,"offline-record-panel");
  const summary=panel.children.findIndex(node=>node.className==="offline-pending-count");
  const status=panel.children.findIndex(node=>node.className==="offline-save-status");
  assert.equal(status,summary+1,"actual write feedback belongs next to the roster summary");
});

test("offline attendance uses platform group radii, bounded detail form, safe dialog and tabular identifiers",()=>{
  const css=readFileSync(new URL("../apps/web/public/offline/attendance.css",import.meta.url),"utf8");
  assert.match(css,/^:root\{[^}]*--group-radius:20px/);
  assert.match(css,/:root\[data-platform="android"\]\{[^}]*--group-radius:16px/);
  assert.match(css,/\.offline-record-list\{[^}]*border-radius:var\(--group-radius\)/);
  assert.match(css,/\.offline-record-panel\{[^}]*max-inline-size:40rem/);
  assert.match(css,/\.offline-lock-dialog\{[^}]*max-inline-size:[^;]*env\(safe-area-inset-left,0px\)[^;]*env\(safe-area-inset-right,0px\)/);
  assert.match(css,/\.offline-lock-dialog\{[^}]*max-block-size:[^;]*env\(safe-area-inset-top,0px\)[^;]*env\(safe-area-inset-bottom,0px\)/);
  assert.match(css,/\.offline-row > bdi[^{}]*\{font-variant-numeric:tabular-nums\}/);
});

test("cached record navigation moves keyboard focus to detail and restores its actual list opener",async()=>{
  const ui=await renderWithoutScope({scope:offlineFixtureScope,records:{[offlineFixtureSlot]:offlineFixtureSheet}});
  const opener=descendantControls(ui.children).find(node=>node.className==="offline-list-action");
  opener.focus();opener.click();await tick();
  const heading=descendantControls(ui.children).find(node=>node.tag==="h2");
  assert.equal(heading.tabIndex,-1);
  assert.equal(ui.document.activeElement,heading);
  const back=descendantControls(ui.children).find(node=>node.tag==="button"&&node.textContent==="Zurück");
  back.click();await tick();
  const restored=descendantControls(ui.children).find(node=>node.className==="offline-list-action");
  assert.equal(ui.document.activeElement,restored);
  assert.notEqual(restored,opener,"focus is restored only to the revalidated row");
});

test("cached record selection does not retain previous scope navigation or focus metadata",async()=>{
  let requests=0;
  const ui=await renderWithoutScope({scope:offlineFixtureScope,records:{[offlineFixtureSlot]:offlineFixtureSheet},scopeProvider:scope=>++requests===1?scope:{...scope,partition:"other/session/teacher",epoch:"other-epoch"}});
  const opener=descendantControls(ui.children).find(node=>node.className==="offline-list-action");
  opener.focus();opener.click();await tick();
  assert.equal(descendantControls(ui.children).some(node=>node.className==="offline-record-panel"),false,"old selection cannot cross scope identity");
  assert.equal(ui.document.activeElement,descendantControls(ui.children).find(node=>node.tag==="h1"));
});

test("offline actions use capability-gated hover without changing busy or pressed geometry",()=>{
  const css=readFileSync(new URL("../apps/web/public/offline/attendance.css",import.meta.url),"utf8");
  assert.match(css,/@media\(hover:hover\) and \(pointer:fine\)\{/);
  assert.match(css,/#attendance-offline[^{}]*:not\(\[aria-busy="true"\]\):not\(:active\):hover[^{}]*\{background:var\(--selected\);color:var\(--on-selected\)/);
});

// Native static-source assertions. These do not replace Compose/device acceptance.
const nativeOfflineSource=readFileSync(new URL("../apps/android/app/src/main/java/de/madrasty/app/attendance/OfflineAttendanceScreen.kt",import.meta.url),"utf8");
test("Android cached-record list groups the existing navigable records with actual confirmed time and mirrored chevron",()=>{
  const list=nativeOfflineSource.slice(nativeOfflineSource.indexOf("else if(target==null)"),nativeOfflineSource.indexOf("if(offlineOnly){",nativeOfflineSource.indexOf("else if(target==null)")));
  assert.match(list,/PolishGroup\s*\{/);
  assert.match(list,/items\?\.forEachIndexed\s*\{index,\(slot,entry\)->/);
  assert.match(list,/key\(slot\)/);
  assert.match(list,/if\(index>0\)HorizontalDivider\(Modifier\.padding\(start=16\.dp\)\)/);
  assert.match(list,/\.fillMaxWidth\(\)\.heightIn\(min=88\.dp\)[\s\S]*?\.clickable\(role=Role\.Button,onClick=\{[\s\S]*?select\(slot\)\s*\}\)/);
  assert.match(list,/ConfirmedAt\(entry\.getString\("confirmedAt"\)\)/);
  assert.match(list,/Icon\(painterResource\(R\.drawable\.ic_chevron_end\),null,Modifier\.size\(16\.dp\)/);
});
test("Android offline recovery keeps authorized back/retry actions and actual loading branches on shared presentation",()=>{
  assert.match(nativeOfflineSource,/SchoolButton\(stringResource\(R\.string\.back\),enabled=!cachedStoragePending,onClick=\{if\(target!=null\)exitSelection\(\) else close\?\.invoke\(\)\},modifier=Modifier\.focusRequester\(backFocus\)\)/);
  assert.match(nativeOfflineSource,/SchoolButton\(stringResource\(if\(family\)R\.string\.excuse_reconnect else R\.string\.retry\),enabled=!cachedStoragePending&&!cachedStorageFailed,onClick=model::reconnectAttendance,variant=SchoolButtonVariant\.Primary\)/);
  assert.match(nativeOfflineSource,/if\(items==null\)AsyncSurface<Unit>\(AsyncState\.InitialLoading\(SkeletonShape\.OfflineRecords\)\)\{\}/);
  assert.match(nativeOfflineSource,/if\(target!=null&&checked!=target\.first\)AsyncSurface<Unit>\(AsyncState\.InitialLoading\(/);
});
test("Android offline purge uses original warning, explicit destructive action and actor-scoped confirmation",()=>{
  assert.match(nativeOfflineSource,/var confirm by remember\(session\.actor\)\{mutableStateOf\(false\)\}/);
  assert.match(nativeOfflineSource,/SchoolButton\(stringResource\(R\.string\.sign_out\),enabled=!cachedStoragePending,onClick=\{restoreSignOutFocus=signOutFocused;confirm=true\},\s*modifier=Modifier\.focusRequester\(signOutFocus\)\.onFocusChanged\{signOutFocused=it\.isFocused\},variant=SchoolButtonVariant\.Destructive\)/);
  assert.match(nativeOfflineSource,/title=\{Text\(stringResource\(R\.string\.offline_purge_confirm\)\)\}/);
  assert.match(nativeOfflineSource,/confirmButton=\{SchoolButton\(stringResource\(R\.string\.sign_out\),onClick=\{restoreSignOutFocus=false;confirm=false;model\.signOut\(false\)\},variant=SchoolButtonVariant\.Destructive\)\}/);
  assert.match(nativeOfflineSource,/dismissButton=\{\s*SchoolButton\(stringResource\(R\.string\.cancel\),onClick=\{confirm=false\}/);
});

test("Android cached roster preserves editable and locked rows in one group with stable identity and isolated identifiers",()=>{
  const editor=nativeOfflineSource.slice(nativeOfflineSource.indexOf("internal fun CachedAttendanceEditor"));
  assert.match(editor,/PolishGroup\s*\{\s*entry\.getJSONArray\("rows"\)\.tableRows\(\)\.forEachIndexed\s*\{index,row->/);
  assert.match(editor,/key\(id\)\s*\{/);
  assert.match(editor,/if\(index>0\)HorizontalDivider\(Modifier\.padding\(start=16\.dp\)\)/);
  assert.match(editor,/Text\(isolate\(row\.getString\("displayName"\)\),style=MaterialTheme\.typography\.titleMedium\)/);
  assert.match(editor,/\\u2066\$\{row\.getString\("studentNumber"\)\}\\u2069/);
  assert.match(editor,/val canEdit=allowCachedRosterEdit\(initial,initialRows\[id\],row,!readOnly\)\s*if\(!canEdit\)\{/);
  assert.match(nativeOfflineSource,/prior\.optInt\("revision",-1\)==row\.optInt\("revision",-2\)&&!prior\.optBoolean\("locked",true\)&&!prior\.optBoolean\("arrival",true\)/);
  assert.match(editor,/enabled=!writing&&!failed&&canEdit/);
  assert.match(editor,/val next=if\(value==status\)drafts-id else drafts\+\(id to DraftChange\(value,row\.getInt\("revision"\)\)\)/);
  assert.match(editor,/FlowRow\(horizontalArrangement=Arrangement\.spacedBy\(8\.dp\),verticalArrangement=Arrangement\.spacedBy\(4\.dp\)\)/);
});
test("Android cached editor announces pending and only actual latest local-write outcome next to existing summary or reason",()=>{
  const editor=nativeOfflineSource.slice(nativeOfflineSource.indexOf("internal fun CachedAttendanceEditor"));
  assert.match(editor,/val version=\+\+saveVersion\s*writing=true;failed=false;saveFeedback=R\.string\.pending/);
  assert.match(editor,/writes\.withLock\s*\{\s*if\(!allowed\(value\)\|\|value\.optString\("kind"\)=="excuse"&&!allowCachedExcuseEdit\(currentInitial,value,true\)\)/);
  assert.match(editor,/val saved=model\.saveAttendanceDraft\(slot,value\)&&allowed\(value\)[\s\S]*?if\(version==saveVersion&&model\.session\?\.actor==actor\)\{[\s\S]*?if\(saved\)changed\(value\)/);
  assert.match(nativeOfflineSource,/fun exitSelection\(\)\{\s*if\(cachedStoragePending\)return\s*if\(cachedStorageFailed\)\{offlineFailedExit=true;return\}/);
  assert.match(editor,/R\.string\.offline_storage_failed/);
  assert.match(editor,/if\(value\.getString\("kind"\)=="sheet"\)R\.string\.offline_queued else R\.string\.excuse_offline_saved/);
  assert.match(editor,/val writeFeedback: @Composable \(\) -> Unit = \{/);
  assert.match(editor,/liveRegion = LiveRegionMode\.Polite/);
  assert.match(editor,/R\.string\.offline_storage_failed\)MaterialTheme\.colorScheme\.error/);
  assert.match(editor,/else if\(!initial\.optBoolean\("teachingDay"\)\)Text\(stringResource\(R\.string\.excuse_closed\)\)\s*else Text\(stringResource\(R\.string\.read_only\)\)\s*writeFeedback\(\)/);
  assert.match(editor,/R\.string\.offline_unsent,drafts\.size\)[\s\S]*?style=MaterialTheme\.typography\.bodyMedium\.copy\(fontFeatureSettings="tnum"\)\)\s*writeFeedback\(\)/);
});
test("Android cached excuse retains its original 500-character limit and closed state with frozen multiline field minimum",()=>{
  const editor=nativeOfflineSource.slice(nativeOfflineSource.indexOf("internal fun CachedAttendanceEditor"));
  assert.match(editor,/val canEdit=allowCachedExcuseEdit\(initial,entry,allowed\(entry\)\)\s*if\(canEdit\)\{/);
  assert.match(nativeOfflineSource,/initial\.optBoolean\("teachingDay"\)&&entry\.optBoolean\("teachingDay"\)/);
  assert.match(nativeOfflineSource,/val bounded=raw\.take\(500\)[\s\S]*?isHighSurrogate\(\)/);
  assert.match(editor,/change\(JSONObject\(entry\.toString\(\)\)\.put\("reason",boundedCachedExcuseReason\(text\)\)\)/);
  assert.match(editor,/Modifier\.fillMaxWidth\(\)\.heightIn\(min=112\.dp\),label=\{Text\(stringResource\(R\.string\.excuse_reason\)\)\},\s*minLines=3,maxLines=5,shape=SchoolInputShape\(\)[\s\S]*?supportingText=\{Text\(cachedExcuseCount\)\}/);
  assert.match(editor,/else if\(!initial\.optBoolean\("teachingDay"\)\)Text\(stringResource\(R\.string\.excuse_closed\)\)\s*else Text\(stringResource\(R\.string\.read_only\)\)\s*writeFeedback\(\)\s*return/);
});

test("Android cached records disappear at their nearest known expiry, before the existing selected-record refresh",()=>{
  const screen=nativeOfflineSource.slice(0,nativeOfflineSource.indexOf("private val localMarks"));
  assert.match(screen,/val recordDeadline=records\?\.minOfOrNull\s*\{\(_,record\)->record\.optLong\("validUntil",deadline\)\}\?:deadline/);
  assert.match(screen,/val currentExpiry=minOf\(deadline,recordDeadline\)/);
  assert.match(screen,/val expiredThrough=maxOf\(currentExpiry,System\.currentTimeMillis\(\)\)\s*if\(expiredThrough<deadline\)/);
  assert.match(screen,/LaunchedEffect\(session\.actor,currentExpiry,offlineOnly\)/);
  assert.match(screen,/val expiredSelection=records\?\.any\s*\{\(slot,record\)->slot==selected&&record\.optLong\("validUntil",deadline\)<=expiredThrough\}==true/);
  assert.match(screen,/records=records\?\.let\{visibleOfflineAttendance\(it,session\.actor\.persona,deadline,expiredThrough\)\}\s*if\(expiredSelection\)\{\s*select\(null\)\s*records=visibleOfflineAttendance\(model\.listAttendanceDrafts\(\),session\.actor\.persona,deadline,\s*maxOf\(expiredThrough,System\.currentTimeMillis\(\)\)\)/);
  assert.match(screen,/if\(now>=deadline\)return emptyList\(\)/);
  assert.match(screen,/record\.optLong\("validUntil",deadline\)>now/);
  assert.match(screen,/else\{\s*restoreSignOutFocus=false;confirm=false;offlineFailedExit=false\s*records=emptyList\(\)\s*if\(offlineOnly\)model\.endExpiredAttendance\(\)/);
  assert.match(screen,/LaunchedEffect\(session\.actor,authorizedSlot,model\.attendanceNetworkRevision,offlineOnly\)\{\s*val slot=authorizedSlot\?:return@LaunchedEffect/);
});
test("Android cached record keyboard focus stays scoped and returns to a still-valid row or heading",()=>{
  const screen=nativeOfflineSource.slice(0,nativeOfflineSource.indexOf("private val localMarks"));
  assert.match(screen,/var recordFocus by remember\(session\.actor\)\{mutableStateOf<String\?>\(null\)\}/);
  assert.match(screen,/if\(focusDetail&&target!=null\)\{backFocus\.requestFocus\(\);focusDetail=false\}/);
  assert.match(screen,/if\(recordFocus==slot&&selected==null\)\{rowFocus\.requestFocus\(\);recordFocus=null\}/);
  assert.match(screen,/if\(recordFocus!=null&&target==null&&items!=null&&items\.none\{it\.first==recordFocus\}\)\{headingFocus\.requestFocus\(\);recordFocus=null\}/);
  assert.match(screen,/\.focusRequester\(rowFocus\)\.onFocusChanged\{rowFocused=it\.isFocused\}/);
  assert.match(screen,/if\(rowFocused\)\{recordFocus=slot;focusDetail=true\}\s*select\(slot\)/);
});
test("Android offline native destructive dialog safely focuses cancel and restores the current opener on cancel",()=>{
  const screen=nativeOfflineSource.slice(0,nativeOfflineSource.indexOf("private val localMarks"));
  assert.match(screen,/var restoreSignOutFocus by remember\(session\.actor\)\{mutableStateOf\(false\)\}/);
  assert.match(screen,/if\(!confirm&&restoreSignOutFocus&&offlineOnly\)\{restoreSignOutFocus=false;signOutFocus\.requestFocus\(\)\}/);
  assert.match(screen,/onClick=\{restoreSignOutFocus=signOutFocused;confirm=true\}/);
  assert.match(screen,/onClick=\{restoreSignOutFocus=false;confirm=false;model\.signOut\(false\)\}/);
  assert.match(screen,/modifier=Modifier\.focusRequester\(cancelFocus\)/);
  assert.match(screen,/LaunchedEffect\(cancelFocus\)\{cancelFocus\.requestFocus\(\)\}/);
});

test("Android offline pending region uses the actual three-line records, roster controls and excuse form silhouettes",()=>{
  const asyncSource=readFileSync(new URL("../apps/android/app/src/main/java/de/madrasty/app/ui/AsyncSurface.kt",import.meta.url),"utf8");
  assert.match(nativeOfflineSource,/if\(items==null\)AsyncSurface<Unit>\(AsyncState\.InitialLoading\(SkeletonShape\.OfflineRecords\)\)\{\}/);
  assert.match(nativeOfflineSource,/if\(target\.second\.getString\("kind"\)=="sheet"\)SkeletonShape\.OfflineRoster else SkeletonShape\.OfflineExcuse/);
  assert.match(asyncSource,/OfflineRecords\(5, 88\), OfflineRoster\(5, 88\), OfflineExcuse\(1, 112\)/);
  assert.match(asyncSource,/if \(shape in setOf\(SkeletonShape\.OfflineRecords, SkeletonShape\.OfflineRoster, SkeletonShape\.OfflineExcuse\)\) \{\s*OfflineAttendanceSkeleton\(shape\)\s*return/);
  const skeleton=asyncSource.slice(asyncSource.indexOf("private fun OfflineAttendanceSkeleton"),asyncSource.indexOf("private fun ProfileSkeleton"));
  assert.match(skeleton,/Modifier\.fillMaxWidth\(\)\.clearAndSetSemantics \{\}/);
  assert.match(skeleton,/if\(shape==SkeletonShape\.OfflineRecords\)[\s\S]*?SkeletonBar\(\.7f,16\)[\s\S]*?SkeletonBar\(\.42f,12\)[\s\S]*?SkeletonBar\(\.65f,12\)/);
  assert.match(skeleton,/repeat\(3\)\s*\{\s*Box\(Modifier\.weight\(1f\)\.height\(28\.dp\)/);
  assert.match(skeleton,/if\(shape==SkeletonShape\.OfflineExcuse\)[\s\S]*?\.height\(shape\.rowHeight\.dp\)/);
  assert.doesNotMatch(skeleton,/Text\(|Button\(|clickable\(|onClick/);
  assert.match(asyncSource,/private const val skeletonDelay = 180L\s*private const val slowDelay = 2500L/);
});

test("Android shared skeletons consume the exact frozen noninteractive loading color instead of inset color",()=>{
  const tokens=JSON.parse(readFileSync(new URL("../docs/design/madrasty-tokens.json",import.meta.url),"utf8"));
  const theme=readFileSync(new URL("../apps/android/app/src/main/java/de/madrasty/app/ui/SchoolTheme.kt",import.meta.url),"utf8");
  const asyncSource=readFileSync(new URL("../apps/android/app/src/main/java/de/madrasty/app/ui/AsyncSurface.kt",import.meta.url),"utf8");
  const role=tokens.colors.skeletonBase;
  assert.ok(theme.includes(`internal val ColorScheme.schoolSkeletonBase: Color\n    get() = if (background == dark.background) Color(0xFF${role.dark.slice(1)}) else Color(0xFF${role.light.slice(1)})`));
  const skeleton=asyncSource.slice(asyncSource.indexOf("private fun SkeletonLayout"),asyncSource.indexOf("private fun DelayedRefresh"));
  assert.equal((skeleton.match(/MaterialTheme\.colorScheme\.schoolSkeletonBase/g)||[]).length,4);
  assert.doesNotMatch(skeleton,/MaterialTheme\.colorScheme\.surfaceVariant/);
});

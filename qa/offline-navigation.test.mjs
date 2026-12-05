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
¶»§q«^
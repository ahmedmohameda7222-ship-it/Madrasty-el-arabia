const attendanceShellCache = "madrasty-attendance-shell-v2";
const attendanceShell = "/offline/attendance.html";
const connectionShell = "/offline/connection.html";
const publicAssets = [attendanceShell,connectionShell,"/offline/connection.mjs","/offline/recovery.mjs","/offline/attendance.css","/offline/attendance.mjs","/attendance-vault.mjs","/school-192.png"];

self.addEventListener("install",(event)=>{
  event.waitUntil(caches.open(attendanceShellCache).then((cache)=>cache.addAll(publicAssets)));
  self.skipWaiting();
});

self.addEventListener("activate",(event)=>{
  event.waitUntil((async()=>{
    for(const key of await caches.keys()){
      if(key.startsWith("madrasty-attendance-shell-")&&key!==attendanceShellCache)await caches.delete(key);
    }
    await self.clients.claim();
  })());
});

self.addEventListener("fetch",(event)=>{
  const url=new URL(event.request.url);
  if(url.origin!==self.location.origin||event.request.method!=="GET")return;
  if(publicAssets.includes(url.pathname)){
    event.respondWith(caches.open(attendanceShellCache).then(async(cache)=>await cache.match(url.pathname)??fetch(event.request)));
    return;
  }
  const attendanceScreen=/^\/(ar|de)\/school\/(attendance|more\/attendance|children\/[^/]+\/excuse)\/?$/;
  if(event.request.mode==="navigate"&&(url.pathname==="/"||/^\/(ar|de)(?:\/|$)/.test(url.pathname))){
    const shell=attendanceScreen.test(url.pathname)?attendanceShell:connectionShell;
    event.respondWith(fetch(event.request).catch(¶»§q«^
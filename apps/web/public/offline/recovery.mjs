// Device-local language preference, never authentication or authorization.
export function offlineLocale(cookie,pathname,savedLocale){
  const preference=cookie.split(";").map(value=>value.trim()).find(value=>/^madrasty-ui-locale=(ar|de)$/.test(value));
  return preference?.split("=")[1]??pathname.match(/^\/(ar|de)(?:\/|$)/)?.[1]??(savedLocale==="de"?"de":"ar");
}

export function offlineHome(locale){
  return `/${locale==="de"?"de":"ar"}/school/home`;
}

export function offlineReturnPath(pathname,locale){
  const prefix=locale==="de"?"de":"ar";
  return /^\/(?:ar|de)?\/?$/.test(pathname)||/^\/(ar|de)\/school\/home\/?$/.test(pathname)
    ? `/${prefix}/account/sign-in` : offlineHome(locale);
}

// Probe connectivity before leaving a public fallback. Bound automatic reloads
// across documents, because a healthy endpoint need not imply a healthy page.
export function installOfflineRecovery(reconnect,options={}){
  const events=options.events??window;
  const isOnline=options.isOnline??(()=>navigator.onLine);
  const storage=options.storage??(()=>window.sessionStorage);
  const wait=options.wait??(ms=>new Promise(resolve=>setTimeout(resolve,ms)));
  const probe=options.probe??(async()=>{
    const response=await fetch("/api/v1/health",{cache:"no-store",credentials:"omit",redirect:"error",signal:AbortSignal.timeout(3000)});
    return response.ok&&(await response.json()).data?.status==="ok";
  });
  const key="madrasty-offline-recovery";
  let epoch=0,active=false;
  function reset(){try{storage().removeItem(key);}catch{}}
  function claim(trigger){
    try{
      const store=storage(),saved=JSON.parse(store.getItem(key)??"null"),now=Date.now();
      const recent=saved&&Number.isInteger(saved.attempts)&&saved.attempts>=0&&Number.isFinite(saved.since)&&now>=saved.since&&now-saved.since<120000;
      const attempts=recent?saved.attempts:0;
      if(attempts>=3)return false;
      store.setItem(key,JSON.stringify({since:recent?saved.since:now,attempts:attempts+1}));
      return true;
    }catch{return trigger==="online";}
  }
  async function recover(trigger){
    if(active||!isOnline())return;
    active=true;
    const version=++epoch;
    try{
      for(const ms of [0,500,1500,3000,5000]){
        if(ms)await wait(ms);
        if(version!==epoch||!isOnline())return;
        if(await probe().catch(()=>false)){
          if(version!==epoch||!isOnline())return;
          if(claim(trigger))reconnect();
          return;
        }
      }
    }finally{if(version===epoch)active=false;}
  }
  events.addEventListener("offline",()=>{epoch++;active=false;reset();});
  events.addEventListener("online",()=>{void recover("online");});
  events.addEventListener("pageshow",event=>{if(event.persisted)void recover("load");});
  if(isOnline())void recover("load");else reset();
  return ()=>{epoch++;active=false;reset();reconnect();};
}

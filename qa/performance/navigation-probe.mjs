// Route-specific primary content, not merely a shell without a spinner.
// Empty inbox is a legitimate loaded state; all other benchmark fixtures are populated.
export function primarySelector(persona,tab,baselineDiagnostic=false){
  if(tab==="students")return ".family-list .family-list-row";
  if(tab==="children")return ".guardian-child-panel a";
  if(tab==="attendance")return ".teacher-attendance-controls select:has(option[value]:not([value='']))";
  if(tab==="calendar")return ".school-month-grid[data-calendar-ready='true']";
  if(tab==="messages")return ".inbox-panel .comms-thread-row,.inbox-panel [data-async-state='empty']";
  if(tab==="more")return persona==="guardian"?'.reference-preferences .reference-preference-form select[name="theme"]':".more-row";
  return persona==="admin"?(baselineDiagnostic?".admin-start-hero":"[data-admin-home] a[data-admin-home-card]"):persona==="guardian"?".guardian-home-day":".teacher-home-section";
}

// Browser-monotonic DOM readiness proxy. Keep the existing host-clock
// Playwright assertions and timings; this measures their observation lag.
// Functions must be self-contained for Playwright's browser serialization.
export function installNavigationProbe(target, options) {
  const win = window;
  win.qaNavProbe?.dispose();
  const href = target.getAttribute("href");
  const expectedURL = new URL(href, location.href);
  const expectedPath = expectedURL.pathname;
  const implicitChild = /^\/(ar|de)\/school\/children$/.test(expectedPath)&&!expectedURL.searchParams.has("child");
  function matchesAnchor(anchor){
    const value=anchor.getAttribute("href");
    if(value===href)return true;
    if(!implicitChild||!value)return false;
    // Kinder confirms its implicit selection and canonicalizes both the URL
    // and active tab href. Do not equate any other query or explicit child.
    const committed=new URL(value,location.href);
    const child=committed.searchParams.getAll("child");
    if(child.length!==1||!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(child[0])||committed.href!==location.href)return false;
    committed.searchParams.delete("child");
    return committed.href===expectedURL.href;
  }
  const primarySelector = typeof options === "string" ? options : options?.primarySelector;
  const standalonePreferences = options?.standalonePreferences === true;
  const standalonePath = options?.standalonePath;
  if(standalonePreferences && (!/^\/(ar|de)\/account\/(profile|preferences)$/.test(standalonePath) || expectedPath!==standalonePath ||
    !target.closest(".school-header dialog.account-actions[open]")))throw Error("Expected the exact Guardian account-menu settings link");
  const root = document.querySelector(".school-shell") ?? document.body;
  const tasks = typeof PerformanceObserver !== "undefined" && PerformanceObserver.supportedEntryTypes.includes("longtask") ? [] : null;
  const taskObserver = tasks ? new PerformanceObserver(list => tasks.push(...list.getEntries())) : null;
  taskObserver?.observe({entryTypes:["longtask"]});
  let frame = null;
  const probe = {
    start:null, feedback:null, routeCommit:null, firstReady:null, finalReady:null,
    blockedTransitions:0, readyFrames:0, rollbacks:0, visitedExpected:false, frameGaps:[], lastFrame:null, state:"inactive", longTasks:tasks,
    dispose(){
      mutations.disconnect(); taskObserver?.disconnect();
      if(frame!==null)cancelAnimationFrame(frame);
      target.removeEventListener("click",start,true);
    },
  };
  function sample() {
    frame=null;
    if(probe.start===null)return;
    const now=performance.now();
    if(probe.lastFrame!==null)probe.frameGaps.push(now-probe.lastFrame);
    probe.lastFrame=now;
    const currentRoot=document.querySelector(".school-shell")??document.body;
    const anchor=[...currentRoot.querySelectorAll(".school-nav a,.school-header a.account-settings-action")].find(matchesAnchor);
    const main=currentRoot.querySelector(".school-content");
    // The standalone Guardian settings route intentionally has no tab anchor.
    // A real destination marker is required, not the URL or primary selector alone.
    const active=location.pathname===expectedPath&&(standalonePreferences
      ?currentRoot.matches('.school-shell[data-persona="guardian"][data-tabs-visible="false"]')&&
        !currentRoot.querySelector(".school-nav")&&!!main?.querySelector(".reference-preferences")
      :anchor?.getAttribute("aria-current")==="page");
    if(active)probe.visitedExpected=true;
    else if(probe.visitedExpected&&probe.state!=="inactive")probe.rollbacks++;
    const feedbackAnchor=standalonePreferences?(target.isConnected?target:null):anchor;
    if(probe.feedback===null&&(active||feedbackAnchor?.querySelector(".school-link-pending")))probe.feedback=now;
    if(active&&probe.routeCommit===null)probe.routeCommit=now;
    const primary=!primarySelector||[...(main?.querySelectorAll(primarySelector)??[])].some(el=>el.getClientRects().length>0&&getComputedStyle(el).visibility!=="hidden");
    const ready=active&&primary&&main&&main.getClientRects().length>0&&!main.querySelector('.school-route-loading,[data-async-state="loading"],[data-async-state="error"],[data-async-state="forbidden"]');
    probe.readyFrames=ready?probe.readyFrames+1:0;
    const state=!active?"inactive":ready?"ready":"blocked";
    if(state!==probe.state){
      if(state==="blocked")probe.blockedTransitions++;
      if(state==="ready"){
        if(probe.firstReady===null)probe.firstReady=now;
        probe.finalReady=now;
      }else probe.finalReady=null;
      probe.state=state;
    }
    schedule();
  }
  function schedule(){if(frame===null)frame=requestAnimationFrame(sample);}
  const mutations=new MutationObserver(schedule);
  mutations.observe(root,{attributes:true,childList:true,subtree:true,attributeFilter:["aria-current","data-async-state","class","hidden","aria-busy"]});
  function start(){probe.start=performance.now();schedule();}
  target.addEventListener("click",start,{capture:true,once:true});
  win.qaNavProbe=probe;
}

export function collectNavigationProbe(){
  const win=window;
  const p=win.qaNavProbe;
  const empty={feedbackMs:null,resourceCount:null,longTasks:null,routeCommitMs:null,firstReadyFrameMs:null,finalReadyFrameMs:null,observedAtMs:null,blockedTransitions:null,rollbacks:null,frameGapP95Ms:null};
  if(!p||p.start===null){p?.dispose();delete win.qaNavProbe;return empty;}
  const start=p.start;
  const relative=value=>value===null?null:Math.round(value-start);
  const tasks=p.longTasks?.filter(entry=>entry.startTime>=start);
  const result={
    feedbackMs:relative(p.feedback),
    resourceCount:performance.getEntriesByType("resource").filter(entry=>entry.startTime>=start).length,
    longTasks:tasks?{count:tasks.length,durationMs:Math.round(tasks.reduce((sum,entry)=>sum+entry.duration,0))}:null,
    routeCommitMs:relative(p.routeCommit),firstReadyFrameMs:relative(p.firstReady),finalReadyFrameMs:relative(p.finalReady),
    observedAtMs:Math.round(performance.now()-start),blockedTransitions:p.blockedTransitions,
    rollbacks:p.rollbacks,
    frameGapP95Ms:p.frameGaps.length?Math.round([...p.frameGaps].sort((a,b)=>a-b)[Math.ceil(p.frameGaps.length*.95)-1]):null,
  };
  p.dispose();delete win.qaNavProbe;return result;
}

// Compact per-journey diagnostics, independent of Playwright assertion timing.
// Never log query strings, cookies, headers (apart from the RSC boolean), or bodies.
export async function installCriticalJourneyDiagnostics(context,origin){
  const started=performance.now(),events=[],requests=new WeakMap(),pages=new WeakSet();
  let nextId=0,truncated=false;
  const path=value=>{
    try{
      const url=new URL(value,origin);
      return url.origin===origin&&(/^\/(ar|de)\/(school|account)(\/|$)/.test(url.pathname)||url.pathname.startsWith("/api/v1/"))?url.pathname:null;
    }catch{return null;}
  };
  const mark=(event,details={})=>{
    if(events.length>=1000){truncated=true;return;}
    events.push({ms:Math.round(performance.now()-started),event,...details});
  };
  context.on("request",request=>{
    const route=path(request.url());if(!route)return;
    const requestId=++nextId;
    requests.set(request,{requestId,path:route});
    mark("request",{requestId,path:route,resource:request.resourceType(),rsc:request.headers().rsc==="1"});
  });
  context.on("response",response=>{
    const detail=requests.get(response.request());if(detail)mark("response",{...detail,status:response.status()});
  });
  for(const [name,event] of [["requestfinished","finished"],["requestfailed","failed"]]){
    context.on(name,request=>{const detail=requests.get(request);if(detail)mark(event,detail);});
  }
  const attach=page=>{
    if(pages.has(page))return;
    pages.add(page);
    page.on("framenavigated",frame=>{
      const route=frame===page.mainFrame()?path(frame.url()):null;if(route)mark("frame",{path:route});
    });
    page.on("pageerror",error=>mark("runtime-error",{name:error.name}));
    page.on("console",message=>{
      const text=message.text();
      if(/Fast Refresh/i.test(text)){mark("fast-refresh");return;}
      if(!text.startsWith("QA_CRITICAL_NAV "))return;
      try{
        const data=JSON.parse(text.slice(16)),route=path(data.path);
        if(route&&["click","loading","idle"].includes(data.event)&&Number.isFinite(data.browserMs))
          mark(data.event,{path:route,browserMs:data.browserMs});
      }catch{ /* Not a diagnostic marker. */ }
    });
  };
  context.pages().forEach(attach);context.on("page",attach);
  await context.addInitScript(()=>{
    let observer;
    const emit=(event,path)=>console.debug("QA_CRITICAL_NAV "+JSON.stringify({event,path,browserMs:Math.round(performance.now())}));
    document.addEventListener("click",event=>{
      const target=event.target instanceof Element?event.target.closest("a"):null;
      if(!target)return;
      const href=new URL(target.href,location.href);
      if(href.origin!==location.origin||!/^\/(ar|de)\/(school|account)(\/|$)/.test(href.pathname))return;
      emit("click",href.pathname);
      observer?.disconnect();
      let previous;
      const sample=()=>{
        const loading=!!document.querySelector('.school-route-loading,.school-link-pending,[data-async-state="loading"]');
        if(loading!==previous){emit(loading?"loading":"idle",location.pathname);previous=loading;}
      };
      observer=new MutationObserver(sample);
      observer.observe(document.documentElement,{subtree:true,childList:true,attributes:true,attributeFilter:["class","aria-busy","data-async-state"]});
      sample();
    },true);
  });
  return ()=>({events,truncated});
}

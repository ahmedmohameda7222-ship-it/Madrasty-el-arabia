// Route-specific primary content, not merely a shell without a spinner.
// Empty inbox is a legitimate loaded state; all other benchmark fixtures are populated.
export function primarySelector(persona,tab){
  if(tab==="students")return ".family-list .family-list-row";
  if(tab==="children")return ".guardian-child-panel a";
  if(tab==="attendance")return ".teacher-attendance-controls select:has(option[value]:not([value='']))";
  if(tab==="calendar")return ".school-month-grid[data-calendar-ready='true']";
  if(tab==="messages")return ".inbox-panel .comms-thread-row,.inbox-panel [data-async-state='empty']";
  if(tab==="more")return persona==="guardian"?'.reference-preferences .reference-preference-form select[name="theme"]':".more-row";
  return persona==="admin"?".admin-start-hero":persona==="guardian"?".guardian-home-day":".teacher-home-assignment";
}

// Browser-monotonic DOM readiness proxy. Keep the existing host-clock
// Playwright assertions and timings; this measures their observation lag.
// Functions must be self-contained for Playwright's browser serialization.
export function installNavigationProbe(target, primarySelector) {
  const win = window;
  win.qaNavProbe?.dispose();
  const href = target.getAttribute("href");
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
    const anchor=[...currentRoot.querySelectorAll(".school-nav a")].find(a=>a.getAttribute("href")===href);
    const active=anchor?.getAttribute("aria-current")==="page"&&location.pathname===new URL(href,location.href).pathname;
    if(active)probe.visitedExpected=true;
    else if(probe.visitedExpected&&probe.state!=="inactive")probe.rollbacks++;
    if(probe.feedback===null&&(active||anchor?.querySelector(".school-link-pending")))probe.feedback=now;
    if(active&&probe.routeCommit===null)probe.routeCommit=now;
    const main=currentRoot.querySelector(".school-content");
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

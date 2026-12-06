// Browser-monotonic DOM readiness proxy. Keep the existing host-clock
// Playwright assertions and timings; this measures their observation lag.
// Functions must be self-contained for Playwright's browser serialization.
export function installNavigationProbe(target) {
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
    blockedTransitions:0, state:"inactive", longTasks:tasks,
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
    const anchor=[...root.querySelectorAll(".school-nav a")].find(a=>a.getAttribute("href")===href);
    const active=anchor?.getAttribute("aria-current")==="page";
    if(probe.feedback===null&&(active||anchor?.querySelector(".school-link-pending")))probe.feedback=now;
    if(active&&probe.routeCommit===null)probe.routeCommit=now;
    const main=root.querySelector(".school-content");
    const ready=active&&main&&main.getClientRects().length>0&&!main.querySelector('.school-route-loading,[data-async-state="loading"],[data-async-state="error"],[data-async-state="forbidden"]');
    const state=!active?"inactive":ready?"ready":"blocked";
    if(state!==probe.state){
      if(state==="blocked")probe.blockedTransitions++;
      if(state==="ready"){
        if(probe.firstReady===null)probe.firstReady=now;
        probe.finalReady=now;
      }else probe.finalReady=null;
      probe.state=state;
    }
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
  const empty={feedbackMs:null,resourceCount:null,longTasks:null,routeCommitMs:null,firstReadyFrameMs:null,finalReadyFrameMs:null,observedAtMs:null,blockedTransitions:null};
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
  };
  p.dispose();delete win.qaNavProbe;return result;
}

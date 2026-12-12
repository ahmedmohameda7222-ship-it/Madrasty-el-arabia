"use client";

import {gestureAxis,pullProgress} from "./NativeMotion";
import {createContext,useEffect,useRef,useState,type ReactNode,type RefObject} from "react";
import type {Locale} from "@madrasty/contracts";

export const SchoolRefreshRevision = createContext(0);
export const StartSchoolRefreshRead = createContext<(() => () => void)|null>(null);

const refreshThreshold = 72;

type PullRefreshOptions = { refreshing: boolean; onRefresh: () => void; disabled?: boolean };

export function usePullToRefresh(area: RefObject<HTMLElement|null>, {refreshing,onRefresh,disabled=false}:PullRefreshOptions) {
  const current=useRef({refreshing,onRefresh});
  current.current={refreshing,onRefresh};
  const [offset,setOffset]=useState(0);
  useEffect(()=>{
    const node=area.current;
    if(!node||disabled)return;
    const scroller=node.closest(".comms-split-sidebar")??node.closest(".school-content");
    let start:{x:number;y:number}|undefined;
    let axis:ReturnType<typeof gestureAxis>;
    let distance=0;
    let frame=0;
    function reset(){
      start=undefined;axis=undefined;distance=0;
      if(frame)cancelAnimationFrame(frame);
      frame=0;setOffset(0);
    }
    const awayFromTop=()=> (scroller?.scrollTop??0)>1;
    function yieldToScroll(){if(start&&awayFromTop())reset();}
    function blocked(){
      const viewport=window.visualViewport;
      const focused=document.activeElement;
      return current.current.refreshing||
        !!focused?.closest('input,textarea,select,[contenteditable=true]')||
        !!document.querySelector("dialog[open]")||
        (CSS.supports("selector(:popover-open)")&&!!document.querySelector("[popover]:popover-open"))||
        !!(viewport&&(viewport.scale!==1||innerHeight-viewport.height>90));
    }
    function begin(event:TouchEvent){
      reset();
      if(blocked()||event.touches.length!==1||awayFromTop()||
        (event.target instanceof Element&&event.target.closest("input, textarea, select, [contenteditable], audio, video, [role=slider]")))return;
      const touch=event.touches[0]!;
      start={x:touch.clientX,y:touch.clientY};
    }
    function move(event:TouchEvent){
      if(!start)return;
      if(event.touches.length!==1||blocked()||awayFromTop()){reset();return;}
      const touch=event.touches[0]!,x=touch.clientX-start.x,y=touch.clientY-start.y;
      axis??=gestureAxis(x,y);
      if(axis==="horizontal"||(axis==="vertical"&&y<0)){reset();return;}
      if(axis!=="vertical"){return;}
      if(event.cancelable)event.preventDefault();
      distance=pullProgress(y);
      if(!frame)frame=requestAnimationFrame(()=>{frame=0;setOffset(distance);});
    }
    function finish(event:TouchEvent){
      const shouldRefresh=event.touches.length===0&&axis==="vertical"&&distance>=refreshThreshold&&!blocked()&&!awayFromTop();
      reset();
      if(shouldRefresh)current.current.onRefresh();
    }
    node.addEventListener("touchstart",begin,{passive:true});
    node.addEventListener("touchmove",move,{passive:false});
    node.addEventListener("touchend",finish);
    node.addEventListener("touchcancel",reset);
    scroller?.addEventListener("scroll",yieldToScroll,{passive:true});
    window.addEventListener("blur",reset);
    return()=>{
      node.removeEventListener("touchstart",begin);
      node.removeEventListener("touchmove",move);
      node.removeEventListener("touchend",finish);
      node.removeEventListener("touchcancel",reset);
      scroller?.removeEventListener("scroll",yieldToScroll);
      window.removeEventListener("blur",reset);
      if(frame)cancelAnimationFrame(frame);
    };
  },[area,disabled]);
  return disabled ? 0 : offset;
}

export function PullRefreshIndicator({locale,offset,refreshing}:{locale:Locale;offset:number;refreshing:boolean}){
  if(!offset&&!refreshing)return null;
  return <div className="pull-refresh-indicator" style={{transform:`translateY(${refreshing?8:offset-28}px)`}}
    role="status" aria-label={locale==="ar"?"تحديث":"Aktualisieren"}>
    <span data-spinning={refreshing} aria-hidden="true"/>
  </div>;
}

export function PullToRefresh({locale,refreshing,onRefresh,disabled=false,children}:
  PullRefreshOptions & {locale:Locale;children:ReactNode}){
  const area=useRef<HTMLDivElement>(null);
  const offset=usePullToRefresh(area,{refreshing,onRefresh,disabled});
  return <div ref={area} className="pull-refresh-surface">
    {!disabled&&<PullRefreshIndicator locale={locale} offset={offset} refreshing={refreshing}/>}
    {children}
  </div>;
}

"use client";

import {createContext,useEffect,useRef,useState,type ReactNode,type RefObject} from "react";
import type {Locale} from "@madrasty/contracts";

export const SchoolRefreshRevision = createContext(0);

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
    let distance=0;
    function reset(){start=undefined;distance=0;setOffset(0);}
    function begin(event:TouchEvent){
      reset();
      if(current.current.refreshing||event.touches.length!==1||(scroller?.scrollTop??0)>1||
        (event.target instanceof Element&&event.target.closest("input, textarea, select, [contenteditable], audio, video, [role=slider]")))return;
      const touch=event.touches[0]!;
      start={x:touch.clientX,y:touch.clientY};
    }
    function move(event:TouchEvent){
      if(!start)return;
      if(event.touches.length!==1){reset();return;}
      const touch=event.touches[0]!,x=Math.abs(touch.clientX-start.x),y=touch.clientY-start.y;
      if(y < -8 || x>16 && x>y){reset();return;}
      if(y<=8){distance=0;setOffset(0);return;}
      if(x>=y){distance=0;setOffset(0);return;}
      if(event.cancelable)event.preventDefault();
      distance=y;
      setOffset(Math.min(64,y*.55));
    }
    function finish(event:TouchEvent){
      const shouldRefresh=event.touches.length===0&&distance>=refreshThreshold&&!current.current.refreshing;
      reset();
      if(shouldRefresh)current.current.onRefresh();
    }
    node.addEventListener("touchstart",begin,{passive:true});
    node.addEventListener("touchmove",move,{passive:false});
    node.addEventListener("touchend",finish);
    node.addEventListener("touchcancel",reset);
    return()=>{
      node.removeEventListener("touchstart",begin);
      node.removeEventListener("touchmove",move);
      node.removeEventListener("touchend",finish);
      node.removeEventListener("touchcancel",reset);
    };
  },[area,disabled]);
  return disabled ? 0 : offset;
}

export function PullRefreshIndicator({locale,offset,refreshing}:{locale:Locale;offset:number;refreshing:boolean}){
  if(!offset&&!refreshing)return null;
  return <div className="pull-refresh-indicator" style={{blockSize:refreshing?44:offset}}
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

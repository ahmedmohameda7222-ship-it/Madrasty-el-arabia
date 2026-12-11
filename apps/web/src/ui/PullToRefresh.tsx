"use client";

import {useEffect,useRef,useState,type ReactNode} from "react";
import type {Locale} from "@madrasty/contracts";

export function PullToRefresh({locale,refreshing,onRefresh,disabled=false,children}:{
  locale:Locale;refreshing:boolean;onRefresh:()=>void;disabled?:boolean;children:ReactNode;
}){
  const area=useRef<HTMLDivElement>(null);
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
      if(y<=8 || x>=y)return;
      if(event.cancelable)event.preventDefault();
      distance=y;
      setOffset(Math.min(64,y*.55));
    }
    function finish(){
      const shouldRefresh=distance>=72&&!current.current.refreshing;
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
  },[disabled]);
  const active=!disabled&&(offset>0||refreshing);
  return <div ref={area} className="pull-refresh-surface">
    {active&&<div className="pull-refresh-indicator" style={{blockSize:refreshing?44:offset}}
      role="status" aria-label={locale==="ar"?"تحديث":"Aktualisieren"}>
      <span data-spinning={refreshing||offset>=40} aria-hidden="true"/>
    </div>}
    {children}
  </div>;
}

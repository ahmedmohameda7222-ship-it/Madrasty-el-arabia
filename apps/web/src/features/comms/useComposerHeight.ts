"use client";

import {useEffect,type RefObject} from "react";

// Both composer owners must refit the same draft when the actual field width changes.
export function useComposerHeight(fieldRef:RefObject<HTMLTextAreaElement|null>,body:string,owner:string|boolean|undefined){
  useEffect(()=>{
    const field=fieldRef.current;if(!field)return;
    let lastWidth=field.offsetWidth;
    const resize=()=>{
      lastWidth=field.offsetWidth;
      field.style.height="auto";
      // scrollHeight includes padding, not the border-box border.
      const border=field.offsetHeight-field.clientHeight;
      field.style.height=`${Math.min(140,Math.max(44,field.scrollHeight+border))}px`;
    };
    resize();
    const refit=()=>{if(field.offsetWidth!==lastWidth)resize();};
    if(typeof ResizeObserver==="undefined"){
      window.addEventListener("resize",refit);
      return ()=>window.removeEventListener("resize",refit);
    }
    const observer=new ResizeObserver(refit);
    observer.observe(field);
    return ()=>observer.disconnect();
  },[fieldRef,body,owner]);
}

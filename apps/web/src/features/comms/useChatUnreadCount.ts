"use client";
import {createContext,useEffect,useState} from "react";
import {threadCount,type ThreadCount} from "@madrasty/contracts";
import {ApiResponseError,requestApi} from "@/api/client";
import {useAccountScope} from "@/ui/AccountScope";

export const ChatThreadCountsContext=createContext<ThreadCount>({unread:0});
export function useChatThreadCounts(){
  const {accountId,sessionId,persona}=useAccountScope();
  const scope=JSON.stringify([accountId,sessionId,persona]);
  const [snapshot,setSnapshot]=useState<{scope:string;count:ThreadCount}>({scope,count:{unread:0}});
  const setCount=(count:ThreadCount)=>setSnapshot({scope,count});
  useEffect(()=>{
    const abort=new AbortController();
    let pending=false,dirty=false;
    setCount({unread:0});
    async function sync(){
      if(abort.signal.aborted||document.hidden||!navigator.onLine)return;
      if(pending){dirty=true;return;}
      pending=true;
      try{
        const {data}=await requestApi("/threads/count",threadCount,{headers:{"X-School-Persona":persona},signal:abort.signal});
        if(!abort.signal.aborted)setCount(data);
      }catch(error){
        if(!abort.signal.aborted&&error instanceof ApiResponseError&&[401,403].includes(error.status))setCount({unread:0});
      }finally{pending=false;if(dirty&&!abort.signal.aborted){dirty=false;void sync();}}
    }
    const timer=window.setInterval(sync,12000);
    window.addEventListener("madrasty-notices-changed",sync);
    window.addEventListener("focus",sync);
    window.addEventListener("online",sync);
    document.addEventListener("visibilitychange",sync);
    void sync();
    return ()=>{abort.abort();window.clearInterval(timer);window.removeEventListener("madrasty-notices-changed",sync);window.removeEventListener("focus",sync);window.removeEventListener("online",sync);document.removeEventListener("visibilitychange",sync);};
  },[accountId,sessionId,persona]);
  return snapshot.scope===scope?snapshot.count:{unread:0};
}

export function useChatUnreadCount(){return useChatThreadCounts().unread;}

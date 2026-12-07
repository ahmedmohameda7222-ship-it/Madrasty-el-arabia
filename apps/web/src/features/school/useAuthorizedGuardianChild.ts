"use client";
import {useEffect,useState} from "react";
import {useGuardianSelection} from "@/ui/AccountScope";
import {authorizedChild,guardianSelectionLocation} from "./guardian-selection";
export function useAuthorizedGuardianChild<T extends {id:string}>(items:readonly T[]|undefined,initialChild?:string,enabled=true){
  const shared=useGuardianSelection();
  const [request,setRequest]=useState<{route?:string;child?:string;switched?:boolean}>({route:initialChild,child:initialChild});
  const local=request.route===initialChild?request:{route:initialChild,child:initialChild};
  const selected=enabled&&shared.ready?authorizedChild(items,local.child,shared.childId):undefined;
  useEffect(()=>{
    if(!enabled||!shared.ready||!items)return;
    if(selected?.id!==shared.childId)shared.rememberChild(selected?.id);
  },[enabled,shared.ready,shared.childId,shared.rememberChild,items,selected?.id]);
  function choose(id:string){
    if(!enabled||selected?.id===id||!items?.some(item=>item.id===id))return;
    setRequest({route:initialChild,child:id,switched:true});
    shared.rememberChild(id);
    const location=window.location.pathname+window.location.search+window.location.hash;
    const next=guardianSelectionLocation(location,id);
    if(next&&next!==location)window.history.replaceState(null,"",next);
  }
  const allowInitial=!local.switched&&Boolean(selected)&&(!initialChild||selected?.id===initialChild);
  return {selected,choose,allowInitial};
}

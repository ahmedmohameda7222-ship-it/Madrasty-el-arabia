"use client";
import {useEffect,useState} from "react";
import {useGuardianSelection} from "@/ui/AccountScope";
import {authorizedChild,guardianSelectionLocation} from "./guardian-selection";
export function useAuthorizedGuardianChild<T extends {id:string}>(items:readonly T[]|undefined,initialChild?:string,enabled=true,rejectForeign=false){
  const shared=useGuardianSelection();
  const [request,setRequest]=useState<{route?:string;child?:string;switched?:boolean}>({route:initialChild,child:initialChild});
  const local=request.route===initialChild?request:{route:initialChild,child:initialChild};
  const ready=enabled&&shared.ready&&items!==undefined;
  const foreign=Boolean(rejectForeign&&ready&&local.child&&local.child!==shared.childId&&!items?.some(item=>item.id===local.child));
  const selected=ready&&!foreign?authorizedChild(items,local.child,shared.childId):undefined;
  function replaceChild(id:string){
    const location=window.location.pathname+window.location.search+window.location.hash;
    const next=guardianSelectionLocation(location,id);
    if(next&&next!==location)window.history.replaceState(null,"",next);
  }
  useEffect(()=>{
    if(!enabled||!shared.ready||!items)return;
    if (selected && local.child && local.child===shared.childId && selected.id!==local.child) replaceChild(selected.id);
    if ((selected || !shared.childId || !items.some(item=>item.id===shared.childId)) && selected?.id!==shared.childId)
      shared.rememberChild(selected?.id);
  },[enabled,shared.ready,shared.childId,shared.rememberChild,items,selected?.id,local.child]);
  function choose(id:string){
    if(!enabled||selected?.id===id||!items?.some(item=>item.id===id))return;
    setRequest({route:initialChild,child:id,switched:true});
    shared.rememberChild(id);
    replaceChild(id);
  }
  const allowInitial=!local.switched&&Boolean(selected)&&(!initialChild||selected?.id===initialChild);
  return {selected,choose,allowInitial,ready,foreign};
}

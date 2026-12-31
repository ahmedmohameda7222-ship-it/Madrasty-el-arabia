"use client";

import {useAnchoredOverlay} from "../../ui/NativeOverlays";
import { useEffect, useId, useRef, useState } from "react";
import type { Locale } from "@madrasty/contracts";

export type GuardianChildChoice = Readonly<{ id: string; displayName: string; detail?: string }>;

export function GuardianChildMenu({ locale, choices, selected, onSelect,enabled=true }: {
  locale: Locale; choices: readonly GuardianChildChoice[]; selected?: GuardianChildChoice; onSelect: (id: string) => void; enabled?:boolean;
}) {
  const [open, setOpen] = useState(false);
  const [interactive,setInteractive]=useState(false);
  useEffect(()=>setInteractive(true),[]);
  // Touch does not reliably transfer focus between tappable buttons in iOS.
  // Leave touch dismissal to the anchored menu's outside-pointer handling.
  const touchContext = useRef(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLSpanElement>(null);
  const id = useId();
  const label = locale === "ar" ? "اختر الطفل" : "Kind auswählen";
  const showOptions=open&&enabled;
  useEffect(()=>{if(!enabled)setOpen(false);},[enabled]);
  useAnchoredOverlay({open:showOptions,container:menu,opener:trigger,onDismiss:()=>setOpen(false)});
  if (choices.length === 1 && selected) return <bdi>{selected.displayName}</bdi>;
  return <span className="guardian-child-menu"
    onPointerDownCapture={event=>{touchContext.current=event.pointerType==="touch"||event.pointerType==="pen";}}
    onKeyDownCapture={()=>{touchContext.current=false;}}
    onBlur={event=>{
      if(!touchContext.current&&event.relatedTarget&&!event.currentTarget.contains(event.relatedTarget))setOpen(false);
    }}>
    <button ref={trigger} type="button" disabled={!interactive} className="guardian-child-trigger" aria-expanded={showOptions} aria-controls={showOptions ? id : undefined} aria-disabled={!enabled||undefined}
      aria-label={selected ? label + ": " + selected.displayName : label} onClick={() => {if(enabled)setOpen(value=>!value);}}>
      <bdi>{selected?.displayName ?? label}</bdi><span aria-hidden="true" className="guardian-child-chevron"/>
    </button>
    {showOptions && <span ref={menu} className="guardian-child-options" id={id} role="group" aria-label={label}>
      {choices.map(choice => <button key={choice.id} type="button" className="guardian-child-choice" aria-pressed={choice.id === selected?.id} aria-label={choice.displayName} aria-describedby={choice.detail?id+"-"+choice.id:undefined}
        onClick={() => { if(!enabled)return;setOpen(false);onSelect(choice.id);trigger.current?.focus({preventScroll:true}); }}>
        <span><bdi>{choice.displayName}</bdi>{choice.detail&&<small id={id+"-"+choice.id} style={{display:"block"}}>{choice.detail}</small>}</span><span aria-hidden="true">{choice.id === selected?.id ? "✓" : ""}</span>
      </button>)}
    </span>}
  </span>;
}

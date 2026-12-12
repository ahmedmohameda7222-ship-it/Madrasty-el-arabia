"use client";

import { useEffect, useId, useRef, useState } from "react";
import type { Locale } from "@madrasty/contracts";

export type GuardianChildChoice = Readonly<{ id: string; displayName: string }>;

export function GuardianChildMenu({ locale, choices, selected, onSelect }: {
  locale: Locale; choices: readonly GuardianChildChoice[]; selected?: GuardianChildChoice; onSelect: (id: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [interactive,setInteractive]=useState(false);
  useEffect(()=>setInteractive(true),[]);
  const wrapper = useRef<HTMLSpanElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLSpanElement>(null);
  const id = useId();
  const label = locale === "ar" ? "اختر الطفل" : "Kind auswählen";
  useEffect(() => {
    if (!open) return;
    const selectedOption = menu.current?.querySelector<HTMLButtonElement>('[aria-pressed="true"]');
    (selectedOption ?? menu.current?.querySelector<HTMLButtonElement>("button"))?.focus();
    const outside = (event: PointerEvent) => {
      if (!wrapper.current?.contains(event.target as Node)) setOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") { event.preventDefault(); setOpen(false); trigger.current?.focus(); }
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);
  if (choices.length === 1 && selected) return <bdi>{selected.displayName}</bdi>;
  return <span className="guardian-child-menu" ref={wrapper} onBlur={event => {
    if (event.relatedTarget && !wrapper.current?.contains(event.relatedTarget)) setOpen(false);
  }}>
    <button ref={trigger} type="button" disabled={!interactive} className="guardian-child-trigger" aria-expanded={open} aria-controls={open ? id : undefined}
      aria-label={selected ? label + ": " + selected.displayName : label} onClick={() => setOpen(value => !value)}>
      <bdi>{selected?.displayName ?? label}</bdi><span aria-hidden="true" className="guardian-child-chevron"/>
    </button>
    {open && <span ref={menu} className="guardian-child-options" id={id} role="group" aria-label={label}>
      {choices.map(choice => <button key={choice.id} type="button" className="guardian-child-choice" aria-pressed={choice.id === selected?.id}
        onClick={() => { setOpen(false); onSelect(choice.id); trigger.current?.focus(); }}>
        <bdi>{choice.displayName}</bdi><span aria-hidden="true">{choice.id === selected?.id ? "✓" : ""}</span>
      </button>)}
    </span>}
  </span>;
}

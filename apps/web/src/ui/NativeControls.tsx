"use client";

import {useEffect,useRef} from "react";
import type { ButtonHTMLAttributes, HTMLAttributes, InputHTMLAttributes, ReactNode, SelectHTMLAttributes, DialogHTMLAttributes, Ref, TextareaHTMLAttributes } from "react";
import { AccountIcon } from "./AccountIcon";
import { Icon } from "./Icon";

type NativeButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "secondary" | "destructive";
  busy?: boolean;
  busyLabel?: string;
};

/** Presentation only: callers own validation, decisions and pending operations. */
export function NativeButton({ variant = "secondary", disabled, busy = false, busyLabel, children, className, type = "button", ...props }: NativeButtonProps) {
  const visual = variant === "primary" ? "primary-button" : "plain-button";
  const touch=useRef<{id:number;x:number;y:number;button:HTMLButtonElement}|null>(null);
  function clearTouch(id?:number) {
    const current=touch.current;
    if(!current||(id!==undefined&&id!==current.id))return;
    current.button.removeAttribute("data-touch-pressed");
    touch.current=null;
  }
  useEffect(()=>{
    if(disabled||busy)clearTouch();
  },[disabled,busy]);
  return <>
    <button {...props} type={type} className={`${visual} native-button${className ? " " + className : ""}`}
      data-variant={variant} aria-busy={busy || undefined} disabled={disabled || busy}
      onPointerDown={event=>{
        props.onPointerDown?.(event);
        if(event.pointerType!=="touch"||event.currentTarget.disabled||event.defaultPrevented)return;
        if(!event.isPrimary){clearTouch();return;}
        clearTouch();
        touch.current={id:event.pointerId,x:event.clientX,y:event.clientY,button:event.currentTarget};
        event.currentTarget.setAttribute("data-touch-pressed","");
      }}
      onPointerMove={event=>{
        props.onPointerMove?.(event);
        const current=touch.current;
        if(current&&event.pointerId===current.id&&Math.hypot(event.clientX-current.x,event.clientY-current.y)>10)clearTouch(current.id);
      }}
      onPointerLeave={event=>{props.onPointerLeave?.(event);clearTouch(event.pointerId);}}
      onPointerUp={event=>{props.onPointerUp?.(event);clearTouch(event.pointerId);}}
      onPointerCancel={event=>{props.onPointerCancel?.(event);clearTouch(event.pointerId);}}
      onLostPointerCapture={event=>{props.onLostPointerCapture?.(event);clearTouch(event.pointerId);}}
      onBlur={event=>{props.onBlur?.(event);clearTouch();}}>
      {busyLabel && <span className="native-button-indicator" data-pending={busy || undefined} aria-hidden="true"/>}
      <span>{children}</span>
    </button>
    {busyLabel && <span className="native-button-status" role="status">{busy ? busyLabel : ""}</span>}
  </>;
}

export function NativeIconButton({ className, type = "button", ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { "aria-label": string }) {
  return <button {...props} type={type} className={`plain-button native-icon-button${className ? " " + className : ""}`} />;
}

export function NativeActionGroup({ className, related = false, ...props }: HTMLAttributes<HTMLDivElement> & { related?: boolean }) {
  return <div {...props} className={`editor-action-area native-action-group${className ? " " + className : ""}`}
    data-related={related || undefined} />;
}

export function NativeSurface({ className, variant = "group", ...props }: HTMLAttributes<HTMLDivElement> & { variant?: "group" | "content" | "metric" }) {
  return <div {...props} className={`native-surface${className ? " " + className : ""}`} data-surface={variant} />;
}

export function NativeAvatar({ name, locale, size = 40 }: { name?:string | null; locale:"ar"|"de"; size?:40|48|80 }) {
  const value=name?.trim()??"";
  const graphemes=typeof Intl.Segmenter==="function"
    ? Array.from(new Intl.Segmenter(locale,{granularity:"grapheme"}).segment(value),part=>part.segment)
    : value.match(/[^\p{M}]\p{M}*|\p{M}+/gu) ?? [];
  const initial=graphemes.find(part=>/^[\p{L}\p{N}]/u.test(part));
  return <span className="native-avatar" data-size={size} aria-hidden="true">
    {initial?<bdi>{initial}</bdi>:<AccountIcon name="user"/>}
  </span>;
}

export function NativeSearchField({ locale, label, value, onValueChange, clear, disabled, placeholder, maxLength }: {
  locale:"ar"|"de"; label:string; value:string; onValueChange:(value:string)=>void; clear?:()=>void;
  disabled?:boolean; placeholder?:string; maxLength?:number;
}) {
  const input=useRef<HTMLInputElement>(null);
  return <div className="native-search-field">
    <Icon name="search"/>
    <input ref={input} type="search" dir="auto" aria-label={label} value={value}
      placeholder={placeholder} disabled={disabled} maxLength={maxLength}
      onChange={event=>onValueChange(event.target.value)} />
    {value&&<NativeIconButton aria-label={locale==="ar"?"مسح البحث":"Suche leeren"} disabled={disabled}
      onMouseDown={event=>{if(document.activeElement===input.current)event.preventDefault();}}
      onClick={()=>{if(clear)clear();else onValueChange("");input.current?.focus({preventScroll:true});}}><Icon name="close"/></NativeIconButton>}
  </div>;
}

/** One native input handles clicks from the control and the entire wrapping label. */
export function NativeChoiceRow({ children, className, kind = "checkbox", ...props }:
  Omit<InputHTMLAttributes<HTMLInputElement>, "type" | "role" | "children"> & {
    children: ReactNode; className?: string; kind?: "checkbox" | "radio" | "switch";
  }) {
  return <label className={`native-choice-row${className ? " " + className : ""}`} data-choice={kind}>
    <input {...props} type={kind === "radio" ? "radio" : "checkbox"} role={kind === "switch" ? "switch" : undefined}/>
    <span>{children}</span>
  </label>;
}

export function NativeScopeSelect({ className, ...props }: SelectHTMLAttributes<HTMLSelectElement>) {
  return <select {...props} className={`native-scope-select${className ? " " + className : ""}`}/>;
}

export function NativeStepCaption({ label, current, total, title }: {
  label: string; current: number; total: number; title: string;
}) {
  return <p className="family-step-caption" role="status">{label} {current} / {total} · {title}</p>;
}

export function NativeMultiline({ className, rows = 3, ...props }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea {...props} className={`native-multiline${className ? " " + className : ""}`} rows={rows}/>;
}

/** The owner still controls showModal, dismissal, and side effects such as opening a file picker. */
export function NativeActionSheet({ dialogRef, className, ...props }: DialogHTMLAttributes<HTMLDialogElement> & {
  dialogRef: Ref<HTMLDialogElement>;
}) {
  return <dialog {...props} ref={dialogRef} className={`scope-sheet${className ? " " + className : ""}`}/>;
}

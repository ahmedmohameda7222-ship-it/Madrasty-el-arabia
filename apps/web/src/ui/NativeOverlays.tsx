"use client";

import { useEffect, useLayoutEffect, useRef, type DialogHTMLAttributes, type Ref, type RefObject } from "react";
import { gestureAxis, recentGestureSamples, sheetRelease, type GestureSample, type SheetDetent } from "./NativeMotion";

const sheetGestureVerified=process.env.NEXT_PUBLIC_MADRASTY_G6_COMPACT_NAV==="verified";
const sheetMotionVerified=process.env.NEXT_PUBLIC_MADRASTY_G3_MOTION==="verified";

/** Native top layer keeps background controls inert; wrap keyboard focus at the dialog edges. */
export function NativeOverlaySurface({ refTarget, className, ...props }:
  DialogHTMLAttributes<HTMLDialogElement> & { refTarget: Ref<HTMLDialogElement> }) {
  return <dialog {...props} ref={refTarget} className={`native-overlay${className ? " " + className : ""}`}
    onKeyDown={event=>{
      props.onKeyDown?.(event);
      const dialog=event.currentTarget;
      if(event.defaultPrevented||event.key!=="Tab"||event.altKey||event.ctrlKey||event.metaKey||
        !dialog.matches(":modal")||!(event.target instanceof Node)||!dialog.contains(event.target))return;
      const focusable=Array.from(dialog.querySelectorAll<HTMLElement>(
        'button, a[href], input:not([type="hidden"]), select, textarea, summary, audio[controls], video[controls], [tabindex], [contenteditable="true"]'
      )).filter(node=>node.closest("dialog")===dialog&&node.getClientRects().length>0&&
        !node.matches(":disabled")&&!node.closest("[inert], [hidden]")&&getComputedStyle(node).visibility==="visible"&&
        (!node.hasAttribute("tabindex")||node.tabIndex>=0));
      const first=focusable.at(0),last=focusable.at(-1),active=dialog.ownerDocument.activeElement;
      if(first&&last&&((event.shiftKey&&active===first)||(!event.shiftKey&&active===last))){
        event.preventDefault();
        (event.shiftKey?last:first).focus();
      }
    }}/>;
}

type NativeOverlayProps = Omit<DialogHTMLAttributes<HTMLDialogElement>, "open" | "onClose" | "onCancel"> & {
  open: boolean;
  onDismiss: () => void;
  trigger?: RefObject<HTMLElement | null>;
  focusSelected?: boolean;
  /** Optional consumer guard when a subsequent field error already owns focus. */
  shouldRestoreFocus?: () => boolean;
  /** Restore a meaningful heading if the original task action disappeared. */
  restoreFallback?: boolean;
  dismissOutside?: boolean;
  /** Opt-in by a bottom-anchored sheet; only user dismissals may animate. */
  animatePresence?: boolean;
  /** Opt-in only for an existing clean, dismissible sheet. All content is essential. */
  sheet?: { closeLabel?: string; blocked: boolean; scrollChoices?: boolean };
};

export function NativeOverlay({ open, onDismiss, trigger, focusSelected, shouldRestoreFocus, restoreFallback, dismissOutside, animatePresence, sheet, children, onClick, ...props }: NativeOverlayProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const presenceAnimation=useRef<Animation|undefined>(undefined);
  const presenceClosing=useRef(false);
  const sheetBlocked=useRef(false); sheetBlocked.current=!!sheet?.blocked;
  const dismiss=useRef(onDismiss); dismiss.current=onDismiss;
  const restoreFocus=useRef(shouldRestoreFocus); restoreFocus.current=shouldRestoreFocus;
  const sheetEnabled=!!sheet, scrollChoices=!!sheet?.scrollChoices;
  function canSlide(dialog:HTMLDialogElement){
    return animatePresence&&!!dialog.closest('.school-shell[data-platform="ios"]')&&
      typeof dialog.animate==="function"&&CSS.supports("translate","0 100%")&&
      !matchMedia("(prefers-reduced-motion: reduce)").matches;
  }
  function requestDismiss(){
    const dialog=ref.current;
    if(sheetBlocked.current||presenceClosing.current)return;
    if(!dialog?.open||!canSlide(dialog)){dismiss.current();return;}
    // Reverse from the currently painted position if the opening is interrupted.
    const from=getComputedStyle(dialog).translate;
    presenceAnimation.current?.cancel();
    presenceClosing.current=true;
    const motion=dialog.animate([{translate:from==="none"?"0 0":from},{translate:"0 100%"}],
      {duration:240,easing:"cubic-bezier(.4,0,1,1)",fill:"forwards"});
    presenceAnimation.current=motion;
    void motion.finished.then(()=>{
      if(presenceAnimation.current!==motion||!dialog.open)return;
      if(sheetBlocked.current){
        motion.cancel();presenceAnimation.current=undefined;presenceClosing.current=false;return;
      }
      dismiss.current();
    },()=>{ /* Controlled closure or unmount cancels obsolete motion. */ });
  }
  useLayoutEffect(() => {
    const dialog = ref.current;
    if (!open || !dialog) return;
    const origin = trigger?.current ?? (document.activeElement instanceof HTMLElement ? document.activeElement : null);
    if (!dialog.open) dialog.showModal();
    if (focusSelected) dialog.querySelector<HTMLElement>('[aria-pressed="true"], [aria-selected="true"]')?.focus({ preventScroll: true });
    if(canSlide(dialog)){
      presenceAnimation.current=dialog.animate([{translate:"0 100%"},{translate:"0 0"}],
        {duration:320,easing:"cubic-bezier(.16,1,.3,1)",fill:"backwards"});
    }
    return () => {
      // Scope/route changes and unmounts close synchronously. Do not retain
      // previous private content or delay a selected navigation action.
      presenceAnimation.current?.cancel();presenceAnimation.current=undefined;
      presenceClosing.current=false;
      if (dialog.open) dialog.close();
      requestAnimationFrame(() => {
        if(restoreFocus.current?.()===false)return;
        const modal=document.querySelector("dialog:modal");
        const visible=(node:HTMLElement)=>node.isConnected&&node.getClientRects().length>0&&
          getComputedStyle(node).visibility==="visible"&&!node.matches(":disabled")&&
          !node.closest("[inert],[hidden],[aria-hidden=true],dialog:not([open])")&&(!modal||modal.contains(node));
        if(origin&&visible(origin))origin.focus({ preventScroll: true });
        else if(sheetEnabled||restoreFallback){
          const fallback=Array.from((modal??document).querySelectorAll<HTMLElement>(modal?"h1,h2,[role=heading]":"main h1,.school-content h1")).find(visible);
          if(fallback){
            if(!fallback.hasAttribute("tabindex"))fallback.setAttribute("tabindex","-1");
            fallback.focus({ preventScroll: true });
          }
        }
      });
    };
  }, [open, trigger, focusSelected, sheetEnabled, restoreFallback, animatePresence]);
  // Measure the actual available viewport, not the layout viewport behind an IME.
  // Short essential content fits the medium cap; if it cannot fit, use expanded.
  useLayoutEffect(() => {
    const current=ref.current;
    if(!open||!sheetEnabled||!current)return;
    const dialog=current;
    const viewport=window.visualViewport;
    type Drag={id:number;x:number;y:number;height:number;axis?:ReturnType<typeof gestureAxis>;samples:GestureSample[];distance:number;detent:SheetDetent;fromHandle:boolean};
    let drag:Drag|undefined;
    let suppressClick=false, mediumAvailable=false, expandedDistinct=false, detentGap=0;
    let settled:SheetDetent|undefined, settleFrame:number|undefined;
    function show(detent:SheetDetent){dialog.dataset.sheetDetent=detent;}
    function reset(){
      if(settleFrame!==undefined){cancelAnimationFrame(settleFrame);settleFrame=undefined;}
      drag=undefined;
      dialog.removeAttribute("data-sheet-dragging");
      dialog.style.removeProperty("--sheet-drag-offset");
      if(settled)show(settled);
    }
    function settleSheet(next:SheetDetent){
      const fromTop=dialog.getBoundingClientRect().top;
      settled=next;
      reset();
      if(!sheetMotionVerified||matchMedia("(prefers-reduced-motion: reduce)").matches)return;
      dialog.setAttribute("data-sheet-dragging","");
      const offset=fromTop-dialog.getBoundingClientRect().top;
      if(Math.abs(offset)<1){dialog.removeAttribute("data-sheet-dragging");return;}
      dialog.style.setProperty("--sheet-drag-offset",`${offset}px`);
      // Resolve the compensated position before enabling the optional transform transition.
      dialog.getBoundingClientRect();
      settleFrame=requestAnimationFrame(()=>{
        settleFrame=undefined;
        dialog.removeAttribute("data-sheet-dragging");
        dialog.style.removeProperty("--sheet-drag-offset");
      });
    }
    function cancelDrag(){if(drag)reset();}
    function measure(){
      reset();
      dialog.style.setProperty("--sheet-viewport-height",`${viewport?.height??window.innerHeight}px`);
      dialog.style.setProperty("--sheet-viewport-bottom",`${Math.max(0,window.innerHeight-(viewport?.offsetTop??0)-(viewport?.height??window.innerHeight))}px`);
      const previousScroll=dialog.scrollTop;
      dialog.scrollTop=0;
      show("medium");
      const mediumHeight=dialog.getBoundingClientRect().height;
      const paddingEnd=Number.parseFloat(getComputedStyle(dialog).paddingBottom)||0;
      const viewportTop=dialog.getBoundingClientRect().top;
      const essentials=scrollChoices?dialog.querySelectorAll<HTMLElement>("[data-sheet-essential]"):[];
      const essentialsFit=essentials.length>0&&Array.from(essentials).every(node=>
        node.getBoundingClientRect().bottom-viewportTop+paddingEnd<=mediumHeight+1);
      mediumAvailable=dialog.scrollHeight<=dialog.clientHeight+1||essentialsFit;
      show("expanded");
      detentGap=Math.max(0,dialog.getBoundingClientRect().height-mediumHeight);
      expandedDistinct=detentGap>1;
      settled=mediumAvailable&&(settled!=="expanded"||!expandedDistinct)?"medium":"expanded";
      show(settled);
      dialog.scrollTop=previousScroll;
    }
    const blocked=()=>sheetBlocked.current||presenceClosing.current||!dialog.matches(":modal")||
      !!document.querySelector("dialog:modal dialog:modal")||!!(viewport&&viewport.scale!==1);
    function begin(id:number,x:number,y:number,time:number,target:EventTarget|null){
      reset();suppressClick=false;
      if(!sheetGestureVerified||blocked()||dialog.scrollTop > 1||!(target instanceof Element)||!settled)return;
      const handle=target.closest(".native-sheet-handle");
      // Do not steal input, selection, links or the normal scroll of long content.
      if(!handle&&target.closest("button,a,input,select,textarea,label,summary,[contenteditable],[role=button]"))return;
      drag={id,x,y,height:dialog.getBoundingClientRect().height,samples:[{x:y,time}],distance:0,detent:settled,fromHandle:!!handle};
    }
    function move(id:number,x:number,y:number,time:number,event:Event){
      if(!drag||drag.id!==id)return;
      if(blocked()||dialog.scrollTop > 1){reset();return;}
      const dy=y-drag.y;
      drag.axis??=gestureAxis(x-drag.x,dy);
      if(drag.axis==="horizontal"){suppressClick=true;reset();return;}
      const contentScrolls=dialog.scrollHeight>dialog.clientHeight+1;
      if(drag.axis==="vertical"&&dy<0&&drag.distance===0&&
        (drag.detent!=="medium"||!expandedDistinct||!drag.fromHandle&&contentScrolls)){
        if(drag.fromHandle)suppressClick=true;
        reset();return;
      }
      if(drag.axis!=="vertical")return;
      if(!event.cancelable){if(drag.fromHandle)suppressClick=true;reset();return;}
      event.preventDefault();
      drag.samples=recentGestureSamples(drag.samples,{x:y,time});
      drag.distance=Math.max(-detentGap,Math.min(drag.height,dy));
      suppressClick=true;
      dialog.setAttribute("data-sheet-dragging","");
      const expanding=drag.detent==="medium"&&drag.distance<0;
      show(expanding?"expanded":drag.detent);
      dialog.style.setProperty("--sheet-drag-offset",`${expanding?detentGap+drag.distance:Math.max(0,drag.distance)}px`);
    }
    function finish(id:number,y:number,time:number){
      if(!drag||drag.id!==id){reset();return;}
      const distance=y-drag.y;
      const samples=recentGestureSamples(drag.samples,{x:y,time});
      const next=drag.axis==="vertical"&&!blocked()&&dialog.scrollTop<=1?
        sheetRelease(drag.detent,distance,drag.height,samples,mediumAvailable,expandedDistinct):drag.detent;
      if(next==="dismiss"){reset();dismiss.current();}else settleSheet(next);
    }
    function keyboard(event:KeyboardEvent){
      if(blocked()||event.defaultPrevented||!(event.target instanceof Element)||!event.target.closest(".native-sheet-handle, [data-sheet-close]"))return;
      const next=event.key==="ArrowUp"&&settled==="medium"&&expandedDistinct?"expanded":
        event.key==="ArrowDown"&&settled==="expanded"&&mediumAvailable&&dialog.scrollTop<=1?"medium":undefined;
      if(next){event.preventDefault();settleSheet(next);}
    }
    function pointerDown(event:PointerEvent){
      if(!event.isPrimary){reset();return;}
      if(event.pointerType!=="touch")suppressClick=false;
      if(event.pointerType==="touch"||event.button!==0)return;
      if(!(event.target instanceof Element)||!event.target.closest(".native-sheet-handle"))return;
      begin(event.pointerId,event.clientX,event.clientY,event.timeStamp,event.target);
      if(drag)(event.target.closest(".native-sheet-handle") as HTMLElement).setPointerCapture(event.pointerId);
    }
    function pointerMove(event:PointerEvent){if(event.pointerType!=="touch")move(event.pointerId,event.clientX,event.clientY,event.timeStamp,event);}
    function pointerUp(event:PointerEvent){if(event.pointerType!=="touch")finish(event.pointerId,event.clientY,event.timeStamp);}
    function touchStart(event:TouchEvent){
      if(event.touches.length!==1){reset();return;}
      const touch=event.touches[0]!;
      begin(touch.identifier,touch.clientX,touch.clientY,event.timeStamp,event.target);
    }
    function touchMove(event:TouchEvent){
      if(event.touches.length!==1){reset();return;}
      const touch=event.touches[0]!;move(touch.identifier,touch.clientX,touch.clientY,event.timeStamp,event);
    }
    function touchEnd(event:TouchEvent){
      if(event.touches.length||!drag){reset();return;}
      const touch=Array.from(event.changedTouches).find(value=>value.identifier===drag?.id);
      if(touch)finish(touch.identifier,touch.clientY,event.timeStamp);else reset();
    }
    function cancelClick(event:MouseEvent){
      if(suppressClick&&event.detail!==0){event.preventDefault();event.stopPropagation();suppressClick=false;}
    }
    function scroll(){if(drag&&dialog.scrollTop > 1)reset();}
    measure();
    const observer=typeof ResizeObserver==="function"?new ResizeObserver(measure):null;
    Array.from(dialog.children).forEach(child=>observer?.observe(child));
    viewport?.addEventListener("resize", measure);
    viewport?.addEventListener("scroll", measure);
    window.addEventListener("resize", measure);
    window.addEventListener("blur", reset);
    dialog.addEventListener("pointerdown",pointerDown);
    dialog.addEventListener("pointermove",pointerMove);
    dialog.addEventListener("pointerup",pointerUp);
    dialog.addEventListener("pointercancel",reset);
    dialog.addEventListener("lostpointercapture",cancelDrag);
    dialog.addEventListener("touchstart",touchStart,{passive:true});
    dialog.addEventListener("touchmove",touchMove,{passive:false});
    dialog.addEventListener("touchend",touchEnd);
    dialog.addEventListener("touchcancel",reset);
    dialog.addEventListener("click",cancelClick,true);
    dialog.addEventListener("scroll",scroll,{passive:true});
    dialog.addEventListener("keydown",keyboard);
    return()=>{
      reset();observer?.disconnect();
      viewport?.removeEventListener("resize",measure);viewport?.removeEventListener("scroll",measure);
      window.removeEventListener("resize",measure);window.removeEventListener("blur",reset);
      dialog.removeEventListener("pointerdown",pointerDown);dialog.removeEventListener("pointermove",pointerMove);dialog.removeEventListener("pointerup",pointerUp);
      dialog.removeEventListener("pointercancel",reset);dialog.removeEventListener("lostpointercapture",cancelDrag);
      dialog.removeEventListener("touchstart",touchStart);dialog.removeEventListener("touchmove",touchMove);dialog.removeEventListener("touchend",touchEnd);dialog.removeEventListener("touchcancel",reset);
      dialog.removeEventListener("click",cancelClick,true);dialog.removeEventListener("scroll",scroll);dialog.removeEventListener("keydown",keyboard);
      dialog.style.removeProperty("--sheet-viewport-height");dialog.style.removeProperty("--sheet-viewport-bottom");
      delete dialog.dataset.sheetDetent;
    };
  },[open,sheetEnabled,scrollChoices,sheet?.blocked]);
  return <NativeOverlaySurface {...props} refTarget={ref}
    data-native-sheet={sheetEnabled||undefined}
    data-sheet-gesture={sheetEnabled&&sheetGestureVerified||undefined}
    data-sheet-motion={sheetEnabled&&sheetMotionVerified||undefined}
    onCancel={event => { event.preventDefault(); requestDismiss(); }}
    onClickCapture={event=>{
      props.onClickCapture?.(event);
      if(event.defaultPrevented||!animatePresence)return;
      const isClose=event.target instanceof Element&&!!event.target.closest('button[data-sheet-close]');
      if(presenceClosing.current||isClose&&canSlide(event.currentTarget)){
        event.preventDefault();event.stopPropagation();
        if(isClose)requestDismiss();
      }
    }}
    onClick={event => {
      onClick?.(event);
      if (!dismissOutside || sheet?.blocked || event.defaultPrevented || event.target !== event.currentTarget) return;
      const { left, right, top, bottom } = event.currentTarget.getBoundingClientRect();
      if (event.clientX < left || event.clientX > right || event.clientY < top || event.clientY > bottom) requestDismiss();
    }}>
    {sheet&&(sheet.closeLabel?<button type="button" className="native-sheet-handle" aria-label={sheet.closeLabel} aria-keyshortcuts="ArrowUp ArrowDown" disabled={sheet.blocked} onClick={requestDismiss}><span aria-hidden="true"/></button>:
      <span aria-hidden="true" className="native-sheet-handle"><span/></span>)}
    {children}
  </NativeOverlaySurface>;
}

export function useAnchoredOverlay({ open, container, opener, onDismiss }: {
  open: boolean;
  container: RefObject<HTMLElement | null>;
  opener: RefObject<HTMLElement | null>;
  onDismiss: () => void;
}) {
  const close = useRef(onDismiss);
  useLayoutEffect(() => { close.current = onDismiss; }, [onDismiss]);
  useEffect(() => {
    if (!open) return;
    const surface = container.current;
    const selected = surface?.querySelector<HTMLElement>('[aria-pressed="true"], [aria-selected="true"]');
    (selected ?? surface?.querySelector<HTMLElement>("button"))?.focus({ preventScroll: true });
    function outside(event: PointerEvent) {
      if (!(event.target instanceof Node)) return;
      if (!container.current?.contains(event.target) && !opener.current?.contains(event.target)) close.current();
    }
    function escape(event: KeyboardEvent) {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      const active = document.activeElement;
      if (active !== opener.current && !container.current?.contains(active)) return;
      const modal = document.querySelector("dialog:modal");
      if (modal && !modal.contains(opener.current)) return;
      event.preventDefault();
      close.current();
      opener.current?.focus({ preventScroll: true });
    }
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [open, container, opener]);
}

export function NativeAnchoredMenu({ open, opener, onDismiss, label, children }: {
  open: boolean; opener: RefObject<HTMLElement | null>; onDismiss: () => void; label: string;
  children: import("react").ReactNode;
}) {
  const panel = useRef<HTMLDivElement>(null);
  useAnchoredOverlay({ open, container: panel, opener, onDismiss });
  useLayoutEffect(() => {
    const menu = panel.current;
    const origin = opener.current;
    if (!open || !menu || !origin) return;
    if (typeof menu.showPopover === "function") {
      menu.setAttribute("popover", "manual");
      menu.showPopover();
    }
    const viewport = window.visualViewport;
    function place() {
      if (!menu || !origin) return;
      const bounds = origin.getBoundingClientRect();
      const left = (viewport?.offsetLeft ?? 0) + 10;
      const top = (viewport?.offsetTop ?? 0) + 10;
      const right = left + (viewport?.width ?? window.innerWidth) - 20;
      const bottom = top + (viewport?.height ?? window.innerHeight) - 20;
      const width = Math.min(280, Math.max(0, right - left));
      const rtl = getComputedStyle(origin).direction === "rtl";
      menu.style.width = width + "px";
      const availableBelow = Math.max(0, bottom - bounds.bottom - 6);
      const availableAbove = Math.max(0, bounds.top - top - 6);
      const below = menu.scrollHeight <= availableBelow || availableBelow >= availableAbove;
      menu.style.maxHeight = (below ? availableBelow : availableAbove) + "px";
      menu.style.left = Math.max(left, Math.min(rtl ? bounds.left : bounds.right - width, right - width)) + "px";
      menu.style.top = (below ? Math.max(top, bounds.bottom + 6) : Math.max(top, bounds.top - menu.offsetHeight - 6)) + "px";
      menu.style.visibility = "visible";
    }
    place();
    const observer = typeof ResizeObserver === "function" ? new ResizeObserver(place) : null;
    observer?.observe(menu);
    viewport?.addEventListener("resize", place);
    viewport?.addEventListener("scroll", place);
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      observer?.disconnect();
      viewport?.removeEventListener("resize", place);
      viewport?.removeEventListener("scroll", place);
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
      if (typeof menu.hidePopover === "function" && menu.matches(":popover-open")) menu.hidePopover();
    };
  }, [open, opener]);
  return open ? <div ref={panel} className="native-anchored-menu" role="group" aria-label={label}>{children}</div> : null;
}

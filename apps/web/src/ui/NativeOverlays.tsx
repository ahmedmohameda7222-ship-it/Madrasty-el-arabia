"use client";

import { useEffect, useLayoutEffect, useRef, type DialogHTMLAttributes, type Ref, type RefObject } from "react";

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
  dismissOutside?: boolean;
};

export function NativeOverlay({ open, onDismiss, trigger, focusSelected, dismissOutside, children, onClick, ...props }: NativeOverlayProps) {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const dialog = ref.current;
    if (!open || !dialog) return;
    const origin = trigger?.current ?? (document.activeElement instanceof HTMLElement ? document.activeElement : null);
    if (!dialog.open) dialog.showModal();
    if (focusSelected) dialog.querySelector<HTMLElement>('[aria-pressed="true"], [aria-selected="true"]')?.focus({ preventScroll: true });
    return () => {
      if (dialog.open) dialog.close();
      requestAnimationFrame(() => {
        if (origin?.isConnected && !origin.closest("dialog:not([open])") &&
            (!document.querySelector("dialog:modal") || origin.closest("dialog:modal"))) {
          origin.focus({ preventScroll: true });
        }
      });
    };
  }, [open, trigger, focusSelected]);
  return <NativeOverlaySurface {...props} refTarget={ref}
    onCancel={event => { event.preventDefault(); onDismiss(); }}
    onClick={event => {
      onClick?.(event);
      if (!dismissOutside || event.defaultPrevented || event.target !== event.currentTarget) return;
      const { left, right, top, bottom } = event.currentTarget.getBoundingClientRect();
      if (event.clientX < left || event.clientX > right || event.clientY < top || event.clientY > bottom) onDismiss();
    }}>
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

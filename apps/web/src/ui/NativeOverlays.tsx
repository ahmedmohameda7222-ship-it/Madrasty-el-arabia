"use client";

import { useEffect, useLayoutEffect, useRef, type DialogHTMLAttributes, type Ref, type RefObject } from "react";

/** Native top layer keeps background controls inert and owns Tab and Escape order. */
export function NativeOverlaySurface({ refTarget, className, ...props }:
  DialogHTMLAttributes<HTMLDialogElement> & { refTarget: Ref<HTMLDialogElement> }) {
  return <dialog {...props} ref={refTarget} className={`native-overlay${className ? " " + className : ""}`}/>;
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

"use client";

import type { ButtonHTMLAttributes, HTMLAttributes } from "react";
import { AccountIcon } from "./AccountIcon";

type NativeButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "secondary" | "destructive";
  busy?: boolean;
  busyLabel?: string;
};

/** Presentation only: callers own validation, decisions and pending operations. */
export function NativeButton({ variant = "secondary", disabled, busy = false, busyLabel, children, className, type = "button", ...props }: NativeButtonProps) {
  const visual = variant === "primary" ? "primary-button" : "plain-button";
  return <>
    <button {...props} type={type} className={`${visual} native-button${className ? " " + className : ""}`}
      data-variant={variant} aria-busy={busy || undefined} disabled={disabled || busy}>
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
    : Array.from(value);
  const initial=graphemes.find(part=>/^[\p{L}\p{N}]/u.test(part));
  return <span className="native-avatar" data-size={size} aria-hidden="true">
    {initial?<bdi>{initial}</bdi>:<AccountIcon name="user"/>}
  </span>;
}

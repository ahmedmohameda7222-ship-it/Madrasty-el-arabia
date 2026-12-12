import type { CSSProperties } from "react";

// Mirrors the frozen D09 targets. Functional progress and state changes do not wait for motion.
export const nativeMotion = {
  pressIn: 90,
  pressOut: 140,
  pressScale: .98,
  selection: 180,
  disclosure: 240,
  push: 320,
  pop: 280,
  sheetOpen: 320,
  sheetClose: 240,
  settle: 250,
  nearEndpoint: 180,
  safeFade: 150,
  standard: "cubic-bezier(.2,0,0,1)",
} as const;

export const nativeMotionVars = {
  "--native-press-in": nativeMotion.pressIn + "ms",
  "--native-press-out": nativeMotion.pressOut + "ms",
  "--native-press-scale": nativeMotion.pressScale,
  "--native-ease-standard": nativeMotion.standard,
} as CSSProperties;

export function titleCollapseProgress(offset: number, reduced: boolean) {
  const progress = Math.max(0, Math.min(1, offset / 52));
  return reduced ? Number(progress >= 1) : progress;
}

export function compactPillStep(previous: { top: number; down: number; up: number; compact: boolean }, top: number) {
  const offset = Math.max(0, top);
  if (offset === 0) return { top: 0, down: 0, up: 0, compact: false };
  if (offset === previous.top) return previous;
  if (offset > previous.top) {
    const down = previous.down + Math.max(0, offset - Math.max(previous.top, 96));
    return { top: offset, down, up: 0, compact: previous.compact || down >= 48 };
  }
  const up = previous.up + previous.top - offset;
  return { top: offset, down: 0, up, compact: previous.compact && up < 20 };
}

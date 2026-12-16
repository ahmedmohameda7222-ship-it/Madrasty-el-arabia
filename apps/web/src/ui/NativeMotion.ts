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


/** Optional motion is enabled only on a build that has passed the G3 motion checks. */
const motionVerified = process.env.NEXT_PUBLIC_MADRASTY_G3_MOTION === "verified";

export function playReadyDashboard(root: HTMLElement): () => void {
  if (!motionVerified || window.matchMedia("(prefers-reduced-motion: reduce)").matches ||
      typeof root.animate !== "function") return () => {};
  const frame = root.closest(".school-content")?.getBoundingClientRect();
  const top = frame?.top ?? 0;
  const bottom = frame?.bottom ?? window.innerHeight;
  const sections = Array.from(root.querySelectorAll<HTMLElement>(":scope > [data-ready-section]")).filter(section => {
    const bounds = section.getBoundingClientRect();
    return bounds.height > 0 && bounds.bottom > top && bounds.top < bottom;
  }).slice(0, 4);
  const animations = sections.map((section, index) => section.animate(
    [{ transform: "translateY(4px)" }, { transform: "none" }],
    { delay: index * 30, duration: 220, easing: nativeMotion.standard },
  ));
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
  const stop = () => animations.forEach(animation => animation.cancel());
  reduced.addEventListener("change", stop);
  return () => { reduced.removeEventListener("change", stop); stop(); };
}

export function gestureAxis(dx: number, dy: number): "horizontal" | "vertical" | undefined {
  const x = Math.abs(dx), y = Math.abs(dy);
  if (x >= 10 && x >= 1.5 * y) return "horizontal";
  if (y >= 10 && y >= 1.5 * x) return "vertical";
}

export function pullProgress(raw: number) {
  return Math.min(120, Math.max(0, raw) * .5);
}

export type GestureSample = { x: number; time: number };

export function recentGestureSamples(previous: GestureSample[], sample: GestureSample) {
  return [...previous.filter(point => sample.time - point.time <= 80 && point.time < sample.time), sample];
}

export function releaseHorizontal(delta: number, samples: GestureSample[], target: number, minimumFling: number) {
  if (Math.abs(delta) >= target) return true;
  const first = samples[0], last = samples[samples.length - 1];
  if (!first || !last || first === last || Math.abs(delta) < minimumFling) return false;
  const elapsed = last.time - first.time;
  if (!Number.isFinite(elapsed) || elapsed <= 0 || elapsed > 80) return false;
  const velocity = (last.x - first.x) * 1000 / elapsed;
  return Math.sign(velocity) === Math.sign(delta) && Math.abs(velocity) >= 800;
}

export function inboxReveal(delta: number, width: number) {
  const trailing = Math.max(0, delta);
  return Math.min(width, trailing) + Math.min(24, Math.max(0, trailing - width) * .2);
}

export type SheetDetent = "medium" | "expanded";

/** Uses existing CR-04 measured release thresholds; never skips a reachable detent. */
export function sheetRelease(current: SheetDetent, delta: number, height: number, samples: GestureSample[],
  mediumAvailable: boolean, expandedDistinct: boolean): SheetDetent | "dismiss" {
  if (height <= 0 || !delta || !releaseHorizontal(delta, samples, height * .25, 10)) return current;
  if (delta < 0) return current === "medium" && expandedDistinct ? "expanded" : current;
  return current === "expanded" && mediumAvailable ? "medium" : "dismiss";
}

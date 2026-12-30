/** W02 — the school's verified day supplies same-day, ordered civil minutes.
 * Start is inclusive; end is exclusive. Never choose between simultaneous
 * assignments silently. All available choices are returned to the caller. */
export function prioritizeHomeLessons<T extends {start:number;end:number}>(lessons:readonly T[],minute:number):{kind:"current"|"next"|"none";lessons:readonly T[]}{
  const current=lessons.filter(lesson=>lesson.start<=minute&&minute<lesson.end);
  if(current.length)return {kind:"current",lessons:current};
  const future=lessons.filter(lesson=>lesson.start>minute);
  if(!future.length)return {kind:"none",lessons:[]};
  const nextStart=Math.min(...future.map(lesson=>lesson.start));
  return {kind:"next",lessons:future.filter(lesson=>lesson.start===nextStart)};
}

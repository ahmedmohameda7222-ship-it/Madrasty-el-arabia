type HistoryNavigation = Event & {
  navigationType?: string;
  destination?: { sameDocument?: boolean };
};

/** Block only cancelable same-document history traversals during an existing protected task.
 * Browsers without the Navigation API retain the caller's link and native unload safeguards.
 * This never inserts or replays history entries. */
export function guardHistoryExit(navigation: EventTarget | undefined, blocked: () => void) {
  function navigate(event: Event) {
    const move=event as HistoryNavigation;
    if(move.cancelable&&move.navigationType==="traverse"&&move.destination?.sameDocument===true){
      move.preventDefault();
      blocked();
    }
  }
  navigation?.addEventListener("navigate",navigate);
  return ()=>navigation?.removeEventListener("navigate",navigate);
}

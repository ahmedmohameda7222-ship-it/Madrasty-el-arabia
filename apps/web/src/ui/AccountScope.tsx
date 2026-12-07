"use client";

import { createContext, useContext, useEffect, useMemo, useCallback, useState, type ReactNode } from "react";
import { chatDrafts } from "@/features/comms/chat-drafts";
import { activateAttendanceDrafts } from "@/features/attendance/draft-store";
import type { Locale, Persona } from "@madrasty/contracts";

export type AccountPartition = Readonly<{
  accountId: string;
  sessionId: string;
  persona: Persona;
  expiresAt?: string;
}>;

export type ScopeChoice = Readonly<{ id: string; label: string; detail?: string }>;

const Scope = createContext<AccountPartition | null>(null);
const GuardianSelection = createContext<{ ready: boolean; childId?: string; rememberChild: (id?: string) => void } | null>(null);

export function AccountScope({ actor, locale, children }: { actor: AccountPartition; locale:Locale; children: ReactNode }) {
  // A language-only server render sends a fresh object, not a new account.
  const {accountId,sessionId,persona,expiresAt}=actor;
  const stable=useMemo(()=>({accountId,sessionId,persona,expiresAt}),[accountId,sessionId,persona,expiresAt]);
  useEffect(()=>{void activateAttendanceDrafts(stable,locale);},[stable,locale]);
  useEffect(()=>{
    const bind=()=>chatDrafts.activate(stable),clear=()=>chatDrafts.clear();
    bind();window.addEventListener("pagehide",clear);window.addEventListener("pageshow",bind);
    return ()=>{window.removeEventListener("pagehide",clear);window.removeEventListener("pageshow",bind);};
  },[stable.accountId,stable.sessionId,stable.persona]);
  const partition = JSON.stringify([accountId, sessionId, persona]);
  const storageKey = "madrasty:guardian-child:" + partition;
  const [selection, setSelection] = useState<{ partition: string; childId?: string }>();
  useEffect(() => {
    let childId: string | undefined;
    if (persona === "guardian") {
      try { childId = window.sessionStorage.getItem(storageKey) ?? undefined; } catch { /* storage unavailable */ }
    }
    setSelection({ partition, childId });
  }, [partition, persona, storageKey]);
  const rememberChild = useCallback((childId?: string) => {
    if (persona !== "guardian") return;
    setSelection({ partition, childId });
    try {
      if (childId) window.sessionStorage.setItem(storageKey, childId);
      else window.sessionStorage.removeItem(storageKey);
    } catch { /* selection still works in memory */ }
  }, [partition, persona, storageKey]);
  const current = useMemo(() => ({
    ready: selection?.partition === partition,
    childId: selection?.partition === partition ? selection?.childId : undefined,
    rememberChild,
  }), [selection, partition, rememberChild]);
  return (
    <Scope.Provider key={partition} value={stable}>
      <GuardianSelection.Provider value={current}>{children}</GuardianSelection.Provider>
    </Scope.Provider>
  );
}

export function useAccountScope() {
  const actor = useContext(Scope);
  if (!actor) throw new Error("Protected controls require an account partition");
  return actor;
}

// Callers must validate the remembered ID against their authorized child list before rendering or requesting details.
export function useGuardianSelection() {
  const selection = useContext(GuardianSelection);
  if (!selection) throw new Error("Guardian selection requires an account partition");
  return selection;
}

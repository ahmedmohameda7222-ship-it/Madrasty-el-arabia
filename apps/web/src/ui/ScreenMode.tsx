"use client";

import {createContext, useContext, useLayoutEffect, useState, type ReactNode} from "react";

type Mode = "root" | "browse" | "account" | "task" | "thread" | "media" | "offline" | "public";
const ScreenMode = createContext<Mode>("browse");
const RegisterTask = createContext<((delta:number)=>void) | null>(null);

export function ScreenModeProvider({mode,children}:{mode:Mode;children:ReactNode}) {
  const [tasks,setTasks] = useState(0);
  const [register] = useState(() => (delta:number) => setTasks(count => count + delta));
  return <RegisterTask.Provider value={register}>
    <ScreenMode.Provider value={tasks && (mode==="root" || mode==="browse" || mode==="account") ? "task" : mode}>{children}</ScreenMode.Provider>
  </RegisterTask.Provider>;
}

// Register only mounted editors. Disposing one must not reveal tabs under another.
export function ActiveTask() {
  const register = useContext(RegisterTask);
  useLayoutEffect(() => {
    if (!register) return;
    register(1);
    return () => register(-1);
  },[register]);
  return null;
}

export function useScreenMode() {
  return useContext(ScreenMode);
}

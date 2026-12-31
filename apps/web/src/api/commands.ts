"use client";

import { useRef } from "react";
import type { Persona } from "@madrasty/contracts";
import type { ZodType } from "zod";
import { ApiResponseError, requestApi } from "./client";
import { webHeaders } from "@/features/identity/SessionControls";

// A timeout or rate-limit response does not prove that the server rejected the write.
function isDefiniteCommandFailure(error: unknown): boolean {
  return error instanceof ApiResponseError && error.status < 500 && error.status !== 408 && error.status !== 429;
}

export function useSchoolCommand(persona: Persona) {
  const attempted = useRef(new Map<string, { body: string; key: string }>());
  return async <T>(path: `/${string}`, method: "POST" | "PATCH" | "PUT" | "DELETE", input: unknown, output: ZodType<T>, explicitKey?: string) => {
    const body = JSON.stringify(input);
    const operation = `${persona}:${method}:${path}`;
    const previous = attempted.current.get(operation);
    // Document issuance owns its attempt key per selected file; matching MIME
    // and byte count alone cannot identify the same user-selected document.
    const key = explicitKey ?? (previous?.body === body ? previous.key : crypto.randomUUID());
    if (explicitKey === undefined) attempted.current.set(operation, { body, key });
    try {
      const { data } = await requestApi(path, output, {
        method, body, headers: { ...webHeaders(persona), "Idempotency-Key": key },
      });
      if (explicitKey === undefined) attempted.current.delete(operation);
      return data;
    } catch (error) {
      if (explicitKey === undefined && isDefiniteCommandFailure(error)) attempted.current.delete(operation);
      throw error;
    }
  };
}

export function useAdminCommand() {
  return useSchoolCommand("admin");
}

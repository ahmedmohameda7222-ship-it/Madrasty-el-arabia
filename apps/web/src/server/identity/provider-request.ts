import "server-only";
import { ApiError } from "@/server/http";

export async function providerRequest(path: string, access: string, options = {} as RequestInit): Promise<unknown> {
  const origin = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_PUBLISHABLE_KEY;
  if (!origin || !key) throw new ApiError("unavailable");
  let response: Response;
  try {
    response = await fetch(new URL(`/auth/v1${path}`, origin), {
      ...options, signal: AbortSignal.timeout(8_000),
      headers: { apikey: key, Authorization: `Bearer ${access}`, "Content-Type": "application/json" },
      cache: "no-store",
    });
  } catch {
    throw new ApiError("unavailable");
  }
  if (!response.ok) {
    if (response.status === 429) throw new ApiError("throttled");
    if (response.status >= 500) throw new ApiError("unavailable");
    if (response.status === 401) throw new ApiError("unauthenticated");
    throw new ApiError("validation");
  }
  return response.json();
}

import { TIMER, type Caller } from "./auth";

export type View = "me" | "solves" | "stats" | "sotd";

/**
 * One of the timer's personal views (/api/mcp/{view}: the timer's
 * src/server/mine.ts) for the signed-in caller, with their access token.
 * Values left undefined are left out.
 */
export async function fetchMine(view: View, caller: Caller, params: Record<string, string | number | boolean | undefined> = {}): Promise<unknown> {
  const url = new URL(`/api/mcp/${view}`, TIMER);
  for (const [key, value] of Object.entries(params)) if (value !== undefined) url.searchParams.set(key, String(value));
  const response = await fetch(url, {
    headers: { authorization: `Bearer ${caller.token}` },
    cache: "no-store",
    signal: AbortSignal.timeout(25_000),
  });
  if (!response.ok) {
    const body: unknown = await response.json().catch(() => null);
    const error = body && typeof body === "object" && "error" in body && typeof body.error === "string" ? body.error : null;
    throw new Error(error ?? `The timer answered ${response.status}`);
  }
  return response.json();
}

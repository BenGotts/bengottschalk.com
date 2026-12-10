import { TIMER_URL } from "@bengottschalk/content/site";
import { z } from "zod";

// The timer's /api/sotd answer (apps/timer/src/server/sotd.ts). Each solve is
// passed on as the timer sends it, so new fields reach Claude with no change here.
const SotdSchema = z.object({
  date: z.string(),
  timeZone: z.string().nullable(),
  solves: z.array(z.record(z.string(), z.unknown())),
  latestDate: z.string().nullable(),
});

/** Ben's Solve of the Day from the timer: for `date` (default today in his time zone), and one event if given. */
export async function getSolveOfTheDay({ date, event }: { date?: string; event?: string }) {
  const url = new URL("/api/sotd", TIMER_URL);
  if (date) url.searchParams.set("date", date);
  if (event) url.searchParams.set("event", event);
  const response = await fetch(url, { next: { revalidate: 60 }, signal: AbortSignal.timeout(15_000) });
  if (!response.ok) throw new Error(`The timer answered ${response.status}`);
  return SotdSchema.parse(await response.json());
}

// Small pieces the practice view is built from: stat tiles, a column chart
// in the look of the session summary's histogram, and how durations read.

/** A length of practice: `2 h 05 min`, `45 min`, `40 s`. */
export function formatDuration(ms: number): string {
  const minutes = Math.round(ms / 60_000);
  if (minutes === 0) return ms > 0 ? `${Math.max(1, Math.round(ms / 1000))} s` : "0 min";
  if (minutes < 60) return `${minutes} min`;
  return `${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, "0")} min`;
}

/** A share as a whole percentage: `42%`. */
export const formatPercent = (share: number | null): string => (share === null ? "–" : `${Math.round(share * 100)}%`);

/** `Mon 2 Nov`, from `YYYY-MM-DD`. */
export function formatShortDay(date: string, { weekday = true }: { weekday?: boolean } = {}): string {
  const [y, m, d] = date.split("-").map(Number);
  return new Intl.DateTimeFormat(undefined, { weekday: weekday ? "short" : undefined, day: "numeric", month: "short" }).format(new Date(y, m - 1, d));
}

export function Tile({ label, value, detail }: { label: string; value: string; detail?: React.ReactNode }) {
  return (
    <div className="rounded-box bg-base-200 p-2">
      <span className="block text-xs text-muted">{label}</span>
      <span className="timer-digits block text-lg">{value}</span>
      {detail && <span className="block text-xs text-muted">{detail}</span>}
    </div>
  );
}

/** A change between two periods as text, like `+4 pts` or `−0.12`, with whether it's an improvement. */
export function Change({ text, better }: { text: string | null; better: boolean | null }) {
  if (text === null) return null;
  return <span className={better === null ? "" : better ? "text-success" : "text-warning"}>{text}</span>;
}

export interface Column {
  key: string;
  /** The bar's height, from 0 (null: no data, an empty slot). */
  value: number | null;
  /** Under the bar, for some columns (they get crowded). */
  label?: string;
  /** Shown on hover and read out. */
  title: string;
}

/**
 * Bars from a zero baseline, one series in the primary color. `max` fixes the
 * top of the scale (1 for shares); otherwise it's the tallest bar. A dashed
 * line can mark a reference value (a target hit rate, say).
 */
export function ColumnChart({ columns, max, reference, label, height = "h-28" }: { columns: readonly Column[]; max?: number; reference?: number; label: string; height?: string }) {
  const top = max ?? Math.max(0, ...columns.map((c) => c.value ?? 0));
  const scale = (v: number) => (top > 0 ? Math.min(1, v / top) * 100 : 0);
  return (
    <figure aria-label={label}>
      <div className={`relative flex ${height} items-end gap-0.5 border-b border-base-300`}>
        {reference !== undefined && top > 0 && (
          <div className="pointer-events-none absolute inset-x-0 border-t border-dashed border-base-content/30" style={{ bottom: `${scale(reference)}%` }} aria-hidden />
        )}
        {columns.map((c) => (
          <div key={c.key} className="group flex h-full min-w-0 flex-1 items-end" title={c.title}>
            <span className="sr-only">{c.title}</span>
            {c.value !== null && (
              <span className="block w-full rounded-t-sm bg-primary group-hover:opacity-80" style={{ height: `${Math.max(c.value > 0 ? 2 : 0, scale(c.value))}%` }} aria-hidden />
            )}
          </div>
        ))}
      </div>
      <div className="mt-1 flex gap-0.5" aria-hidden>
        {columns.map((c) => (
          <span key={c.key} className="min-w-0 flex-1 overflow-visible text-center text-[0.65rem] whitespace-nowrap text-muted">{c.label ?? ""}</span>
        ))}
      </div>
    </figure>
  );
}

"use client";

import { useMemo, useState } from "react";
import { timerEvent } from "@bengottschalk/timer-core/events";
import { consistency, consistencyByPeriod, suggestTarget, warmUpEffect, WARM_UP_SOLVES, type PeriodKind, type PracticeSolve, type Sitting } from "@bengottschalk/timer-core/practice";
import { solveValue } from "@bengottschalk/timer-core/solve";
import { parseTime, type Precision } from "@bengottschalk/timer-core/time";
import { formatMean, formatValue } from "@/lib/format";
import { Change, ColumnChart, formatPercent, formatShortDay, Tile } from "./parts";

interface Props {
  eventId: string;
  /** The event's solves in the range shown, oldest first. */
  solves: PracticeSolve[];
  /** Its solves in the range just before, for what changed. */
  previous: PracticeSolve[];
  /** Every event's sittings in the range (warm-up looks at the event's solves in each). */
  sittings: Sitting<PracticeSolve>[];
  /** The target the person set for the event, or null to use a suggested one. */
  target: number | null;
  onTargetChange: (target: number | null) => void;
  precision: Precision;
}

/**
 * One event's practice: how consistent the times are, how often they hit the
 * event's target (by day or week), and the warm-up effect.
 */
export default function EventPractice({ eventId, solves, previous, sittings, target, onTargetChange, precision }: Props) {
  const event = timerEvent(eventId);
  const moves = event.kind === "fewest-moves";
  const [period, setPeriod] = useState<PeriodKind>("week");
  const values = useMemo(() => solves.map(solveValue), [solves]);
  const suggested = useMemo(() => suggestTarget(values, moves ? "moves" : "ms"), [values, moves]);
  const goal = target ?? suggested;
  const now = useMemo(() => consistency(values, goal), [values, goal]);
  const before = useMemo(() => consistency(previous.map(solveValue), goal), [previous, goal]);
  const byPeriod = useMemo(() => consistencyByPeriod(solves, period, { target: goal }), [solves, period, goal]);
  const byWeek = useMemo(() => consistencyByPeriod(solves, "week", { target: goal }), [solves, goal]);
  const warmUp = useMemo(() => warmUpEffect(sittings, eventId), [sittings, eventId]);

  const single = (v: number | null) => formatValue(eventId, v, precision);
  const mean = (v: number | null) => formatMean(eventId, v, precision);
  const signed = (v: number) => `${v > 0 ? "+" : v < 0 ? "−" : "±"}${mean(Math.abs(v))}`;

  if (event.kind === "multi-blind") {
    return <p className="text-sm text-muted">Multi-Blind is scored in points, so it has no times to compare here; its practice shows in the log above.</p>;
  }
  if (solves.length === 0) return <p className="text-sm text-muted">No {event.name} solves in this range.</p>;

  const hitChange = now.hitRate !== null && before.hitRate !== null ? Math.round((now.hitRate - before.hitRate) * 100) : null;
  const sdChange = now.sd !== null && before.sd !== null ? now.sd - before.sd : null;
  const labelEvery = Math.ceil(byPeriod.length / 6);
  const weekLabel = (p: string) => (period === "week" ? `Week of ${formatShortDay(p, { weekday: false })}` : formatShortDay(p));

  return (
    <div className="space-y-5">
      <TargetField key={`${eventId}-${target ?? "none"}`} moves={moves} target={target} suggested={suggested} precision={precision} format={single} onChange={onTargetChange} />

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Tile
          label={`Under ${single(goal)}`}
          value={formatPercent(now.hitRate)}
          detail={<>{now.hits ?? 0}/{now.count}{hitChange !== null && <> · <Change text={`${hitChange >= 0 ? "+" : "−"}${Math.abs(hitChange)} pts`} better={hitChange === 0 ? null : hitChange > 0} /></>}</>}
        />
        <Tile
          label="Spread (σ)"
          value={mean(now.sd)}
          detail={sdChange !== null ? <Change text={signed(sdChange)} better={sdChange === 0 ? null : sdChange < 0} /> : undefined}
        />
        <Tile label="Spread ÷ mean" value={now.cv === null ? "–" : `${(now.cv * 100).toFixed(1)}%`} detail={before.cv === null ? undefined : `was ${(before.cv * 100).toFixed(1)}%`} />
        <Tile label="Mean" value={mean(now.mean)} detail={now.dnfs > 0 ? `${now.dnfs} DNF (${formatPercent(now.dnfs / now.count)})` : "no DNFs"} />
      </div>
      <p className="-mt-3 text-xs text-muted">Changes are against the same length of time before this range.</p>

      <section aria-labelledby="hits-heading">
        <div className="mb-2 flex items-center justify-between gap-2">
          <h3 id="hits-heading" className="text-sm font-medium">How often you hit {single(goal)}</h3>
          <div role="tablist" className="tabs tabs-box tabs-xs">
            {(["day", "week"] as const).map((p) => (
              <button key={p} type="button" role="tab" aria-selected={period === p} className={`tab ${period === p ? "tab-active" : ""}`} onClick={() => setPeriod(p)}>By {p}</button>
            ))}
          </div>
        </div>
        <ColumnChart
          label={`Share of solves under the target, by ${period}`}
          max={1}
          reference={0.5}
          columns={byPeriod.map((p, i) => ({
            key: p.period,
            value: p.hitRate,
            label: i % labelEvery === 0 ? formatShortDay(p.period, { weekday: false }) : "",
            title: `${weekLabel(p.period)}: ${formatPercent(p.hitRate)} under ${single(goal)} (${p.hits}/${p.count})`,
          }))}
        />
        <p className="mt-1 text-xs text-muted">Bars run from 0 to 100%; the dashed line is half.{period === "day" && " Days without solves are left out."}</p>
      </section>

      {byWeek.length > 1 && (
        <section aria-labelledby="spread-heading">
          <h3 id="spread-heading" className="mb-2 text-sm font-medium">Spread (σ) by week</h3>
          <ColumnChart
            label="Standard deviation of each week's solves"
            height="h-20"
            columns={byWeek.map((w, i) => ({
              key: w.period,
              value: w.sd,
              label: i % Math.ceil(byWeek.length / 6) === 0 ? formatShortDay(w.period, { weekday: false }) : "",
              title: `Week of ${formatShortDay(w.period, { weekday: false })}: σ ${mean(w.sd)}, mean ${mean(w.mean)}, ${w.count} solves`,
            }))}
          />
          <p className="mt-1 text-xs text-muted">Lower is more consistent.</p>
        </section>
      )}

      <section aria-labelledby="warmup-heading">
        <h3 id="warmup-heading" className="mb-2 text-sm font-medium">Warm-up</h3>
        {warmUp.sittings === 0 || warmUp.difference === null ? (
          <p className="text-sm text-muted">No sitting in this range had {WARM_UP_SOLVES + 3} or more {event.shortName} solves to compare. A sitting ends after 30 minutes without a solve.</p>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              <Tile label={`Solves 1–${WARM_UP_SOLVES}`} value={mean(warmUp.warmUp.mean)} detail={`${warmUp.warmUp.count} solves`} />
              <Tile label="The rest" value={mean(warmUp.later.mean)} detail={`${warmUp.later.count} solves`} />
              <Tile
                label="Warm-up"
                value={signed(warmUp.difference)}
                detail={`${warmUp.relative === null ? "" : `${warmUp.relative >= 0 ? "slower" : "faster"} by ${Math.abs(warmUp.relative * 100).toFixed(1)}% · `}${warmUp.sittings} sittings`}
              />
            </div>
            <WarmUpPositions positions={warmUp.byPosition} later={warmUp.later.mean} format={signed} formatAverage={mean} />
          </>
        )}
      </section>
    </div>
  );
}

/** Each position in a sitting against the sitting's later solves: bars right of the line are slower, left faster. */
function WarmUpPositions({ positions, later, format, formatAverage }: {
  positions: { position: number; orLater: boolean; count: number; dnfs: number; mean: number | null }[];
  later: number | null;
  format: (v: number) => string;
  formatAverage: (v: number | null) => string;
}) {
  if (later === null) return null;
  const shown = positions.filter((p) => p.mean !== null);
  const widest = Math.max(1, ...shown.map((p) => Math.abs(p.mean! - later)));
  return (
    <figure className="mt-3">
      <figcaption className="mb-1 text-xs text-muted">Each solve of a sitting against the mean of solves {WARM_UP_SOLVES + 1}+ ({formatAverage(later)}): right is slower</figcaption>
      <ul className="space-y-1">
        {shown.map((p) => {
          const diff = p.mean! - later;
          const width = (Math.abs(diff) / widest) * 50;
          return (
            <li key={p.position} className="grid grid-cols-[2.25rem_1fr_4.5rem] items-center gap-2 text-xs" title={`Solve ${p.position}${p.orLater ? "+" : ""}: mean ${formatAverage(p.mean)} over ${p.count} solves${p.dnfs ? `, ${p.dnfs} DNF` : ""}`}>
              <span className="timer-digits text-right text-muted">{p.position}{p.orLater ? "+" : ""}</span>
              <span className="relative h-3 rounded-sm bg-base-300">
                <span className="absolute inset-y-0 left-1/2 w-px bg-base-content/40" aria-hidden />
                <span className={`absolute inset-y-0 bg-primary ${diff >= 0 ? "left-1/2 rounded-r-sm" : "rounded-l-sm"}`} style={diff >= 0 ? { width: `${width}%` } : { width: `${width}%`, right: "50%" }} aria-hidden />
              </span>
              <span className={`timer-digits ${p.position <= WARM_UP_SOLVES ? "" : "text-muted"}`}>{format(diff)}</span>
            </li>
          );
        })}
      </ul>
    </figure>
  );
}

/** The event's target: a time (or moves for FMC), saved on this device; empty goes back to the suggested one. */
function TargetField({ moves, target, suggested, precision, format, onChange }: {
  moves: boolean;
  target: number | null;
  suggested: number | null;
  precision: Precision;
  format: (v: number | null) => string;
  onChange: (target: number | null) => void;
}) {
  const [draft, setDraft] = useState(target === null ? "" : format(target));
  const [error, setError] = useState(false);
  const commit = () => {
    const text = draft.trim();
    if (text === "") {
      setError(false);
      if (target !== null) onChange(null);
      return;
    }
    const value = moves ? (/^\d+$/.test(text) ? Number(text) : null) : (() => {
      const parsed = parseTime(text, precision);
      return parsed && parsed.penalty === "none" && parsed.ms > 0 ? parsed.ms : null;
    })();
    setError(value === null);
    if (value !== null && value !== target) onChange(value);
  };
  return (
    <form className="flex flex-wrap items-center gap-2 text-sm" onSubmit={(e) => { e.preventDefault(); commit(); }}>
      <label htmlFor="practice-target">Target</label>
      <input
        id="practice-target"
        className={`input input-sm timer-digits w-28 ${error ? "input-error" : ""}`}
        inputMode="decimal"
        autoComplete="off"
        placeholder={format(suggested)}
        value={draft}
        aria-invalid={error}
        aria-describedby="practice-target-note"
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
      />
      <span id="practice-target-note" className="text-xs text-muted">
        {error ? (moves ? "A whole number of moves" : "A time, like 7.50 or 1:45") : target === null ? `Suggested from your recent median${moves ? "" : "; type your own"}` : "Saved on this device"}
      </span>
      {target !== null && <button type="button" className="btn btn-ghost btn-xs" onClick={() => { setDraft(""); onChange(null); }}>Use suggested</button>}
    </form>
  );
}

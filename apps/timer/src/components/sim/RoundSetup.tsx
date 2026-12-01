"use client";

// Setting up a simulated round: a ready-made round for the event, or its
// format, cutoff and time limit set by hand, and the wait between attempts.

import { useState } from "react";
import { timerEvent } from "@bengottschalk/timer-core/events";
import { roundName } from "@bengottschalk/timer-core/competition";
import { attemptCount, FORMAT_NAMES, roundFormats, roundPresets, type SimRoundConfig } from "@bengottschalk/timer-core/competitionSim";
import { formatTime, parseTime } from "@bengottschalk/timer-core/time";
import { WAIT_PRESETS } from "@/lib/sim";
import NumberField from "../NumberField";

const ROUND_TYPES = ["1", "2", "3", "f"] as const;

interface Props {
  eventId: string;
  config: SimRoundConfig;
  onConfigChange: (config: SimRoundConfig) => void;
  waitId: string;
  onWaitChange: (waitId: string) => void;
  onStart: () => void;
  starting: boolean;
}

/** A time typed into a box, kept as typed until it reads. */
function TimeField({ ms, onChange, label }: { ms: number; onChange: (ms: number) => void; label: string }) {
  const [draft, setDraft] = useState(() => formatTime(ms));
  const [last, setLast] = useState(ms);
  if (ms !== last) {
    setLast(ms);
    setDraft(formatTime(ms));
  }
  const parsed = parseTime(draft);
  const valid = parsed !== null && parsed.penalty === "none" && parsed.ms > 0;
  return (
    <input
      className={`input input-sm timer-digits w-28 ${valid ? "" : "input-error"}`}
      aria-label={label}
      inputMode="decimal"
      value={draft}
      onChange={(e) => {
        setDraft(e.target.value);
        const next = parseTime(e.target.value);
        if (next && next.penalty === "none" && next.ms > 0) {
          setLast(next.ms);
          onChange(next.ms);
        }
      }}
    />
  );
}

export default function RoundSetup({ eventId, config, onConfigChange, waitId, onWaitChange, onStart, starting }: Props) {
  const event = timerEvent(eventId);
  const presets = roundPresets(eventId);
  const formats = roundFormats(eventId);
  const count = attemptCount(config.format);
  const set = (change: Partial<SimRoundConfig>) => onConfigChange({ ...config, ...change });
  const timed = event.kind === "time";
  const cutoffAttemptsMax = Math.max(1, count - 1);
  const defaultCutoffValue = event.kind === "fewest-moves" ? 35 : event.kind === "multi-blind" ? 2 : 60_000;

  return (
    <form className="space-y-5" onSubmit={(e) => { e.preventDefault(); onStart(); }}>
      <fieldset>
        <legend className="mb-2 text-sm font-medium">Ready-made rounds</legend>
        <div className="flex flex-wrap gap-2">
          {presets.map((preset) => (
            <button
              key={preset.id}
              type="button"
              className="btn btn-sm"
              onClick={() => onConfigChange({ ...preset.config, eventId, cubes: config.cubes })}
            >
              {preset.label}
            </button>
          ))}
        </div>
      </fieldset>

      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block">
          <span className="mb-1 block text-sm font-medium">Round</span>
          <select className="select select-sm w-full" value={config.roundTypeId} onChange={(e) => set({ roundTypeId: e.target.value })}>
            {ROUND_TYPES.map((id) => <option key={id} value={id}>{roundName(id)}</option>)}
          </select>
        </label>
        <label className="block">
          <span className="mb-1 block text-sm font-medium">Format</span>
          <select
            className="select select-sm w-full"
            value={config.format}
            onChange={(e) => {
              const format = formats.find((f) => f === e.target.value) ?? formats[0];
              // A cutoff needs an attempt after it.
              const cutoff = config.cutoff && attemptCount(format) > 1 ? { ...config.cutoff, attempts: Math.min(config.cutoff.attempts, attemptCount(format) - 1) } : null;
              set({ format, cutoff });
            }}
          >
            {formats.map((f) => <option key={f} value={f}>{FORMAT_NAMES[f]}</option>)}
          </select>
        </label>
      </div>

      {event.kind === "multi-blind" && (
        <div className="flex items-center gap-2 text-sm">
          <label htmlFor="sim-cubes" className="font-medium">Cubes per attempt</label>
          <NumberField id="sim-cubes" className="w-20" value={config.cubes ?? 2} min={2} max={60} onChange={(cubes) => set({ cubes })} />
        </div>
      )}

      {count > 1 && (
        <fieldset className="space-y-2">
          <label className="flex items-center gap-2 text-sm font-medium">
            <input
              type="checkbox"
              className="checkbox checkbox-sm"
              checked={config.cutoff !== null}
              onChange={(e) => set({ cutoff: e.target.checked ? { attempts: Math.min(2, cutoffAttemptsMax), value: defaultCutoffValue } : null })}
            />
            Cutoff
          </label>
          {config.cutoff && (
            <div className="flex flex-wrap items-center gap-2 pl-6 text-sm">
              <NumberField className="w-16" value={config.cutoff.attempts} min={1} max={cutoffAttemptsMax} onChange={(attempts) => set({ cutoff: { ...config.cutoff!, attempts } })} aria-label="Attempts to make the cutoff" />
              <span>{config.cutoff.attempts === 1 ? "attempt" : "attempts"} to get {event.kind === "multi-blind" ? "more than" : "under"}</span>
              {timed ? (
                <TimeField ms={config.cutoff.value} onChange={(value) => set({ cutoff: { ...config.cutoff!, value } })} label="Cutoff time" />
              ) : (
                <NumberField className="w-20" value={config.cutoff.value} min={1} max={event.kind === "fewest-moves" ? 80 : 60} onChange={(value) => set({ cutoff: { ...config.cutoff!, value } })} aria-label="Cutoff" />
              )}
              <span className="text-muted">{event.kind === "fewest-moves" ? "moves" : event.kind === "multi-blind" ? "points" : ""}</span>
            </div>
          )}
        </fieldset>
      )}

      {event.kind !== "fewest-moves" && (
        <fieldset className="space-y-2">
          <label className="flex items-center gap-2 text-sm font-medium">
            <input
              type="checkbox"
              className="checkbox checkbox-sm"
              checked={config.timeLimit !== null}
              onChange={(e) => set({ timeLimit: e.target.checked ? { ms: 600_000, cumulative: event.blindfolded } : null })}
            />
            Time limit
            {event.kind === "multi-blind" && <span className="font-normal text-muted">(10:00 a cube, at most an hour, always applies)</span>}
          </label>
          {config.timeLimit && (
            <div className="flex flex-wrap items-center gap-3 pl-6 text-sm">
              <TimeField ms={config.timeLimit.ms} onChange={(ms) => set({ timeLimit: { ...config.timeLimit!, ms } })} label="Time limit" />
              <label className="flex items-center gap-2">
                <input type="checkbox" className="checkbox checkbox-sm" checked={config.timeLimit.cumulative} onChange={(e) => set({ timeLimit: { ...config.timeLimit!, cumulative: e.target.checked } })} />
                Cumulative (all attempts together)
              </label>
            </div>
          )}
        </fieldset>
      )}

      {event.kind !== "fewest-moves" && (
        <label className="block">
          <span className="mb-1 block text-sm font-medium">Between attempts</span>
          <select className="select select-sm w-full sm:w-auto" value={waitId} onChange={(e) => onWaitChange(e.target.value)}>
            {WAIT_PRESETS.map((preset) => <option key={preset.id} value={preset.id}>{preset.label}</option>)}
          </select>
          <span className="mt-1 block text-xs text-muted">A countdown while the scrambler brings your next cube.</span>
        </label>
      )}

      <p className="text-sm text-muted">
        {count} {count === 1 ? "scramble" : "scrambles"}, made now and fixed for the round. One attempt each: no new scrambles, no deleting.
        {event.inspection && " WCA inspection applies (+2 over 15 seconds, DNF over 17)."}
      </p>
      <button type="submit" className="btn btn-primary" disabled={starting}>{starting ? "Making scrambles…" : "Start round"}</button>
    </form>
  );
}

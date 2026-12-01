"use client";

// Settings: the steps an event's solves are split into, picked from the
// event's choices (see STEP_PRESETS in timer-core) or typed in. Steps are
// always the event's own: 3×3's mean nothing to Square-1.

import { useState } from "react";
import { FaArrowRotateLeft } from "react-icons/fa6";
import { timerEvent } from "@bengottschalk/timer-core/events";
import { defaultSteps, parseSteps, sameSteps, stepPresets, stepsText } from "@bengottschalk/timer-core/splits";

interface Props {
  eventId: string;
  /** The event's own steps, or null for its default ones. */
  value: string[] | null;
  /** Sets the event's own steps (null: back to the default). */
  onChange: (steps: string[] | null) => void;
  disabled?: boolean;
}

const CUSTOM = "custom";

export default function SplitStepsField({ eventId, value, onChange, disabled }: Props) {
  const event = timerEvent(eventId);
  const presets = stepPresets(eventId);
  const fallback = defaultSteps(eventId);
  const steps = value ?? fallback ?? [];
  const presetIndex = presets.findIndex((preset) => sameSteps(preset, steps));
  const commit = (next: string[]) => {
    // One step isn't a split: the box goes back to the steps there were.
    if (next.length < 2 || sameSteps(next, steps)) return false;
    onChange(fallback && sameSteps(next, fallback) ? null : next);
    return true;
  };

  return (
    <div className={`space-y-2 ${disabled ? "opacity-50" : ""}`}>
      <div className="flex items-center justify-between gap-4">
        <label htmlFor="split-preset" className="min-w-0">Steps for {event.shortName}</label>
        <span className="flex shrink-0 items-center gap-1">
          {value !== null && fallback && (
            <button type="button" className="btn btn-ghost btn-xs btn-square" onClick={() => onChange(null)} disabled={disabled} aria-label="Back to the default steps" title="Back to the default steps">
              <FaArrowRotateLeft aria-hidden />
            </button>
          )}
          {presets.length > 0 && (
            <select
              id="split-preset"
              className="select select-sm w-44"
              value={presetIndex === -1 ? CUSTOM : String(presetIndex)}
              disabled={disabled}
              onChange={(e) => e.target.value !== CUSTOM && commit(presets[Number(e.target.value)])}
            >
              {presets.map((preset, i) => <option key={stepsText(preset)} value={i}>{stepsText(preset)}{i === 0 ? " (default)" : ""}</option>)}
              <option value={CUSTOM} disabled={presetIndex !== -1}>Your own</option>
            </select>
          )}
        </span>
      </div>
      {/* Keyed by the steps: another event, or a choice from the list, starts the box afresh. */}
      <StepsInput key={`${eventId}:${stepsText(steps)}`} label={`Steps for ${event.name}, separated by slashes`} steps={steps} disabled={disabled} onCommit={commit} />
      <p className="text-xs text-muted">Each press (space bar, touch or both phone pads) while solving ends a step; the last step ends when you stop. Separate steps with slashes.</p>
    </div>
  );
}

function StepsInput({ label, steps, disabled, onCommit }: { label: string; steps: string[]; disabled?: boolean; onCommit: (steps: string[]) => boolean }) {
  const [text, setText] = useState(stepsText(steps));
  const done = () => {
    if (!onCommit(parseSteps(text))) setText(stepsText(steps));
  };
  return (
    <input
      type="text"
      className="input input-sm w-full"
      aria-label={label}
      placeholder="Like Cross / F2L / LL"
      value={text}
      disabled={disabled}
      onChange={(e) => setText(e.target.value)}
      onBlur={done}
      onKeyDown={(e) => {
        if (e.key === "Enter") done();
      }}
    />
  );
}

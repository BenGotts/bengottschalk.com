"use client";

// Settings for pacing during a solve: the metronome (tempo, accent, volume)
// and target-time cues. Shown in Settings for all events or one event, like
// the other per-event settings.

import { useState } from "react";
import { FaPlay } from "react-icons/fa6";
import { bpmToTps, MAX_BPM, MIN_BPM } from "@bengottschalk/timer-core/pacing";
import { formatTime, parseTime } from "@bengottschalk/timer-core/time";
import { startPacing, unlockAudio } from "@/lib/metronome";
import { ACCENT_CHOICES, TARGET_CUE_CHOICES, type PacingSettings, type TargetCue } from "@/lib/pacing";
import NumberField from "./NumberField";

interface Props {
  value: PacingSettings;
  onChange: (value: PacingSettings) => void;
  /** "Own value" or "all events", in a single event's settings. */
  marker: React.ReactNode;
  /** In the settings for all events: a hint to set a pace for each event. */
  hint: string | null;
}

const isTargetCue = (value: string): value is TargetCue => value === "visual" || value === "sound" || value === "both";

/** A typed target: "7.5" or "1:05.2" (a bare number is seconds, not csTimer's digits). */
function readTarget(text: string): number | null {
  const trimmed = text.trim();
  const ms = /^\d+$/.test(trimmed) ? Number(trimmed) * 1000 : parseTime(trimmed)?.ms;
  return ms !== undefined && ms >= 500 && ms <= 3_600_000 ? ms : null;
}

export default function PacingSection({ value, onChange, marker, hint }: Props) {
  const set = <K extends keyof PacingSettings>(key: K, next: PacingSettings[K]) => onChange({ ...value, [key]: next });
  const [target, setTarget] = useState(formatTime(value.targetMs));
  const [lastTarget, setLastTarget] = useState(value.targetMs);
  if (value.targetMs !== lastTarget) {
    setLastTarget(value.targetMs);
    setTarget(formatTime(value.targetMs));
  }
  const typedTarget = readTarget(target);

  /** Two seconds of what a solve would sound like, to hear the tempo and volume. */
  const preview = () => {
    unlockAudio();
    const stop = startPacing(performance.now(), { ...value, metronome: true, target: false });
    setTimeout(stop, 2000);
  };

  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-sm font-medium text-muted">Pacing</h3>
        {marker}
      </div>
      {hint && <p className="text-xs text-muted">{hint}</p>}

      <Switch label="Metronome while solving" checked={value.metronome} onChange={(v) => set("metronome", v)} />
      <div className={`space-y-3 ${value.metronome ? "" : "opacity-50"}`}>
        <div className="flex items-center justify-between gap-4">
          <span>Tempo <span className="text-xs text-muted">({bpmToTps(value.bpm).toFixed(1)} TPS on the beat)</span></span>
          <span className="flex items-center gap-2">
            <NumberField value={value.bpm} min={MIN_BPM} max={MAX_BPM} onChange={(v) => set("bpm", v)} className="input-sm w-16 timer-digits" aria-label="Beats a minute" />
            <span className="text-xs text-muted">BPM</span>
          </span>
        </div>
        <input type="range" className="range range-xs w-full" min={MIN_BPM} max={MAX_BPM} step={6} value={value.bpm} onChange={(e) => set("bpm", Number(e.target.value))} aria-label="Tempo" disabled={!value.metronome} />
        <div className="flex items-center justify-between gap-4">
          <span>Accent</span>
          <select className="select select-sm w-32" value={value.accentEvery} onChange={(e) => set("accentEvery", Number(e.target.value))} disabled={!value.metronome}>
            {ACCENT_CHOICES.map((n) => <option key={n} value={n}>{n === 0 ? "None" : `Every ${n}`}</option>)}
          </select>
        </div>
      </div>

      <Switch label="Pace to a target time" checked={value.target} onChange={(v) => set("target", v)} />
      <div className={`space-y-3 ${value.target ? "" : "opacity-50"}`}>
        <div className="flex items-center justify-between gap-4">
          <span>Target</span>
          <input
            className={`input input-sm w-24 timer-digits ${typedTarget === null ? "input-error" : ""}`}
            value={target}
            inputMode="decimal"
            autoComplete="off"
            aria-label="Target time"
            aria-invalid={typedTarget === null}
            disabled={!value.target}
            onChange={(e) => {
              setTarget(e.target.value);
              const ms = readTarget(e.target.value);
              if (ms !== null) {
                setLastTarget(ms);
                set("targetMs", ms);
              }
            }}
          />
        </div>
        <div className="flex items-center justify-between gap-4">
          <span>Cues</span>
          <select className="select select-sm w-32" value={value.targetCues} onChange={(e) => set("targetCues", Number(e.target.value))} disabled={!value.target}>
            {TARGET_CUE_CHOICES.map((n) => <option key={n} value={n}>{n === 1 ? "At the target" : `${n}, evenly`}</option>)}
          </select>
        </div>
        <div className="flex items-center justify-between gap-4">
          <span>Cue with</span>
          <select className="select select-sm w-32" value={value.targetCue} onChange={(e) => isTargetCue(e.target.value) && set("targetCue", e.target.value)} disabled={!value.target}>
            <option value="visual">A bar</option>
            <option value="sound">A sound</option>
            <option value="both">Both</option>
          </select>
        </div>
        <p className="text-xs text-muted">
          {value.targetCues > 1 ? `A cue every ${formatTime(Math.round(value.targetMs / value.targetCues))}, the last at ${formatTime(value.targetMs)}.` : `One cue at ${formatTime(value.targetMs)}.`}
        </p>
      </div>

      <div className="flex items-center justify-between gap-4">
        <span>Volume</span>
        <span className="flex items-center gap-2">
          <input type="range" className="range range-xs w-28" min={0} max={100} value={Math.round(value.volume * 100)} onChange={(e) => set("volume", Number(e.target.value) / 100)} aria-label="Volume" />
          <button type="button" className="btn btn-ghost btn-xs" onClick={preview} title="Play two seconds of the metronome">
            <FaPlay aria-hidden /> Try
          </button>
        </span>
      </div>
    </section>
  );
}

function Switch({ label, checked, onChange }: { label: string; checked: boolean; onChange: (value: boolean) => void }) {
  return (
    <div className="flex items-center justify-between gap-4">
      <span>{label}</span>
      <input type="checkbox" className="toggle toggle-primary toggle-sm shrink-0" aria-label={label} checked={checked} onChange={(e) => onChange(e.target.checked)} />
    </div>
  );
}

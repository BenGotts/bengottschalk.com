import { describe, expect, it } from "vitest";
import { DEFAULT_PACING, pacingShowsBar, pacingSounds, readPacing } from "./pacing";
import { DEFAULT_STORED, migrateSettings, setForEvent, settingsForEvent } from "./settings";

describe("pacing settings", () => {
  it("are off by default, and settings saved before them get the defaults", () => {
    expect(settingsForEvent(DEFAULT_STORED, "333").pacing).toEqual(DEFAULT_PACING);
    const saved = migrateSettings({ version: 2, global: { inspection: false }, events: { sq1: { holdMs: 0 } } });
    expect(saved.global.pacing).toEqual(DEFAULT_PACING);
    expect(pacingSounds(DEFAULT_PACING)).toBe(false);
    expect(pacingShowsBar(DEFAULT_PACING)).toBe(false);
  });

  it("can be set for one event", () => {
    const sq1 = { ...DEFAULT_PACING, metronome: true, bpm: 330 };
    const stored = setForEvent(DEFAULT_STORED, "sq1", "pacing", sq1);
    expect(settingsForEvent(stored, "sq1").pacing).toEqual(sq1);
    expect(settingsForEvent(stored, "333").pacing).toEqual(DEFAULT_PACING);
  });

  it("are read back filled in and in range", () => {
    expect(readPacing(null)).toEqual(DEFAULT_PACING);
    expect(readPacing({ metronome: true, bpm: 5000, volume: 3, targetCue: "loud", targetCues: 0 })).toEqual({
      ...DEFAULT_PACING, metronome: true, bpm: 600, volume: 1, targetCues: 1,
    });
    const saved = migrateSettings({ version: 2, global: {}, events: { "333": { pacing: { target: true, targetMs: 7500 } } } });
    expect(saved.events["333"].pacing).toEqual({ ...DEFAULT_PACING, target: true, targetMs: 7500 });
  });

  it("say when they play sounds or show the bar", () => {
    expect(pacingSounds({ ...DEFAULT_PACING, metronome: true })).toBe(true);
    expect(pacingSounds({ ...DEFAULT_PACING, target: true })).toBe(false);
    expect(pacingSounds({ ...DEFAULT_PACING, target: true, targetCue: "sound" })).toBe(true);
    expect(pacingShowsBar({ ...DEFAULT_PACING, target: true, targetCue: "both" })).toBe(true);
    expect(pacingShowsBar({ ...DEFAULT_PACING, target: true, targetCue: "sound" })).toBe(false);
  });
});

import { describe, expect, it } from "vitest";
import { beatIntervalMs, beatsBetween, bpmToTps, clampBpm, MAX_BPM, MIN_BPM, targetCueTimes } from "./pacing";

describe("metronome beats", () => {
  it("spaces beats by the tempo, starting with the solve", () => {
    expect(beatIntervalMs(240)).toBe(250);
    expect(beatsBetween(240, 0, 0, 1000).map((b) => b.atMs)).toEqual([0, 250, 500, 750]);
  });

  it("takes the beats in a window, so they can be scheduled a little at a time", () => {
    expect(beatsBetween(240, 0, 260, 760).map((b) => b.index)).toEqual([2, 3]);
    expect(beatsBetween(240, 0, 250, 500).map((b) => b.index)).toEqual([1]);
    // Windows that meet don't repeat or skip a beat.
    const joined = [...beatsBetween(300, 0, 0, 1234), ...beatsBetween(300, 0, 1234, 3000)].map((b) => b.index);
    expect(joined).toEqual(beatsBetween(300, 0, 0, 3000).map((b) => b.index));
  });

  it("accents every Nth beat, counting the first", () => {
    expect(beatsBetween(120, 4, 0, 4500).map((b) => b.accent)).toEqual([true, false, false, false, true, false, false, false, true]);
    expect(beatsBetween(120, 1, 0, 2000).some((b) => b.accent)).toBe(false);
    expect(beatsBetween(120, 0, 0, 2000).some((b) => b.accent)).toBe(false);
  });

  it("keeps the tempo in range", () => {
    expect(clampBpm(5)).toBe(MIN_BPM);
    expect(clampBpm(10_000)).toBe(MAX_BPM);
    expect(clampBpm(Number.NaN)).toBe(MIN_BPM);
    expect(clampBpm(239.6)).toBe(240);
    expect(bpmToTps(360)).toBe(6);
  });
});

describe("target time cues", () => {
  it("spreads cues so the last lands on the target", () => {
    expect(targetCueTimes(7500, 3)).toEqual([2500, 5000, 7500]);
    expect(targetCueTimes(6000, 1)).toEqual([6000]);
  });

  it("always has at least one cue, and none without a target", () => {
    expect(targetCueTimes(9000, 0)).toEqual([9000]);
    expect(targetCueTimes(0, 3)).toEqual([]);
  });
});

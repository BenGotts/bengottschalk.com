import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { guessTwistyGroup, looksLikeTwistyBackup, parseTwistyBackup, readTwistyLines } from "./twisty";

// A few lines of a real Cubic Timer backup.
const file = readFileSync(new URL("./fixtures/twisty-backup.txt", import.meta.url), "utf8");

describe("parseTwistyBackup", () => {
  const { groups, unreadable } = parseTwistyBackup(file);
  const group = (puzzle: string, category: string) => groups.find((g) => g.puzzle === puzzle && g.category === category)!;

  it("groups solves by puzzle and category, with each group's event and where it goes", () => {
    expect(unreadable).toBe(0);
    expect(groups.map((g) => [g.puzzle, g.category, g.eventId, g.target, g.solves.length])).toEqual([
      ["333", "Normal", "333", "main", 3],
      ["333", "cute cube", "333", "named", 1],
      ["333", "feet", "333", "named", 1],
      ["555", "Normal", "555", "main", 1],
      ["333", "bld", "333bf", "main", 2],
      ["333", "oh", "333oh", "main", 1],
      ["333oh", "no table", "333oh", "named", 1],
      ["clock", "stone", "clock", "named", 1],
      ["mega", "Normal", "minx", "main", 1],
      ["pyra", "Normal", "pyram", "main", 1],
      ["sq1", "Normal", "sq1", "main", 1],
      ["sq1", "oh", "sq1", "named", 1],
      ["444", "4bld", "444bf", "main", 1],
      ["fto", "Normal", "fto", "main", 1],
    ]);
  });

  it("takes the +2 off the stored time, and works out when each solve started", () => {
    expect(group("333", "Normal").solves).toEqual([
      { timeMs: 4680, penalty: "none", scramble: "B2 L D B' L F2 B2 D2 L2 B R' U2 B' U2 B2 D2 R2 L2", comment: "", startedAt: 1548793516257 - 4680 },
      { timeMs: 10120, penalty: "none", scramble: "B L D' L U F' U2 B' R D' R' L2 B' U2 L2 B R2 U2 R2 B2", comment: "", startedAt: 1548794204889 - 10120 },
      { timeMs: 11357, penalty: "+2", scramble: "L2 U2 L F L2 U' D R2 L F2 U2 B' U2 B' L2 D2 F L2 B'", comment: "", startedAt: 1562995590771 - 11357 },
    ]);
  });

  it("keeps a DNF's time, or 0 when it has none", () => {
    expect(group("333", "bld").solves[1]).toMatchObject({ timeMs: 117026, penalty: "dnf" });
    expect(group("555", "Normal").solves[0]).toMatchObject({ timeMs: 0, penalty: "dnf", startedAt: 1648753457903 });
  });

  it("reads scrambles over several lines and comments with semicolons", () => {
    expect(group("mega", "Normal").solves[0].scramble.split("\n")).toHaveLength(7);
    expect(group("sq1", "Normal").solves[0].comment).toBe("3 step solve; pj/pj with flip");
  });

  it("rejects files that aren't backups", () => {
    expect(looksLikeTwistyBackup(file)).toBe(true);
    expect(looksLikeTwistyBackup('{"session1": []}')).toBe(false);
    expect(() => parseTwistyBackup("nope")).toThrow();
    expect(() => parseTwistyBackup('"Puzzle";"Category";"Time(millis)";"Date(millis)";"Scramble";"Penalty";"Comment"\n')).toThrow();
  });

  it("reads Twisty Timer's own header, CRLF line ends, placeholders and lines it can't read", () => {
    const text = [
      "Puzzle,Category,Time(millis),Date(millis),Scramble,Penalty,Comment",
      '"222";"Normal";"3000";"1700000000000";"R U";"0";""',
      '"222";"Normal";"1";"0";"";"10";""',
      '"222";"Normal";"abc";"1700000000000";"R U";"0";""',
      '"222";"Normal";"4000";"1700000005000";"R U";"0";"said "hi" twice; ok"',
      "",
    ].join("\r\n");
    const backup = parseTwistyBackup(text);
    expect(backup.unreadable).toBe(1);
    expect(backup.groups).toHaveLength(1);
    expect(backup.groups[0].solves.map((s) => [s.timeMs, s.comment])).toEqual([[3000, ""], [4000, 'said "hi" twice; ok']]);
  });
});

describe("readTwistyLines", () => {
  it("reads quoted fields, escaped quotes and quotes Twisty left unescaped", () => {
    expect(readTwistyLines('"a";"b""c";"";d\n"e""";"f"\n"g "x" h";"i"""\n')).toEqual([["a", 'b"c', "", "d"], ['e"', "f"], ['g "x" h', 'i"']]);
    expect(readTwistyLines('"a";"b"\r\n"c";"d"')).toEqual([["a", "b"], ["c", "d"]]);
  });
});

describe("guessTwistyGroup", () => {
  it("knows WCA events done on a puzzle by their category names", () => {
    expect(guessTwistyGroup("333", "One-handed", 5)).toEqual({ eventId: "333oh", target: "main" });
    expect(guessTwistyGroup("333", "3BLD", 5)).toEqual({ eventId: "333bf", target: "main" });
    expect(guessTwistyGroup("555", "5bld", 5)).toEqual({ eventId: "555bf", target: "main" });
    expect(guessTwistyGroup("pyra", "normal", 5)).toEqual({ eventId: "pyram", target: "main" });
  });

  it("skips FMC and Multi-Blind (no move or cube counts), empty groups and puzzles the timer doesn't have", () => {
    expect(guessTwistyGroup("333", "mbld", 5)).toEqual({ eventId: "333mbf", target: "skip" });
    expect(guessTwistyGroup("333", "fmc", 5)).toEqual({ eventId: "333fm", target: "skip" });
    expect(guessTwistyGroup("333", "Normal", 0)).toEqual({ eventId: "333", target: "skip" });
    expect(guessTwistyGroup("kilominx", "Normal", 5)).toEqual({ eventId: null, target: "skip" });
  });
});

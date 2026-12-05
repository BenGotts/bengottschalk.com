import { describe, expect, it } from "vitest";
import { CASE_SETS, caseDef, caseFor, caseSetsLabel, caseStepsFor, matchTyped, pairedSets, withCase } from "./sets";

describe("case steps", () => {
  it("asks for OLL then PLL on 3×3 events, OBL then PBL a layer at a time on Square-1, and nothing elsewhere", () => {
    expect(caseStepsFor("333")).toEqual([{ set: "oll" }, { set: "pll" }]);
    expect(caseStepsFor("333oh")).toEqual([{ set: "oll" }, { set: "pll" }]);
    expect(caseStepsFor("444")).toEqual([]);
    expect(caseStepsFor("sq1")).toEqual([
      { set: "sq1-obl", layer: "top" }, { set: "sq1-obl", layer: "bottom" },
      { set: "sq1-pbl", layer: "top" }, { set: "sq1-pbl", layer: "bottom" },
    ]);
  });

  it("names an event's sets, and the ones named in pairs", () => {
    expect(caseSetsLabel(caseStepsFor("333"))).toBe("OLL and PLL");
    expect(caseSetsLabel(caseStepsFor("sq1"))).toBe("OBL and PBL");
    expect(caseSetsLabel([{ set: "pll" }])).toBe("PLL");
    expect(pairedSets(caseStepsFor("333"))).toEqual([]);
    expect(pairedSets(caseStepsFor("sq1")).map((set) => set.id)).toEqual(["sq1-obl", "sq1-pbl"]);
    expect(pairedSets([{ set: "sq1-obl", layer: "top" }])).toEqual([]);
  });
});

describe("a solve's cases", () => {
  it("sets, replaces and clears one step's case, leaving the others", () => {
    const oll = withCase(undefined, { set: "oll" }, "27");
    expect(oll).toEqual([{ set: "oll", case: "27", source: "manual" }]);
    const both = withCase(oll, { set: "pll" }, "Ua");
    expect(caseFor(both, { set: "pll" })?.case).toBe("Ua");
    const changed = withCase(both, { set: "oll" }, "26");
    expect(changed.map((c) => `${c.set}/${c.case}`)).toEqual(["pll/Ua", "oll/26"]);
    expect(withCase(withCase(changed, { set: "oll" }, null), { set: "pll" }, null)).toEqual([]);
    expect(caseFor(null, { set: "oll" })).toBeUndefined();
  });

  it("keeps layers apart, for puzzles tagged a layer at a time", () => {
    const top = withCase([], { set: "oll", layer: "top" }, "1");
    const both = withCase(top, { set: "oll", layer: "bottom" }, "2");
    expect(caseFor(both, { set: "oll", layer: "top" })?.case).toBe("1");
    expect(caseFor(both, { set: "oll", layer: "bottom" })).toEqual({ set: "oll", case: "2", layer: "bottom", source: "manual" });
    expect(caseFor(both, { set: "oll" })).toBeUndefined();
  });

  it("looks cases up by set and key", () => {
    expect(caseDef("pll", "Ua")?.name).toBe("Ua");
    expect(caseDef("oll", "27")?.nickname).toBe("Sune");
    expect(caseDef("zbll", "T1")).toBeUndefined();
    expect(caseDef("sq1-pbl", "Jm")).toMatchObject({ id: "sq1-pbl/Jm", nickname: "3×3 Ja" });
    expect(caseDef("sq1-obl", "left kite")?.id).toBe("sq1-obl/left kite");
  });
});

describe("typing a case", () => {
  const { oll, pll } = CASE_SETS;
  const keys = (cases: { key: string }[]) => cases.map((c) => c.key);
  it("picks an OLL by number once nothing longer could follow", () => {
    expect(matchTyped(oll, "6")).toMatchObject({ exact: { key: "6" } });
    expect(keys(matchTyped(oll, "6").candidates)).toEqual(["6"]);
    expect(keys(matchTyped(oll, "2").candidates)).toEqual(["2", "20", "21", "22", "23", "24", "25", "26", "27", "28", "29"]);
    expect(matchTyped(oll, "27").exact?.key).toBe("27");
    expect(matchTyped(oll, "58")).toEqual({ exact: null, candidates: [] });
  });
  it("picks a PLL by name, in any case", () => {
    expect(keys(matchTyped(pll, "a").candidates)).toEqual(["Aa", "Ab"]);
    expect(matchTyped(pll, "a").exact).toBeNull();
    expect(matchTyped(pll, "UA").exact?.key).toBe("Ua");
    expect(keys(matchTyped(pll, "t").candidates)).toEqual(["T"]);
  });
  it("picks the skip with s or 0", () => {
    expect(matchTyped(oll, "0").exact?.key).toBe("skip");
    expect(matchTyped(pll, "s").exact?.key).toBe("skip");
    expect(matchTyped(pll, "")).toEqual({ exact: null, candidates: [] });
  });
  const obl = CASE_SETS["sq1-obl"];
  const pbl = CASE_SETS["sq1-pbl"];
  it("picks a PBL by its Makanaming name", () => {
    expect(keys(matchTyped(pbl, "j").candidates)).toEqual(["Ja", "Jm"]);
    expect(matchTyped(pbl, "jm").exact?.key).toBe("Jm");
    expect(keys(matchTyped(pbl, "go").candidates)).toEqual(["Gor", "Gol"]);
    expect(keys(matchTyped(pbl, "t").candidates)).toEqual(["T"]);
    // Sa and Sm start with s, so s waits for more; 0 is the solved layer.
    expect(keys(matchTyped(pbl, "s").candidates)).toEqual(["Sa", "Sm"]);
    expect(matchTyped(pbl, "0").exact?.key).toBe("-");
  });
  it("picks an OBL by name, with or without the side spelled out", () => {
    expect(matchTyped(obl, "lkite").exact?.key).toBe("left kite");
    expect(matchTyped(obl, "leftkite").exact?.key).toBe("left kite");
    expect(matchTyped(obl, "Left Kite").exact?.key).toBe("left kite");
    expect(keys(matchTyped(obl, "kite").candidates)).toEqual([]);
    expect(matchTyped(obl, "bt").exact?.key).toBe("black T");
    expect(keys(matchTyped(obl, "bt").candidates)).toEqual(["black T", "black tie"]);
    expect(matchTyped(obl, "gem").exact?.key).toBe("gem");
    expect(matchTyped(obl, "0").exact?.key).toBe("oriented");
  });
});

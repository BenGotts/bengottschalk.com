import { describe, expect, it } from "vitest";
import { CASE_SETS, caseDef, caseFor, caseStepsFor, matchTyped, withCase } from "./sets";

describe("case steps", () => {
  it("asks for OLL then PLL on 3×3 events, and nothing elsewhere", () => {
    expect(caseStepsFor("333")).toEqual([{ set: "oll" }, { set: "pll" }]);
    expect(caseStepsFor("333oh")).toEqual([{ set: "oll" }, { set: "pll" }]);
    expect(caseStepsFor("444")).toEqual([]);
    expect(caseStepsFor("sq1")).toEqual([]);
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
});

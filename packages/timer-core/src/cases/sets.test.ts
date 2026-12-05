import { describe, expect, it } from "vitest";
import { crossFaceTyped } from "./cross";
import { allowedCases, CASE_SETS, caseDef, caseFor, caseSetsLabel, caseStepsFor, expectedCases, matchTyped, offersSet, pairedSets, stepApplies, withCase, withCaseChecked } from "./sets";

describe("case steps", () => {
  it("asks for OLL, COLL then PLL on 3×3 events, OBL then PBL a layer at a time on Square-1, and nothing elsewhere", () => {
    expect(caseStepsFor("333")).toEqual([{ set: "cross" }, { set: "oll" }, { set: "coll" }, { set: "pll" }]);
    expect(caseStepsFor("333oh")).toEqual([{ set: "cross" }, { set: "oll" }, { set: "coll" }, { set: "pll" }]);
    expect(caseStepsFor("333", { coll: false })).toEqual([{ set: "cross" }, { set: "oll" }, { set: "pll" }]);
    expect(caseStepsFor("333", { cross: false })).toEqual([{ set: "oll" }, { set: "coll" }, { set: "pll" }]);
    expect(caseStepsFor("333", { cross: false, coll: false })).toEqual([{ set: "oll" }, { set: "pll" }]);
    expect(caseStepsFor("333", { cross: true, coll: true })).toBe(caseStepsFor("333"));
    // The same array each time.
    expect(caseStepsFor("333", { coll: false })).toBe(caseStepsFor("333", { coll: false }));
    expect(caseStepsFor("sq1", { coll: false })).toEqual(caseStepsFor("sq1"));
    expect(offersSet("333", "coll")).toBe(true);
    expect(offersSet("333oh", "cross")).toBe(true);
    expect(offersSet("sq1", "coll")).toBe(false);
    expect(offersSet("sq1", "cross")).toBe(false);
    expect(offersSet("444", "cross")).toBe(false);
    expect(caseStepsFor("444")).toEqual([]);
    expect(caseStepsFor("sq1")).toEqual([
      { set: "sq1-obl", layer: "top" }, { set: "sq1-obl", layer: "bottom" },
      { set: "sq1-pbl", layer: "top" }, { set: "sq1-pbl", layer: "bottom" },
    ]);
  });

  it("names an event's sets, and the ones named in pairs", () => {
    expect(caseSetsLabel(caseStepsFor("333"))).toBe("Cross, OLL, COLL and PLL");
    expect(caseSetsLabel(caseStepsFor("333", { cross: false, coll: false }))).toBe("OLL and PLL");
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

describe("Square-1 layers that go together", () => {
  const top = { set: "sq1-obl", layer: "top" } as const;
  const bottom = { set: "sq1-obl", layer: "bottom" } as const;
  const keys = (cases: { key: string }[] | null) => cases?.map((c) => c.key) ?? null;

  it("leaves only the OBL bottoms that make a whole puzzle with the top, and the other way", () => {
    // L on top: no top-colored corners and two edges on the bottom, so L or line.
    expect(keys(allowedCases(withCase([], top, "L"), bottom))?.toSorted()).toEqual(["L", "line"]);
    expect(keys(allowedCases(withCase([], top, "oriented"), bottom))).toEqual(["oriented"]);
    expect(keys(allowedCases(withCase([], bottom, "L"), top))?.toSorted()).toEqual(["L", "line"]);
    // Every top leaves at least one bottom, and a bottom that's allowed is one the pair names.
    for (const def of CASE_SETS["sq1-obl"].cases) {
      const allowed = allowedCases(withCase([], top, def.key), bottom)!;
      expect(allowed.length).toBeGreaterThan(0);
      for (const other of allowed) expect(CASE_SETS["sq1-obl"].pair!(def.key, other.key)).not.toBeNull();
    }
    expect(allowedCases([], bottom)).toBeNull();
  });

  it("doesn't narrow PBL (parity can be either, CSP traced or not) or sets not tagged by layer", () => {
    expect(allowedCases(withCase([], { set: "sq1-pbl", layer: "top" }, "Jm"), { set: "sq1-pbl", layer: "bottom" })).toBeNull();
    expect(allowedCases(withCase([], { set: "oll" }, "27"), { set: "pll" })).toBeNull();
  });

  it("clears the other layer when a change leaves a pair that can't be, and says so", () => {
    const pair = withCase(withCase([], top, "L"), bottom, "line");
    expect(withCaseChecked(pair, top, "L").cleared).toBeNull();
    const changed = withCaseChecked(pair, top, "left kite");
    expect(changed.cleared).toMatchObject({ case: "line", layer: "bottom" });
    expect(changed.cases).toEqual([{ set: "sq1-obl", case: "left kite", layer: "top", source: "manual" }]);
    const fromBottom = withCaseChecked(pair, bottom, "oriented");
    expect(fromBottom.cleared).toMatchObject({ case: "L", layer: "top" });
    expect(withCaseChecked(pair, top, null)).toEqual({ cases: withCase(pair, top, null), cleared: null });
    const pbl = withCase([], { set: "sq1-pbl", layer: "top" }, "Jm");
    expect(withCaseChecked(pbl, { set: "sq1-pbl", layer: "bottom" }, "Adj").cleared).toBeNull();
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

  it("picks a PBL by its 3×3 name too, Makanaming first when both fit", () => {
    expect(matchTyped(pbl, "jb")).toMatchObject({ exact: { key: "Ja" }, candidates: [{ key: "Ja" }] });
    expect(matchTyped(pbl, "ub").exact?.key).toBe("Ur");
    expect(matchTyped(pbl, "UA").exact?.key).toBe("Ul");
    expect(matchTyped(pbl, "gc").exact?.key).toBe("Gol");
    expect(matchTyped(pbl, "nb").exact?.key).toBe("Nm");
    // Ja is a Makanaming name (3×3 Jb) and Jm's 3×3 name: Makanaming wins, but it isn't certain until Enter.
    expect(matchTyped(pbl, "ja").exact?.key).toBe("Ja");
    expect(keys(matchTyped(pbl, "ja").candidates)).toEqual(["Ja", "Jm"]);
    expect(keys(matchTyped(pbl, "u").candidates)).toEqual(["Ur", "Ul"]);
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
    // Only among the cases allowed.
    const allowed = obl.cases.filter((c) => c.key === "L" || c.key === "line");
    expect(keys(matchTyped(obl, "l", allowed).candidates)).toEqual(["line", "L"]);
    expect(matchTyped(obl, "lkite", allowed)).toEqual({ exact: null, candidates: [] });
  });
});

describe("COLL", () => {
  const { coll } = CASE_SETS;
  const keys = (cases: { key: string }[] | null) => cases?.map((c) => c.key) ?? null;
  const tagged = (oll: string | null, collKey: string | null = null) =>
    withCase(withCase(null, { set: "oll" }, oll), { set: "coll" }, collKey);

  it("comes up only after an OLL that leaves the cross oriented (21 to 27)", () => {
    for (const oll of ["21", "22", "23", "24", "25", "26", "27"]) expect(stepApplies(tagged(oll), { set: "coll" }), oll).toBe(true);
    for (const oll of ["skip", "1", "20", "28", "57"]) expect(stepApplies(tagged(oll), { set: "coll" }), oll).toBe(false);
    expect(stepApplies(null, { set: "coll" })).toBe(false);
    expect(stepApplies(null, { set: "pll" })).toBe(true);
  });

  it("offers only the OLL's corner orientation's cases", () => {
    expect(keys(allowedCases(tagged("21"), { set: "coll" }))).toEqual(["H1", "H2", "H3", "H4"]);
    expect(keys(allowedCases(tagged("22"), { set: "coll" }))).toEqual(["Pi1", "Pi2", "Pi3", "Pi4", "Pi5", "Pi6"]);
    expect(keys(allowedCases(tagged("26"), { set: "coll" }))).toEqual(["AS1", "AS2", "AS3", "AS4", "AS5", "AS6"]);
    expect(keys(allowedCases(tagged("27"), { set: "coll" }))).toEqual(["S1", "S2", "S3", "S4", "S5", "S6"]);
    expect(allowedCases(null, { set: "coll" })).toBeNull();
  });

  it("puts the PLLs a COLL should leave first, once there's a COLL", () => {
    expect(keys(expectedCases(tagged("22", "Pi3"), { set: "pll" }))).toEqual(["skip", "Ua", "Ub", "H", "Z"]);
    expect(expectedCases(tagged("22"), { set: "pll" })).toBeNull();
    expect(expectedCases(tagged("22", "Pi3"), { set: "oll" })).toBeNull();
  });

  it("clears the COLL when the OLL changes to one that can't lead to it, and says so", () => {
    expect(withCaseChecked(tagged("22", "Pi3"), { set: "oll" }, "33")).toEqual({ cases: tagged("33"), cleared: tagged(null, "Pi3")[0] });
    expect(withCaseChecked(tagged("22", "Pi3"), { set: "oll" }, "23").cleared?.case).toBe("Pi3");
    expect(withCaseChecked(tagged("22", "Pi3"), { set: "oll" }, "22").cleared).toBeNull();
    // Clearing the OLL leaves the COLL, which says what it was.
    expect(withCaseChecked(tagged("22", "Pi3"), { set: "oll" }, null).cleared).toBeNull();
    // A COLL for another OCLL clears the OLL instead.
    const other = withCaseChecked(tagged("22", "Pi3"), { set: "coll" }, "U5");
    expect(other.cleared?.set).toBe("oll");
    expect(caseFor(other.cases, { set: "oll" })).toBeUndefined();
    expect(caseFor(other.cases, { set: "coll" })?.case).toBe("U5");
    expect(withCaseChecked(tagged("23", "Pi3"), { set: "coll" }, "U5").cleared).toBeNull();
  });

  it("is typed by name, in any case", () => {
    expect(matchTyped(coll, "pi3").exact?.key).toBe("Pi3");
    expect(matchTyped(coll, "u5").exact?.key).toBe("U5");
    expect(matchTyped(coll, "AS2").exact?.key).toBe("AS2");
    expect(keys(matchTyped(coll, "s").candidates)).toEqual(["S1", "S2", "S3", "S4", "S5", "S6"]);
    expect(keys(matchTyped(coll, "a").candidates)).toEqual(["AS1", "AS2", "AS3", "AS4", "AS5", "AS6"]);
    // Within the OLL's group, "p" is already narrowed to Pi.
    expect(matchTyped(coll, "u5", allowedCases(tagged("22"), { set: "coll" }))).toEqual({ exact: null, candidates: [] });
    expect(caseDef("coll", "Pi3")?.name).toBe("COLL Pi3");
  });
});

describe("the cross", () => {
  const cross = { set: "cross" } as const;

  it("is saved as the face, with xcross only when it was one", () => {
    expect(withCase(null, cross, "D", "manual", { xcross: true })).toEqual([{ set: "cross", case: "D", source: "manual", xcross: true }]);
    expect(withCase(null, cross, "D", "manual", { xcross: false })).toEqual([{ set: "cross", case: "D", source: "manual" }]);
    expect(withCase(null, cross, "U")).toEqual([{ set: "cross", case: "U", source: "manual" }]);
    // Changing it replaces the x-cross too.
    expect(withCase(withCase(null, cross, "D", "manual", { xcross: true }), cross, "F")).toEqual([{ set: "cross", case: "F", source: "manual" }]);
    // Other sets can't be x-crosses.
    expect(withCase(null, { set: "oll" }, "27", "manual", { xcross: true })).toEqual([{ set: "oll", case: "27", source: "manual" }]);
    expect(withCaseChecked(null, cross, "B", "manual", { xcross: true })).toEqual({ cases: [{ set: "cross", case: "B", source: "manual", xcross: true }], cleared: null });
  });

  it("always comes up, first, and leaves the other steps alone", () => {
    expect(stepApplies(null, cross)).toBe(true);
    expect(allowedCases(null, cross)).toBeNull();
    const withCross = withCase(withCase(null, { set: "oll" }, "22"), cross, "D");
    expect(stepApplies(withCross, { set: "coll" })).toBe(true);
    expect(CASE_SETS.cross.cases.map((c) => c.key)).toEqual(["U", "D", "F", "B", "R", "L"]);
  });

  it("is typed by its color's first letter, or the face's", () => {
    const standard = { U: "white", D: "yellow", F: "green", B: "blue", R: "red", L: "orange" };
    expect(["w", "y", "g", "b", "r", "o"].map((letter) => crossFaceTyped(letter, standard))).toEqual(["U", "D", "F", "B", "R", "L"]);
    expect(crossFaceTyped("Y", standard)).toBe("D");
    // Face letters no color takes.
    expect(["u", "d", "f", "l"].map((letter) => crossFaceTyped(letter, standard))).toEqual(["U", "D", "F", "L"]);
    expect(crossFaceTyped("x", standard)).toBeNull();
    expect(crossFaceTyped("q", standard)).toBeNull();
    // Another scheme: yellow on top, so "y" is U and "w" is D.
    expect(crossFaceTyped("y", { ...standard, U: "yellow", D: "white" })).toBe("U");
    expect(crossFaceTyped("w", { ...standard, U: "yellow", D: "white" })).toBe("D");
  });
});

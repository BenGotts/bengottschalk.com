"use client";

import { Fragment, useEffect, useRef, useState } from "react";
import { FaXmark } from "react-icons/fa6";
import {
  allowedCases, CASE_SETS, caseFor, expectedCases, matchTyped, stepApplies, withCaseChecked, type CaseDef, type CaseExtra, type CaseStep, type SolveCase,
} from "@bengottschalk/timer-core/cases/sets";
import { crossFaceTyped } from "@bengottschalk/timer-core/cases/cross";
import { crossColorNames } from "@/lib/cases";
import type { ColorScheme } from "@/lib/colorSchemes";
import { isTextEntry } from "@/lib/useTimer";
import CasePicture from "./CasePicture";

interface Props {
  /** The picks to ask for, in order (OLL, COLL, PLL; Square-1's OBL top and bottom, then PBL). Steps that don't apply (COLL after most OLLs) are passed over. */
  steps: readonly CaseStep[];
  /** The solve's cases so far, to show what's picked. */
  cases: readonly SolveCase[] | null | undefined;
  /** The event's picture colors. */
  scheme: ColorScheme;
  /** Saves a pick (null: none for that step); for the cross, with whether it was an x-cross. */
  onPick: (step: CaseStep, key: string | null, extra?: CaseExtra) => void;
  /** Done with every step, or closed. */
  onClose: () => void;
  /** In a dialog the picker takes keys there; on the timer screen, only while no dialog is open. */
  inDialog?: boolean;
}

/** A button keeps focus after a click; let go of it so the space bar goes to the timer. */
const blur = (e: React.MouseEvent<HTMLButtonElement>) => e.currentTarget.blur();

/**
 * Picks a solve's cases, a set (and layer) at a time: a grid of case
 * pictures by group, or typed (an OLL's number, a PLL's or PBL's name, a
 * PBL's 3×3 name, an OBL's, a COLL's; "0" for a skip), Enter to pick what's
 * typed or go on without one, Escape to close. Only cases that go with the
 * other layer's are offered (Square-1's OBL: an L top leaves L and line), and
 * when just one does it's picked already (still as a manual pick, and
 * changeable). The cross is a color tile (typed by the color's first letter)
 * with an x-cross toggle ("x"). COLL comes up only after an OLL that leaves the cross
 * oriented, with that OLL's cases, and after a COLL the PLLs it should leave
 * come first. It never takes the space bar, so the timer can start the next
 * solve.
 */
export default function CasePicker({ steps, cases: savedCases, scheme, onPick, onClose, inDialog = false }: Props) {
  const [index, setIndex] = useState(0);
  const [typed, setTyped] = useState("");
  // Every case, not just the ones that go with the other layer's (to fix that one: picking one clears it).
  const [showAll, setShowAll] = useState(false);
  // Picks made here, over the saved cases until the save comes back, so the next step (COLL after an OLL) knows them.
  const [picks, setPicks] = useState<{ step: CaseStep; key: string | null; extra: CaseExtra }[]>([]);
  const cases = picks.reduce<readonly SolveCase[] | null | undefined>((so, p) => withCaseChecked(so, p.step, p.key, "manual", p.extra).cases, savedCases);
  // For the cross: whether it was an x-cross, saved with the color picked.
  const [xcross, setXcross] = useState(() => caseFor(savedCases, { set: "cross" })?.xcross === true);
  const colorNames = crossColorNames(scheme);
  const colorByKey: Partial<Record<string, string>> = colorNames;
  const step = steps[index];
  const set = step ? CASE_SETS[step.set] : null;
  const picked = step ? caseFor(cases, step)?.case : undefined;
  const fits = step ? allowedCases(cases, step) : null;
  const allowed = showAll ? null : fits;
  const match = set ? matchTyped(set, typed, allowed) : null;
  const onlyOne = allowed?.length === 1 ? allowed[0].key : null;
  // The steps that come up (this one, even if it no longer would), for "2 of 3".
  const shown = steps.filter((s, i) => i === index || stepApplies(cases, s));
  const position = shown.indexOf(step) + 1;
  const last = position >= shown.length;

  /** On to the next step that comes up given `so` (the cases with this step's pick), or done. */
  const advance = (so: readonly SolveCase[] | null | undefined) => {
    setTyped("");
    setShowAll(false);
    const after = steps.findIndex((s, i) => i > index && stepApplies(so, s));
    if (after < 0) onClose();
    else setIndex(after);
  };
  const next = () => advance(cases);
  const pick = (key: string | null) => {
    if (!step) return;
    const extra: CaseExtra = step.set === "cross" ? { xcross } : {};
    onPick(step, key, extra);
    setPicks([...picks, { step, key, extra }]);
    advance(withCaseChecked(cases, step, key, "manual", extra).cases);
  };

  // The latest of everything the key handler needs, so it's bound once.
  const latest = useRef({ set, allowed, typed, match, pick, next, onClose, colorNames });
  useEffect(() => {
    latest.current = { set, allowed, typed, match, pick, next, onClose, colorNames };
  });

  // The one case that can go with the other layer's: picked already, but the step still shows so it can be seen.
  // Once per step and case, not again while the save is on its way.
  const preselect = step && onlyOne !== null && picked === undefined ? onlyOne : null;
  const preselected = useRef<string | null>(null);
  useEffect(() => {
    const id = step && preselect !== null ? `${index}/${step.set}/${step.layer ?? ""}/${preselect}` : null;
    if (!step || preselect === null || preselected.current === id) return;
    preselected.current = id;
    onPick(step, preselect);
  }, [index, step, preselect, onPick]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.repeat || isTextEntry(e.target)) return;
      if (!inDialog && document.querySelector("dialog[open]")) return;
      const { set: current, allowed: only, typed: text, match: matched, pick: choose, next: skip, onClose: close, colorNames: names } = latest.current;
      if (!current) return;
      if (e.key === "Escape") {
        // In a dialog, Escape closes the dialog itself.
        if (inDialog) return;
        e.preventDefault();
        close();
      } else if (e.key === "Enter") {
        e.preventDefault();
        if (text === "") skip();
        else if (matched?.exact) choose(matched.exact.key);
      } else if (e.key === "Backspace") {
        e.preventDefault();
        setTyped(text.slice(0, -1));
      } else if (current.id === "cross" && /^[a-z]$/i.test(e.key)) {
        // The cross: "x" for an x-cross, a color's first letter (or a face's) for the color.
        e.preventDefault();
        if (e.key.toLowerCase() === "x") setXcross((on) => !on);
        else {
          const face = crossFaceTyped(e.key, names);
          if (face) choose(face);
        }
      } else if (/^[a-z0-9]$/i.test(e.key)) {
        e.preventDefault();
        // What's typed so far plus this key, or (when that names nothing) this key on its own.
        for (const attempt of [text + e.key, e.key]) {
          const found = matchTyped(current, attempt, only);
          if (found.candidates.length === 0) continue;
          // Picked as soon as nothing longer could follow (OLL 6, PLL T); otherwise wait for more, or Enter.
          if (found.exact && found.candidates.length === 1) choose(found.exact.key);
          else setTyped(attempt);
          return;
        }
        setTyped("");
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [inDialog]);

  if (!step || !set) return null;
  const hint = match && match.candidates.length > 0 ? new Set(match.candidates.map((c) => c.key)) : null;
  const offered = allowed ? new Set(allowed.map((c) => c.key)) : null;
  const other = step.layer && fits ? caseFor(cases, { set: step.set, layer: step.layer === "top" ? "bottom" : "top" }) : undefined;
  const oll = step.set === "coll" && fits ? caseFor(cases, { set: "oll" }) : undefined;
  // After a COLL, the PLLs it should leave, ahead of the rest.
  const expected = expectedCases(cases, step);
  const groups: { id: string; name: string; cases: readonly CaseDef[] }[] = [
    ...(expected ? [{ id: "expected", name: "After COLL: edges only, or a skip", cases: expected }] : []),
    ...set.groups.map((group) => ({ id: group.id, name: group.name, cases: set.cases.filter((c) => c.group === group.id && !expected?.includes(c)) })),
  ];
  const showAllButton = (
    <button type="button" className="link" onClick={(e) => { blur(e); setShowAll(!showAll); setTyped(""); }}>
      {showAll ? "Show only those" : "Show all"}
    </button>
  );

  return (
    <div className="flex min-h-0 flex-col gap-2" data-testid="case-picker">
      <div className="flex shrink-0 items-center gap-2">
        <h3 className="font-semibold">{set.name}{step.layer && ` (${step.layer})`}</h3>
        {shown.length > 1 && <span className="text-xs text-muted">{position} of {shown.length}</span>}
        {set.id === "cross" ? (
          <label className="flex cursor-pointer items-center gap-1.5 text-sm">
            <input type="checkbox" className="toggle toggle-xs toggle-primary" checked={xcross} onChange={(e) => setXcross(e.target.checked)} />
            X-cross <kbd className="kbd kbd-xs hidden lg:inline-flex">x</kbd>
          </label>
        ) : (
          <span className="timer-digits min-w-12 rounded-field bg-base-300 px-2 py-0.5 text-sm" aria-live="polite" title="Type a case">
            {typed || <span className="text-muted">{set.typeHint}…</span>}
          </span>
        )}
        <span className="ml-auto" />
        <button type="button" className="btn btn-ghost btn-xs" onClick={(e) => { blur(e); next(); }}>
          {step.set === "coll" ? "No COLL" : last ? "Done" : "Next"} <kbd className="kbd kbd-xs hidden lg:inline-flex">Enter</kbd>
        </button>
        {!inDialog && (
          <button type="button" className="btn btn-ghost btn-xs btn-square" onClick={(e) => { blur(e); onClose(); }} aria-label="Close" title="Close (Esc)">
            <FaXmark aria-hidden />
          </button>
        )}
      </div>
      {other && (
        <p className="shrink-0 text-xs text-muted">
          {showAll
            ? <>Cases that can’t go with {other.case === "oriented" ? "an oriented" : other.case} on the {other.layer} are dimmed; picking one clears the {other.layer}.</>
            : <>Only the {fits!.length === 1 ? "case" : `${fits!.length} cases`} that can go with {other.case === "oriented" ? "an oriented" : other.case} on the {other.layer}.</>}
          {" "}
          {showAllButton}
        </p>
      )}
      {oll && (
        <p className="shrink-0 text-xs text-muted">
          {showAll
            ? <>COLLs for other OLLs than {oll.case} are dimmed; picking one clears the OLL.</>
            : <>The COLLs for OLL {oll.case}. Enter if you didn’t do one.</>}
          {" "}
          {showAllButton}
        </p>
      )}
      <div className="min-h-0 overflow-y-auto overscroll-contain pr-1">
        {groups.map((group) => {
          const inGroup = group.cases.filter((c) => !offered || offered.has(c.key));
          if (inGroup.length === 0) return null;
          return (
            <Fragment key={group.id}>
              <div className="mt-1 mb-0.5 text-xs text-muted">{group.name}</div>
              <div className="flex flex-wrap gap-1">
                {inGroup.map((def) => {
                  const chosen = picked === def.key;
                  const dim = (hint !== null && !hint.has(def.key)) || (showAll && fits !== null && !fits.includes(def));
                  return (
                    <button
                      key={def.id}
                      type="button"
                      className={`flex w-14 flex-col items-center rounded-field border p-0.5 text-[0.6875rem] leading-tight transition-opacity ${chosen ? "border-primary bg-primary/15" : "border-transparent hover:bg-base-300"} ${dim ? "opacity-30" : ""}`}
                      aria-pressed={chosen}
                      title={set.id === "cross" ? `${colorByKey[def.key] ?? def.key} cross (${def.key} in the scramble)` : def.nickname ? `${def.name} (${def.nickname})` : def.name}
                      onClick={(e) => { blur(e); pick(def.key); }}
                    >
                      <CasePicture set={set} def={def} layer={step.layer} scheme={scheme} className="size-11" />
                      <span className={set.id === "cross" ? "capitalize" : undefined}>{set.id === "cross" ? colorByKey[def.key] ?? def.key : def.group === "skip" ? "Skip" : def.key}{def.aliases && <span className="text-muted"> {def.aliases[0]}</span>}</span>
                    </button>
                  );
                })}
              </div>
            </Fragment>
          );
        })}
      </div>
    </div>
  );
}

"use client";

import { memo, useMemo, useState } from "react";
import { CASE_SETS, caseSetsLabel, pairedSets, type CaseSet, type CaseStep } from "@bengottschalk/timer-core/cases/sets";
import {
  casePairStats, caseSetStats, collPllStats, crossStats, parityStats, type CaseCount, type CasePairCount, type CasePairStats, type CaseSetStats, type CollPllStats,
  type CrossStats, type ParityStats,
} from "@bengottschalk/timer-core/cases/stats";
import { crossColorNames, faceColor } from "@/lib/cases";
import type { Solve } from "@bengottschalk/timer-core/solve";
import type { Precision } from "@bengottschalk/timer-core/time";
import type { ColorScheme } from "@/lib/colorSchemes";
import { formatMean } from "@/lib/format";
import CasePicture from "./CasePicture";
import Modal from "./Modal";

interface Props {
  eventId: string;
  /** The event's case steps (cross, OLL, COLL, PLL; Square-1's OBL and PBL top and bottom). */
  steps: readonly CaseStep[];
  /** The solves the stats are worked out from (the session, filtered). */
  solves: Solve[];
  precision: Precision;
  /** The event's picture colors. */
  scheme: ColorScheme;
  /** Whether the picker is on (the card shows even before anything is tagged). */
  asking: boolean;
}

const stepLabel = (step: CaseStep) => `${CASE_SETS[step.set].name}${step.layer ? ` (${step.layer})` : ""}`;
const percent = (share: number) => `${(share * 100).toFixed(share > 0 && share < 0.1 ? 1 : 0)}%`;

/**
 * Case stats under the session's stats: how many solves are tagged and how
 * many cases have come up, opening a table of every case (and, for
 * Square-1, of the pairs the two layers make and how often it had parity;
 * with COLL, how often the PLL after it was one it should leave).
 */
function CaseStats({ eventId, steps, solves, precision, scheme, asking }: Props) {
  const [open, setOpen] = useState(false);
  const all = useMemo(() => steps.map((step) => ({ step, stats: caseSetStats(solves, CASE_SETS[step.set], step.layer) })), [steps, solves]);
  const pairs = useMemo(() => pairedSets(steps).map((set) => ({ set, stats: casePairStats(solves, set) })), [steps, solves]);
  const parity = useMemo(() => pairedSets(steps).filter((set) => set.parity).map((set) => ({ set, stats: parityStats(solves, set) })), [steps, solves]);
  const cross = useMemo(() => (steps.some((step) => step.set === "cross") ? crossStats(solves) : null), [steps, solves]);
  const afterColl = useMemo(() => (steps.some((step) => step.set === "coll") && steps.some((step) => step.set === "pll") ? collPllStats(solves) : null), [steps, solves]);
  if (!asking && all.every(({ stats }) => stats.tagged === 0)) return null;
  const title = `${caseSetsLabel(steps)} cases`;

  return (
    <div className="mt-3 rounded-box bg-base-200 p-3 text-sm">
      <div className="flex items-center justify-between gap-2">
        <span className="text-muted">{title}</span>
        <button type="button" className="btn btn-ghost btn-xs" onClick={() => setOpen(true)}>Details</button>
      </div>
      <ul className="timer-digits mt-1 space-y-0.5">
        {all.map(({ step, stats }) => (
          <li key={stepLabel(step)} className="flex justify-between">
            <span className="text-muted">{stepLabel(step)}</span>
            {step.set === "cross" && cross
              ? <span>{cross.tagged} tagged{cross.xcrossRate !== null && ` · ${percent(cross.xcrossRate)} x-cross`}</span>
              : <span>{stats.tagged} tagged · {stats.cases.length - stats.unseen.length}/{stats.cases.length} seen</span>}
          </li>
        ))}
        {parity.map(({ set, stats }) => stats.tagged > 0 && (
          <li key={`${set.id}-parity`} className="flex justify-between">
            <span className="text-muted">Parity</span>
            <span>{stats.parity.count}/{stats.tagged} · {percent(stats.rate ?? 0)}</span>
          </li>
        ))}
        {afterColl && afterColl.tagged > 0 && (
          <li className="flex justify-between" title="Solves with a COLL whose PLL was edges only (Ua, Ub, H, Z) or a skip">
            <span className="text-muted">PLL after COLL</span>
            <span>{afterColl.expected.count}/{afterColl.tagged} EPLL · {percent(afterColl.skipRate ?? 0)} skip</span>
          </li>
        )}
      </ul>
      <Modal open={open} onClose={() => setOpen(false)} title={title} wide>
        <CaseStatsDetails eventId={eventId} all={all} pairs={pairs} parity={parity} afterColl={afterColl} cross={cross} precision={precision} scheme={scheme} />
      </Modal>
    </div>
  );
}

type Sort = "case" | "count" | "slowest" | "under";

const SORT_ORDER: readonly Sort[] = ["case", "count", "slowest", "under"];
const isSort = (value: string): value is Sort => SORT_ORDER.some((sort) => sort === value);

const SORTS: Record<Sort, { label: string; compare: (a: CaseCount, b: CaseCount) => number }> = {
  case: { label: "Case", compare: () => 0 },
  count: { label: "Most seen", compare: (a, b) => b.count - a.count },
  slowest: { label: "Slowest", compare: (a, b) => (b.meanMs ?? -1) - (a.meanMs ?? -1) },
  // Seen least often for how likely it is.
  under: { label: "Least seen for its odds", compare: (a, b) => a.frequency / a.case.probability - b.frequency / b.case.probability },
};

type PairSort = "count" | "slowest" | "under";

const PAIR_SORTS: Record<PairSort, (a: CasePairCount, b: CasePairCount) => number> = {
  count: () => 0,
  slowest: (a, b) => (b.meanMs ?? -1) - (a.meanMs ?? -1),
  under: (a, b) => a.frequency / a.pair.probability - b.frequency / b.pair.probability,
};

type Tab =
  | { kind: "step"; label: string; entry: { step: CaseStep; stats: CaseSetStats } }
  | { kind: "pairs"; label: string; entry: { set: CaseSet; stats: CasePairStats } }
  | { kind: "parity"; label: string; entry: { set: CaseSet; stats: ParityStats } }
  | { kind: "afterColl"; label: string; stats: CollPllStats };

function CaseStatsDetails({ eventId, all, pairs, parity, afterColl, cross, precision, scheme }: {
  eventId: string;
  all: { step: CaseStep; stats: CaseSetStats }[];
  pairs: { set: CaseSet; stats: CasePairStats }[];
  parity: { set: CaseSet; stats: ParityStats }[];
  afterColl: CollPllStats | null;
  cross: CrossStats | null;
  precision: Precision;
  scheme: ColorScheme;
}) {
  const [tab, setTab] = useState(0);
  const [sort, setSort] = useState<Sort>("case");
  const tabs: Tab[] = [
    ...all.map((entry): Tab => ({ kind: "step", label: stepLabel(entry.step), entry })),
    ...pairs.map((entry): Tab => ({ kind: "pairs", label: `${entry.set.name} pairs`, entry })),
    ...parity.map((entry): Tab => ({ kind: "parity", label: "Parity", entry })),
    ...(afterColl ? [{ kind: "afterColl", label: "PLL after COLL", stats: afterColl } as const] : []),
  ];
  const current = Math.min(tab, tabs.length - 1);
  const shown = tabs[current];
  const onPairs = shown.kind === "pairs";

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <div role="tablist" className="tabs tabs-box tabs-sm">
          {tabs.map(({ label }, i) => (
            <button key={label} type="button" role="tab" className={`tab ${i === current ? "tab-active" : ""}`} aria-selected={i === current} onClick={() => setTab(i)}>
              {label}
            </button>
          ))}
        </div>
        {((shown.kind === "step" && shown.entry.step.set !== "cross") || onPairs) && <label className="ml-auto flex items-center gap-2 text-sm">
          <span className="text-muted">Sort</span>
          {/* Pairs have no order of their own, so "Case" sorts them by most seen. */}
          <select className="select select-sm w-auto" value={onPairs && sort === "case" ? "count" : sort} onChange={(e) => isSort(e.target.value) && setSort(e.target.value)}>
            {SORT_ORDER.filter((key) => !onPairs || key !== "case").map((key) => <option key={key} value={key}>{SORTS[key].label}</option>)}
          </select>
        </label>}
      </div>
      {shown.kind === "step" && shown.entry.step.set === "cross" && cross && <CrossDetails eventId={eventId} stats={cross} precision={precision} scheme={scheme} />}
      {shown.kind === "step" && shown.entry.step.set !== "cross" && <StepDetails eventId={eventId} {...shown.entry} sort={sort} precision={precision} scheme={scheme} />}
      {shown.kind === "pairs" && <PairDetails eventId={eventId} {...shown.entry} sort={sort === "case" ? "count" : sort} precision={precision} />}
      {shown.kind === "parity" && <ParityDetails eventId={eventId} {...shown.entry} precision={precision} />}
      {shown.kind === "afterColl" && <AfterCollDetails eventId={eventId} stats={shown.stats} precision={precision} />}
    </div>
  );
}

function StepDetails({ eventId, step, stats, sort, precision, scheme }: { eventId: string; step: CaseStep; stats: CaseSetStats; sort: Sort; precision: Precision; scheme: ColorScheme }) {
  const set = CASE_SETS[step.set];
  const seen = stats.cases.filter((c) => c.count > 0).toSorted(SORTS[sort].compare);

  return (
    <>
      <p className="text-xs text-muted">
        {stats.tagged} {stats.tagged === 1 ? "solve has its" : "solves have their"} {stepLabel(step)} case tagged. “Seen” is each case’s share of them, beside how often it comes up at random.
        Times are whole solves (the timer doesn’t split steps), without DNFs.
      </p>
      {seen.length > 0 && (
        <div className="max-h-[50dvh] overflow-y-auto">
          <table className="table table-xs">
            <thead>
              <tr>
                <th scope="col"><span className="sr-only">Picture</span></th>
                <th scope="col">Case</th>
                <th scope="col" className="text-right">Solves</th>
                <th scope="col" className="text-right">Seen</th>
                <th scope="col" className="text-right">Expected</th>
                <th scope="col" className="text-right">Mean (whole solve)</th>
              </tr>
            </thead>
            <tbody className="timer-digits">
              {seen.map((c) => (
                <tr key={c.case.id}>
                  <td className="w-10"><CasePicture set={set} def={c.case} layer={step.layer} scheme={scheme} className="size-8" /></td>
                  <td className="font-sans">{c.case.name}{c.case.nickname && <span className="text-muted"> · {c.case.nickname}</span>}</td>
                  <td className="text-right">{c.count}</td>
                  <td className={`text-right ${c.frequency < c.case.probability * 0.5 ? "text-warning" : ""}`}>{percent(c.frequency)}</td>
                  <td className="text-right text-muted">{percent(c.case.probability)}</td>
                  <td className="text-right">{formatMean(eventId, c.meanMs, precision)}{c.dnfs > 0 && <span className="text-muted"> ({c.dnfs} DNF)</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {stats.unseen.length > 0 && (
        <div>
          <div className="mb-1 text-xs text-muted">Not seen yet ({stats.unseen.length})</div>
          <div className="flex flex-wrap gap-1">
            {stats.unseen.map((def) => (
              <span key={def.id} className="flex w-11 flex-col items-center text-[0.625rem] leading-tight text-muted" title={def.name}>
                <CasePicture set={set} def={def} layer={step.layer} scheme={scheme} className="size-9" />
                {def.group === "skip" ? "Skip" : def.key}
              </span>
            ))}
          </div>
        </div>
      )}
    </>
  );
}

/** Stats by the pair a solve's top and bottom cases make, from solves with both tagged. */
function PairDetails({ eventId, set, stats, sort, precision }: { eventId: string; set: CaseSet; stats: CasePairStats; sort: PairSort; precision: Precision }) {
  const sorted = stats.pairs.toSorted(PAIR_SORTS[sort]);
  return (
    <>
      <p className="text-xs text-muted">
        {stats.tagged} {stats.tagged === 1 ? "solve has" : "solves have"} both layers’ {set.name} cases tagged; the two make a pair (top/bottom{set.id === "sq1-obl" ? ", either way round" : ""}).
        “Seen” is each pair’s share of them, beside how often it comes up at random. Times are whole solves, without DNFs.
      </p>
      {sorted.length > 0 && (
        <div className="max-h-[50dvh] overflow-y-auto">
          <table className="table table-xs">
            <thead>
              <tr>
                <th scope="col">Pair</th>
                <th scope="col" className="text-right">Solves</th>
                <th scope="col" className="text-right">Seen</th>
                <th scope="col" className="text-right">Expected</th>
                <th scope="col" className="text-right">Mean (whole solve)</th>
              </tr>
            </thead>
            <tbody className="timer-digits">
              {sorted.map((p) => (
                <tr key={p.pair.name}>
                  <td className="font-sans">{p.pair.name}{p.pair.note && <span className="text-muted"> · {p.pair.note}</span>}</td>
                  <td className="text-right">{p.count}</td>
                  <td className="text-right">{percent(p.frequency)}</td>
                  <td className="text-right text-muted">{percent(p.pair.probability)}</td>
                  <td className="text-right">{formatMean(eventId, p.meanMs, precision)}{p.dnfs > 0 && <span className="text-muted"> ({p.dnfs} DNF)</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}

/**
 * How often the puzzle had parity, worked out from the two layers' cases
 * (whether CSP was traced, mistraced or not done doesn't matter: the PBL
 * shows what the puzzle had).
 */
function ParityDetails({ eventId, set, stats, precision }: { eventId: string; set: CaseSet; stats: ParityStats; precision: Precision }) {
  const rows = [{ label: "Parity", count: stats.parity }, { label: "No parity", count: stats.noParity }];
  return (
    <>
      <p className="text-xs text-muted">
        {stats.tagged} {stats.tagged === 1 ? "solve has" : "solves have"} both layers’ {set.name} cases tagged, which say whether the puzzle had parity
        (one layer’s case has parity and the other’s doesn’t). A random cube shape has it half the time; tracing CSP is what brings that down.
        Times are whole solves, without DNFs.
      </p>
      {stats.tagged > 0 && (
        <table className="table table-xs">
          <thead>
            <tr>
              <th scope="col"><span className="sr-only">Parity</span></th>
              <th scope="col" className="text-right">Solves</th>
              <th scope="col" className="text-right">Share</th>
              <th scope="col" className="text-right">At random</th>
              <th scope="col" className="text-right">Mean (whole solve)</th>
            </tr>
          </thead>
          <tbody className="timer-digits">
            {rows.map(({ label, count }) => (
              <tr key={label}>
                <td className="font-sans">{label}</td>
                <td className="text-right">{count.count}</td>
                <td className="text-right">{percent(count.count / stats.tagged)}</td>
                <td className="text-right text-muted">50%</td>
                <td className="text-right">{formatMean(eventId, count.meanMs, precision)}{count.dnfs > 0 && <span className="text-muted"> ({count.dnfs} DNF)</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}

/** The cross: how often each color was used and how it went, and x-crosses against not. */
function CrossDetails({ eventId, stats, precision, scheme }: { eventId: string; stats: CrossStats; precision: Precision; scheme: ColorScheme }) {
  const names = crossColorNames(scheme);
  const used = stats.faces.filter((face) => face.count > 0);
  const mean = (count: { meanMs: number | null; dnfs: number }) => (
    <>{formatMean(eventId, count.meanMs, precision)}{count.dnfs > 0 && <span className="text-muted"> ({count.dnfs} DNF)</span>}</>
  );
  return (
    <>
      <p className="text-xs text-muted">
        {stats.tagged} {stats.tagged === 1 ? "solve has its" : "solves have their"} cross tagged. Colors are your cube’s, saved as the face they were on
        in the scramble. Times are whole solves (the timer doesn’t split steps), without DNFs.
      </p>
      {used.length > 0 && (
        <table className="table table-xs">
          <thead>
            <tr>
              <th scope="col">Cross</th>
              <th scope="col" className="text-right">Solves</th>
              <th scope="col" className="text-right">Share</th>
              <th scope="col" className="text-right">X-crosses</th>
              <th scope="col" className="text-right">Mean (whole solve)</th>
            </tr>
          </thead>
          <tbody className="timer-digits">
            {used.map((face) => (
              <tr key={face.face}>
                <td className="font-sans">
                  <span className="mr-1.5 inline-block size-3 rounded-sm align-[-1px] ring-1 ring-base-content/20" style={{ backgroundColor: faceColor(scheme, face.face) }} />
                  <span className="capitalize">{names[face.face]}</span>
                </td>
                <td className="text-right">{face.count}</td>
                <td className="text-right">{percent(face.frequency)}</td>
                <td className="text-right">{face.xcrosses > 0 ? `${face.xcrosses} · ${percent(face.xcrosses / face.count)}` : "–"}</td>
                <td className="text-right">{mean(face)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {stats.tagged > 0 && (
        <table className="table table-xs">
          <thead>
            <tr>
              <th scope="col"><span className="sr-only">X-cross</span></th>
              <th scope="col" className="text-right">Solves</th>
              <th scope="col" className="text-right">Share</th>
              <th scope="col" className="text-right">Mean (whole solve)</th>
            </tr>
          </thead>
          <tbody className="timer-digits">
            {[{ label: "X-cross", count: stats.xcross }, { label: "Cross only", count: stats.noXcross }].map(({ label, count }) => (
              <tr key={label}>
                <td className="font-sans">{label}</td>
                <td className="text-right">{count.count}</td>
                <td className="text-right">{percent(count.count / stats.tagged)}</td>
                <td className="text-right">{mean(count)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}

/**
 * After a COLL, how often the PLL was one it should leave (edges only, or a
 * skip) against anything else: how often the COLL went wrong.
 */
function AfterCollDetails({ eventId, stats, precision }: { eventId: string; stats: CollPllStats; precision: Precision }) {
  const rows = [
    { label: "Edges only (Ua, Ub, H, Z) or a skip", count: stats.expected, random: "100%" },
    { label: "… of which a skip", count: stats.skip, random: percent(1 / 12) },
    { label: "Any other PLL", count: stats.other, random: "0%" },
  ];
  return (
    <>
      <p className="text-xs text-muted">
        {stats.tagged} {stats.tagged === 1 ? "solve has" : "solves have"} a COLL and a PLL tagged. A COLL done right solves the corners, leaving an
        edges-only PLL or (1 time in 12) a skip; any other PLL means it went wrong. Times are whole solves, without DNFs.
      </p>
      {stats.tagged > 0 && (
        <table className="table table-xs">
          <thead>
            <tr>
              <th scope="col">PLL</th>
              <th scope="col" className="text-right">Solves</th>
              <th scope="col" className="text-right">Share</th>
              <th scope="col" className="text-right">If every COLL is right</th>
              <th scope="col" className="text-right">Mean (whole solve)</th>
            </tr>
          </thead>
          <tbody className="timer-digits">
            {rows.map(({ label, count, random }) => (
              <tr key={label}>
                <td className="font-sans">{label}</td>
                <td className="text-right">{count.count}</td>
                <td className="text-right">{percent(count.count / stats.tagged)}</td>
                <td className="text-right text-muted">{random}</td>
                <td className="text-right">{formatMean(eventId, count.meanMs, precision)}{count.dnfs > 0 && <span className="text-muted"> ({count.dnfs} DNF)</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}

// Memoized: the timer screen re-renders on every timer phase change, and this needn't.
export default memo(CaseStats);

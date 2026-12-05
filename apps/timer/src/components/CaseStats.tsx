"use client";

import { memo, useMemo, useState } from "react";
import type { Face } from "@bengottschalk/timer-core/cases/cube";
import { CASE_SETS, type CaseStep } from "@bengottschalk/timer-core/cases/sets";
import { caseSetStats, type CaseCount, type CaseSetStats } from "@bengottschalk/timer-core/cases/stats";
import type { Solve } from "@bengottschalk/timer-core/solve";
import type { Precision } from "@bengottschalk/timer-core/time";
import { formatMean } from "@/lib/format";
import CaseImage from "./CaseImage";
import Modal from "./Modal";

interface Props {
  eventId: string;
  /** The event's case steps (OLL, PLL). */
  steps: readonly CaseStep[];
  /** The solves the stats are worked out from (the session, filtered). */
  solves: Solve[];
  precision: Precision;
  colors: Record<Face, string>;
  /** Whether the picker is on (the card shows even before anything is tagged). */
  asking: boolean;
}

const stepLabel = (step: CaseStep) => `${CASE_SETS[step.set].name}${step.layer ? ` (${step.layer})` : ""}`;
const percent = (share: number) => `${(share * 100).toFixed(share > 0 && share < 0.1 ? 1 : 0)}%`;

/**
 * Last-layer case stats under the session's stats: how many solves are
 * tagged and how many cases have come up, opening a table of every case.
 */
function CaseStats({ eventId, steps, solves, precision, colors, asking }: Props) {
  const [open, setOpen] = useState(false);
  const all = useMemo(() => steps.map((step) => ({ step, stats: caseSetStats(solves, CASE_SETS[step.set], step.layer) })), [steps, solves]);
  if (!asking && all.every(({ stats }) => stats.tagged === 0)) return null;

  return (
    <div className="mt-3 rounded-box bg-base-200 p-3 text-sm">
      <div className="flex items-center justify-between gap-2">
        <span className="text-muted">Last-layer cases</span>
        <button type="button" className="btn btn-ghost btn-xs" onClick={() => setOpen(true)}>Details</button>
      </div>
      <ul className="timer-digits mt-1 space-y-0.5">
        {all.map(({ step, stats }) => (
          <li key={stepLabel(step)} className="flex justify-between">
            <span className="text-muted">{stepLabel(step)}</span>
            <span>{stats.tagged} tagged · {stats.cases.length - stats.unseen.length}/{stats.cases.length} seen</span>
          </li>
        ))}
      </ul>
      <Modal open={open} onClose={() => setOpen(false)} title="Last-layer cases" wide>
        <CaseStatsDetails eventId={eventId} all={all} precision={precision} colors={colors} />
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

function CaseStatsDetails({ eventId, all, precision, colors }: { eventId: string; all: { step: CaseStep; stats: CaseSetStats }[]; precision: Precision; colors: Record<Face, string> }) {
  const [tab, setTab] = useState(0);
  const [sort, setSort] = useState<Sort>("case");
  const { step, stats } = all[Math.min(tab, all.length - 1)];
  const set = CASE_SETS[step.set];
  const seen = stats.cases.filter((c) => c.count > 0).toSorted(SORTS[sort].compare);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <div role="tablist" className="tabs tabs-box tabs-sm">
          {all.map((entry, i) => (
            <button key={stepLabel(entry.step)} type="button" role="tab" className={`tab ${i === tab ? "tab-active" : ""}`} aria-selected={i === tab} onClick={() => setTab(i)}>
              {stepLabel(entry.step)}
            </button>
          ))}
        </div>
        <label className="ml-auto flex items-center gap-2 text-sm">
          <span className="text-muted">Sort</span>
          <select className="select select-sm w-auto" value={sort} onChange={(e) => isSort(e.target.value) && setSort(e.target.value)}>
            {SORT_ORDER.map((key) => <option key={key} value={key}>{SORTS[key].label}</option>)}
          </select>
        </label>
      </div>
      <p className="text-xs text-muted">
        {stats.tagged} {stats.tagged === 1 ? "solve has its" : "solves have their"} {set.name} case tagged. “Seen” is each case’s share of them, beside how often it comes up at random.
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
                  <td className="w-10"><CaseImage def={c.case} picture={set.picture} colors={colors} className="size-8" /></td>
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
                <CaseImage def={def} picture={set.picture} colors={colors} className="size-9" />
                {def.key === "skip" ? "Skip" : def.key}
              </span>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

// Memoized: the timer screen re-renders on every timer phase change, and this needn't.
export default memo(CaseStats);

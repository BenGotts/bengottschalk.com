"use client";

import { memo } from "react";
import { caseGroups, type CaseSet } from "@bengottschalk/timer-core/caseTrainer";

/** Which of a set's cases to practise: whole groups or single cases. */
function CasePicker({ set, practised, onChange }: { set: CaseSet; practised: readonly string[]; onChange: (ids: string[]) => void }) {
  const chosen = new Set(practised);
  const toggle = (ids: string[], on: boolean) => {
    const next = new Set(practised);
    for (const id of ids) {
      if (on) next.add(id);
      else next.delete(id);
    }
    // Kept in the set's order whatever order they're picked in.
    onChange(set.cases.filter((c) => next.has(c.id)).map((c) => c.id));
  };

  return (
    <section aria-label="Cases to practise">
      <div className="mb-2 flex items-center justify-between gap-2">
        <h2 className="font-semibold">Cases <span className="text-sm font-normal text-muted">{practised.length} of {set.cases.length}</span></h2>
        <div className="flex gap-1">
          <button type="button" className="btn btn-ghost btn-xs" onClick={() => toggle(set.cases.map((c) => c.id), true)}>All</button>
          <button type="button" className="btn btn-ghost btn-xs" onClick={() => toggle(set.cases.map((c) => c.id), false)}>None</button>
        </div>
      </div>
      <p className="mb-3 text-sm text-muted">{set.description}</p>
      <div className="flex flex-col gap-3">
        {caseGroups(set).map(({ group, cases }) => {
          const ids = cases.map((c) => c.id);
          const count = ids.filter((id) => chosen.has(id)).length;
          return (
            <div key={group}>
              <label className="mb-1 flex cursor-pointer items-center gap-2 text-sm font-medium">
                <input
                  type="checkbox"
                  className="checkbox checkbox-xs"
                  checked={count === ids.length}
                  ref={(el) => {
                    if (el) el.indeterminate = count > 0 && count < ids.length;
                  }}
                  onChange={(e) => toggle(ids, e.target.checked)}
                />
                {group} <span className="text-xs font-normal text-muted">{count}/{ids.length}</span>
              </label>
              <div className="flex flex-wrap gap-1">
                {cases.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    className={`btn btn-xs ${chosen.has(item.id) ? "btn-primary" : "btn-ghost border-base-300"}`}
                    aria-pressed={chosen.has(item.id)}
                    title={item.algs[0]}
                    onClick={() => toggle([item.id], !chosen.has(item.id))}
                  >
                    {item.name}
                  </button>
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}

export default memo(CasePicker);

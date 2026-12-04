"use client";

import { Fragment, memo, useState } from "react";
import { DEFAULT_PIN_ORDER, parsePinOrder, PIN_ORDER_PRESETS, sevenSimulScramble, sevenSimulSteps } from "@/lib/clockSimul";
import Modal from "./Modal";

/** Clock: write scrambles as 7-simul, in the solver's own pin order. */
function SevenSimulDialog({ open, enabled, pinOrder, scramble, onClose, onSave }: {
  open: boolean;
  enabled: boolean;
  pinOrder: string;
  /** The current WCA clock scramble, to preview. */
  scramble: string | null;
  onClose: () => void;
  onSave: (enabled: boolean, pinOrder: string) => void;
}) {
  return (
    <Modal open={open} onClose={onClose} title="7-simul scrambles">
      {/* Mounted only while open, so each opening starts from what's saved. */}
      {open && <SevenSimulForm enabled={enabled} pinOrder={pinOrder} scramble={scramble} onSave={onSave} />}
    </Modal>
  );
}

function SevenSimulForm({ enabled, pinOrder, scramble, onSave }: { enabled: boolean; pinOrder: string; scramble: string | null; onSave: (enabled: boolean, pinOrder: string) => void }) {
  const [on, setOn] = useState(enabled);
  const [text, setText] = useState(pinOrder);
  const order = parsePinOrder(text);
  const preview = order.ok && scramble ? sevenSimulScramble(scramble, text) : null;
  const canSave = !on || order.ok;

  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (canSave) onSave(on, order.ok ? order.tokens.map((t) => t.text).join(" ") : pinOrder);
      }}
    >
      <label className="flex items-center gap-3">
        <input type="checkbox" className="toggle toggle-primary" checked={on} onChange={(e) => setOn(e.target.checked)} />
        <span>Show clock scrambles as 7-simul</span>
      </label>
      <div className="space-y-1">
        <label htmlFor="pin-order" className="block text-sm text-muted">Your pin order</label>
        <input
          id="pin-order"
          className={`input scramble-text w-full ${order.ok ? "" : "input-error"}`}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={DEFAULT_PIN_ORDER}
          spellCheck={false}
          autoCapitalize="none"
          autoCorrect="off"
        />
        <div className="flex flex-wrap items-center gap-1">
          {PIN_ORDER_PRESETS.map((preset) => (
            <button key={preset.name} type="button" className={`btn btn-xs ${text.trim() === preset.order ? "btn-primary" : "btn-ghost"}`} onClick={() => setText(preset.order)} title={preset.order}>
              {preset.name}
            </button>
          ))}
        </div>
        <p className="min-h-5 text-sm" aria-live="polite">
          {order.ok ? <span className="text-success">Reaches every position.</span> : <span className="text-error">{order.error}</span>}
        </p>
      </div>
      <p className="text-sm text-muted">
        Seven pin setups, named by the pins up as you look at the clock: <code>UR</code> is that pin alone, <code>ur</code> every pin
        but UR, <code>U</code> both top pins, <code>/</code> UR and DL, <code>\</code> UL and DR (or join pins, like <code>UR+DL</code>).
        Add <code>y2</code> or <code>x2</code> where you flip the clock. Each setup is written <code>dl 2-/3+</code>: left hand 2 hours
        counterclockwise, right hand 3 hours clockwise, at the same time, each on a dial in its own column. Where both columns have a pin up
        and a pin down (<code>U</code>, <code>D</code>, <code>/</code>, <code>\</code>), the left hand turns UL.
      </p>
      {preview && (
        <div className="rounded-box bg-base-200 p-3 text-center">
          <p className="text-xs text-muted">This scramble</p>
          <p className="scramble-text">
            {/* Never break inside a step like "dl 3+/2-". */}
            {/* oxlint-disable-next-line react/no-array-index-key */}
            {(sevenSimulSteps(preview) ?? [preview]).map((step, i) => <Fragment key={i}>{i > 0 && " "}<span className="whitespace-nowrap">{step}</span></Fragment>)}
          </p>
        </div>
      )}
      <div className="flex justify-end gap-2">
        <button type="submit" className="btn btn-primary" disabled={!canSave}>Save</button>
      </div>
    </form>
  );
}

// Memoized: the timer screen re-renders on every timer phase change, and this needn't.
export default memo(SevenSimulDialog);

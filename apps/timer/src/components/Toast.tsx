"use client";

import { useEffect } from "react";

export interface ToastMessage {
  text: string;
  undo?: () => void;
}

/** Long enough to notice and reach Undo. */
const SHOWN_MS = 8000;

/** A short message over the bottom of the screen, with Undo when what it's about can be undone. */
export default function Toast({ message, onDone }: { message: ToastMessage | null; onDone: () => void }) {
  useEffect(() => {
    if (!message) return undefined;
    const timer = setTimeout(onDone, SHOWN_MS);
    return () => clearTimeout(timer);
  }, [message, onDone]);
  return (
    <output className="focus-fade pointer-events-none fixed inset-x-3 bottom-20 z-20 flex justify-center lg:bottom-6">
      {message && (
        <span className="pointer-events-auto flex items-center gap-4 rounded-box bg-base-content px-4 py-2 text-sm font-medium text-base-100 shadow-lg">
          <span>{message.text}</span>
          {message.undo && <button type="button" className="min-h-8 cursor-pointer font-semibold underline" onClick={() => { message.undo?.(); onDone(); }}>Undo</button>}
        </span>
      )}
    </output>
  );
}

"use client";

import { useState } from "react";
import { authClient } from "@/lib/auth-client";

/** Allow or Deny. Either way the auth client sends the browser back to the app. */
export default function OAuthConsent() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const answer = async (accept: boolean) => {
    setBusy(true);
    setError(null);
    try {
      const { error: failed } = await authClient.oauth2.consent({ accept });
      if (failed) throw new Error(failed.message);
    } catch {
      setError("That didn't go through. Go back to the app and try connecting again.");
      setBusy(false);
    }
  };
  return (
    <div className="space-y-2">
      <div className="flex gap-2">
        <button type="button" className="btn btn-ghost flex-1" disabled={busy} onClick={() => void answer(false)}>Deny</button>
        <button type="button" className="btn btn-primary flex-1" disabled={busy} onClick={() => void answer(true)}>Allow</button>
      </div>
      {error && <output className="block text-sm text-error">{error}</output>}
    </div>
  );
}
